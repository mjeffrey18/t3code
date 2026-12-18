import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import { isTerminalSubagentStatus } from "@t3tools/client-runtime/state/subagentRuntime";
import { isSubagentShellActive } from "@t3tools/client-runtime/state/thread-subagents";
import {
  isOrchestrationV2WorkActive,
  type OrchestrationV2PendingBackgroundTask,
  type OrchestrationV2Subagent,
  type OrchestrationV2ThreadShell,
} from "@t3tools/contracts/orchestrationV2";
import {
  worstHostPressureLevel,
  type HostPressure,
  type HostPressureLevel,
  type HostResourcesSnapshot,
} from "@t3tools/contracts/resourceTelemetry";
import { type NodeId, type ThreadId } from "@t3tools/contracts/baseSchemas";

import { percentOf, summarizeHostStorage } from "@t3tools/client-runtime/host-storage";
import type { UsageTone } from "./ThreadDetailsUsage";

export interface ActiveSubagentCountInput {
  readonly projectedSubagents: ReadonlyArray<
    Pick<
      OrchestrationV2Subagent,
      "id" | "childThreadId" | "remoteChild" | "nativeTaskRef" | "status" | "workflow"
    >
  >;
  readonly pendingSubagentTasks: ReadonlyArray<
    Pick<
      Extract<OrchestrationV2PendingBackgroundTask, { kind: "subagent" }>,
      "taskId" | "childThreadId"
    >
  >;
  readonly childSubagentShells: ReadonlyArray<
    Pick<OrchestrationV2ThreadShell, "id" | "activityRunStatus" | "status">
  >;
  readonly reopenedRemoteTaskIds: ReadonlySet<NodeId>;
  readonly runningSubagentCount?: number | undefined;
}

/** Counts distinct active subagents across projection, shells, pending tasks, and reopened remote runs. */
export function countActiveSubagents(input: ActiveSubagentCountInput): number {
  const activeKeys = new Set<string>();
  const knownChildThreadIds = new Set<ThreadId>();
  const knownTaskIds = new Set<string>();
  const coveredReopenedIds = new Set<NodeId>();
  const activeShellIds = new Set(
    input.childSubagentShells.filter(isSubagentShellActive).map((shell) => shell.id),
  );

  for (const subagent of input.projectedSubagents) {
    knownTaskIds.add(subagent.id);
    if (subagent.childThreadId !== null) knownChildThreadIds.add(subagent.childThreadId);
    if (subagent.nativeTaskRef?.nativeId) knownTaskIds.add(subagent.nativeTaskRef.nativeId);
    const reopened = input.reopenedRemoteTaskIds.has(subagent.id);
    if (reopened) coveredReopenedIds.add(subagent.id);

    let hasActiveMembers = false;
    for (const agent of subagent.workflow?.agents ?? []) {
      const childId = agent.childThreadId;
      if (childId != null) knownChildThreadIds.add(childId);
      const memberRunning = agent.state === "running" && !isTerminalSubagentStatus(subagent.status);
      const childRunning = childId != null && activeShellIds.has(childId);
      if (!memberRunning && !childRunning) continue;
      activeKeys.add(
        childId != null ? `thread:${childId}` : `member:${subagent.id}:${agent.index}`,
      );
      hasActiveMembers = true;
    }
    // The coordinator represents the workflow when no individual workers are visible.
    if (hasActiveMembers) continue;
    const shellActive =
      subagent.childThreadId !== null && activeShellIds.has(subagent.childThreadId);
    if (isOrchestrationV2WorkActive(subagent.status) || shellActive || reopened) {
      const key =
        subagent.childThreadId !== null
          ? `thread:${subagent.childThreadId}`
          : subagent.remoteChild !== undefined
            ? `remote:${subagent.remoteChild.environmentId}:${subagent.remoteChild.threadId}`
            : subagent.nativeTaskRef?.nativeId
              ? `task:${subagent.nativeTaskRef.nativeId}`
              : `node:${subagent.id}`;
      activeKeys.add(key);
    }
  }

  for (const shell of input.childSubagentShells) {
    if (!knownChildThreadIds.has(shell.id) && activeShellIds.has(shell.id)) {
      activeKeys.add(`thread:${shell.id}`);
    }
  }

  for (const task of input.pendingSubagentTasks) {
    if (task.childThreadId != null) {
      if (!knownChildThreadIds.has(task.childThreadId)) {
        activeKeys.add(`thread:${task.childThreadId}`);
      }
      continue;
    }
    if (!knownTaskIds.has(task.taskId)) {
      activeKeys.add(`task:${task.taskId}`);
    }
  }

  for (const reopenedId of input.reopenedRemoteTaskIds) {
    if (!coveredReopenedIds.has(reopenedId)) {
      activeKeys.add(`reopened:${reopenedId}`);
    }
  }

  return Math.max(activeKeys.size, input.runningSubagentCount ?? 0);
}

export function countActiveThreadWork(input: {
  readonly isWorking: boolean;
  readonly activeSubagentCount: number;
}): number {
  return (input.isWorking ? 1 : 0) + Math.max(0, input.activeSubagentCount);
}

export function resolveStatusBarGitVisibility(input: {
  readonly offersGit: boolean;
  readonly folderIsRepo: boolean;
  readonly tracksFolders: boolean;
  readonly taskFolder: unknown | null;
  readonly activeProjectName: string | undefined;
}): {
  readonly showBranchAndDiff: boolean;
  readonly showGitActions: boolean;
} {
  const showBranchAndDiff = input.offersGit && input.folderIsRepo;
  const showGitActions =
    input.offersGit &&
    input.activeProjectName !== undefined &&
    (input.folderIsRepo || (!input.tracksFolders && input.taskFolder === null));
  return { showBranchAndDiff, showGitActions };
}

export function resolveContextWindowPercent(
  usage: Pick<ContextWindowSnapshot, "maxTokens" | "usedPercentage"> | null,
): {
  readonly percent: number;
  readonly tone: UsageTone;
} | null {
  if (usage === null) return null;
  const maxTokens = usage.maxTokens != null && usage.maxTokens > 0 ? usage.maxTokens : null;
  if (maxTokens === null || usage.usedPercentage === null) return null;
  const percent = Math.round(Math.max(0, Math.min(100, usage.usedPercentage)));
  const tone: UsageTone = percent >= 90 ? "error" : percent >= 80 ? "warning" : null;
  return { percent, tone };
}

const hostPressureTone = (level: HostPressureLevel | undefined): UsageTone =>
  level === "severe" ? "error" : level === "elevated" ? "warning" : null;

export interface MachineLoadBarSummary {
  readonly cpuPercent: number | null;
  readonly cpuTone: UsageTone;
  readonly memoryPercent: number | null;
  readonly memoryTone: UsageTone;
  readonly diskPercent: number | null;
  readonly diskTone: UsageTone;
}

export function resolveMachineLoadSummary(
  snapshot: HostResourcesSnapshot,
  pressure: HostPressure | undefined,
): MachineLoadBarSummary {
  const usedMemory = snapshot.totalMemoryBytes - snapshot.availableMemoryBytes;
  const storage = summarizeHostStorage(snapshot);
  const cpuTone =
    pressure === undefined
      ? null
      : hostPressureTone(worstHostPressureLevel({ ...pressure, memory: "none", disk: "none" }));
  return {
    cpuPercent: snapshot.cpuUtilization === null ? null : percentOf(snapshot.cpuUtilization),
    cpuTone,
    memoryPercent:
      snapshot.totalMemoryBytes > 0 ? percentOf(usedMemory / snapshot.totalMemoryBytes) : null,
    memoryTone: hostPressureTone(pressure?.memory),
    diskPercent: storage === null ? null : storage.primary.usedPercent,
    diskTone: hostPressureTone(pressure?.disk),
  };
}
