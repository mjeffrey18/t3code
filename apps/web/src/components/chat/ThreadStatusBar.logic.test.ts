import { EnvironmentId, NodeId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import {
  type HostPressure,
  type HostResourcesSnapshot,
} from "@t3tools/contracts/resourceTelemetry";
import { describe, expect, it } from "vite-plus/test";

import {
  countActiveSubagents,
  countActiveThreadWork,
  resolveContextWindowPercent,
  resolveMachineLoadSummary,
  resolveStatusBarGitVisibility,
} from "./ThreadStatusBar.logic";

describe("ThreadStatusBar.logic", () => {
  it("deduplicates active subagents across projection, shells, pending tasks, and reopened remote runs", () => {
    const childA = ThreadId.make("child-a");
    const childB = ThreadId.make("child-b");
    const remoteThread = ThreadId.make("remote-1");
    const nodeA = NodeId.make("node-a");
    const nodeFollowUp = NodeId.make("node-a-followup");
    const nodeRemote = NodeId.make("node-remote");
    const nodeNative = NodeId.make("node-native");

    const count = countActiveSubagents({
      projectedSubagents: [
        {
          id: nodeA,
          childThreadId: childA,
          nativeTaskRef: null,
          status: "running",
        },
        {
          id: nodeFollowUp,
          childThreadId: childA,
          nativeTaskRef: null,
          status: "pending",
        },
        {
          id: nodeRemote,
          childThreadId: null,
          remoteChild: {
            environmentId: EnvironmentId.make("remote-env"),
            threadId: remoteThread,
            label: "A01",
          },
          nativeTaskRef: null,
          status: "completed",
        },
        {
          id: nodeNative,
          childThreadId: null,
          nativeTaskRef: {
            driver: ProviderDriverKind.make("claudeAgent"),
            nativeId: "task-1",
            strength: "strong",
          },
          status: "running",
        },
      ],
      pendingSubagentTasks: [{ taskId: "task-1" }, { taskId: "task-2" }],
      childSubagentShells: [
        { id: childA, activityRunStatus: "running", status: "running" },
        { id: childB, activityRunStatus: "running", status: "running" },
      ],
      reopenedRemoteTaskIds: new Set([nodeRemote]),
      runningSubagentCount: 2,
    });

    // Distinct active items: childA (deduped), remote-1 (reopened), task-1 (deduped), childB, task-2.
    expect(count).toBe(5);
    expect(countActiveThreadWork({ isWorking: true, activeSubagentCount: count })).toBe(6);
    expect(countActiveThreadWork({ isWorking: false, activeSubagentCount: 0 })).toBe(0);
  });

  it.each([
    { status: "running", liveShells: 2, expected: 2 },
    { status: "completed", liveShells: 0, expected: 0 },
    { status: "cancelled", liveShells: 1, expected: 1 },
  ] as const)(
    "counts workflow members with a $status coordinator and $liveShells live shells",
    ({ status, liveShells, expected }) => {
      const children = [ThreadId.make("first"), ThreadId.make("second")];
      const activeSubagentCount = countActiveSubagents({
        projectedSubagents: [
          {
            id: NodeId.make("workflow"),
            childThreadId: ThreadId.make("coordinator"),
            nativeTaskRef: null,
            status,
            workflow: {
              phases: [],
              agents: children.map((childThreadId, index) => ({
                childThreadId,
                index,
                label: childThreadId,
                state: "running" as const,
              })),
            },
          },
        ],
        pendingSubagentTasks: [],
        childSubagentShells: children.slice(0, liveShells).map((id) => ({
          id,
          activityRunStatus: "running" as const,
          status: "running" as const,
        })),
        reopenedRemoteTaskIds: new Set(),
      });
      expect(countActiveThreadWork({ isWorking: false, activeSubagentCount })).toBe(expected);
    },
  );

  it("deduplicates app-owned delegated pending tasks by childThreadId and projected subagent id", () => {
    const delegatedChild = ThreadId.make("child-delegated");
    const pendingOnlyChild = ThreadId.make("child-pending-only");
    const nodeDelegated = NodeId.make("node-delegated");
    const nodeAppOwnedNoChild = NodeId.make("node-app-owned-no-child");

    const count = countActiveSubagents({
      projectedSubagents: [
        {
          id: nodeDelegated,
          childThreadId: delegatedChild,
          remoteChild: undefined,
          nativeTaskRef: null,
          status: "running",
          workflow: undefined,
        },
        {
          id: nodeAppOwnedNoChild,
          childThreadId: null,
          remoteChild: undefined,
          nativeTaskRef: null,
          status: "running",
          workflow: undefined,
        },
      ],
      pendingSubagentTasks: [
        { taskId: nodeDelegated, childThreadId: delegatedChild },
        { taskId: nodeAppOwnedNoChild, childThreadId: undefined },
        { taskId: "pending-distinct-child", childThreadId: pendingOnlyChild },
      ],
      childSubagentShells: [
        { id: delegatedChild, activityRunStatus: "running", status: "running" },
      ],
      reopenedRemoteTaskIds: new Set(),
    });

    expect(count).toBe(3);
    expect(countActiveThreadWork({ isWorking: true, activeSubagentCount: count })).toBe(4);
  });

  it("uses runningSubagentCount as a floor when projection details have not loaded yet", () => {
    expect(
      countActiveSubagents({
        projectedSubagents: [],
        pendingSubagentTasks: [],
        childSubagentShells: [],
        reopenedRemoteTaskIds: new Set(),
        runningSubagentCount: 2,
      }),
    ).toBe(2);
  });

  it("enforces workspace git safety gates for scratch, plain folder, tracked folder, and repo threads", () => {
    expect(
      resolveStatusBarGitVisibility({
        offersGit: false,
        folderIsRepo: false,
        tracksFolders: false,
        taskFolder: null,
        activeProjectName: "No project",
      }),
    ).toEqual({ showBranchAndDiff: false, showGitActions: false });

    expect(
      resolveStatusBarGitVisibility({
        offersGit: true,
        folderIsRepo: false,
        tracksFolders: false,
        taskFolder: null,
        activeProjectName: "plain",
      }),
    ).toEqual({ showBranchAndDiff: false, showGitActions: true });

    expect(
      resolveStatusBarGitVisibility({
        offersGit: true,
        folderIsRepo: false,
        tracksFolders: true,
        taskFolder: null,
        activeProjectName: "workspace",
      }),
    ).toEqual({ showBranchAndDiff: false, showGitActions: false });

    expect(
      resolveStatusBarGitVisibility({
        offersGit: true,
        folderIsRepo: false,
        tracksFolders: false,
        taskFolder: { projectIsWorktree: false },
        activeProjectName: "workspace",
      }),
    ).toEqual({ showBranchAndDiff: false, showGitActions: false });

    expect(
      resolveStatusBarGitVisibility({
        offersGit: true,
        folderIsRepo: true,
        tracksFolders: false,
        taskFolder: null,
        activeProjectName: "repo",
      }),
    ).toEqual({ showBranchAndDiff: true, showGitActions: true });
  });

  it("computes context window percentage and warning/error tones", () => {
    expect(resolveContextWindowPercent(null)).toBeNull();
    expect(resolveContextWindowPercent({ maxTokens: 200_000, usedPercentage: 25.4 })).toEqual({
      percent: 25,
      tone: null,
    });
    expect(resolveContextWindowPercent({ maxTokens: 200_000, usedPercentage: 82 })).toEqual({
      percent: 82,
      tone: "warning",
    });
    expect(resolveContextWindowPercent({ maxTokens: 200_000, usedPercentage: 93 })).toEqual({
      percent: 93,
      tone: "error",
    });
  });

  it("summarizes host CPU, memory, and disk percentages with pressure tones", () => {
    const snapshot: HostResourcesSnapshot = {
      sampledAt: 1,
      cpuCount: 10,
      cpuUtilization: 0.424,
      totalMemoryBytes: 1000,
      availableMemoryBytes: 250,
      diskTotalBytes: 2000,
      diskFreeBytes: 200,
    };
    const pressure: HostPressure = {
      cpu: "none",
      memory: "elevated",
      io: "severe",
      disk: "severe",
      diskFreeBytes: 200,
      heaviestAgents: [],
    };

    expect(resolveMachineLoadSummary(snapshot, pressure)).toEqual({
      cpuPercent: 42,
      cpuTone: "error",
      memoryPercent: 75,
      memoryTone: "warning",
      diskPercent: 90,
      diskTone: "error",
    });
  });
});
