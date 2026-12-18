import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";

import { useProject, useServerConfigs } from "../../state/entities";
import { filesystemEnvironment } from "../../state/filesystem";
import { useEnvironmentQuery } from "../../state/query";

export function useThreadDetailsWorkspaceGates(input: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly worktreePath: string | null;
  readonly isServerThread: boolean;
  readonly gitCwd: string | null;
  readonly isGitRepo: boolean;
}) {
  const project = useProject(scopeProjectRef(input.environmentId, input.projectId));
  const serverConfig = useServerConfigs().get(input.environmentId);
  const tracksFolders = (project?.trackedFolders?.length ?? 0) > 0;
  const needsTaskFolderCheck = input.isServerThread && input.worktreePath !== null;
  // A worktree thread reaches tracked repositories only through its own task folder.
  const taskFolderQuery = useEnvironmentQuery(
    // Asked whatever the project tracks now: a thread keeps its task folder when that changes.
    input.isServerThread && input.worktreePath !== null
      ? filesystemEnvironment.taskFolder({
          environmentId: input.environmentId,
          input: { worktreePath: input.worktreePath },
        })
      : null,
  );
  const taskFolderResolved = !needsTaskFolderCheck || taskFolderQuery.data !== null;
  const taskFolder = taskFolderQuery.data?.taskFolder ?? null;
  // A task folder's plain project directory can sit inside someone else's repository;
  // withhold Git until the task-folder check resolves so an enclosing repo never flashes.
  const folderIsRepo =
    taskFolderResolved && input.isGitRepo && taskFolder?.projectIsWorktree !== false;
  // A No project thread's folder sits inside the shared scratch root, so it must never get git.
  // Until the config and project load, a No project thread looks like any other folder.
  const offersGit =
    taskFolderResolved &&
    input.gitCwd !== null &&
    serverConfig !== undefined &&
    project !== null &&
    !isScratchProject(project, serverConfig.scratchWorkspaceRoot);

  return {
    project,
    tracksFolders,
    taskFolder,
    refreshTaskFolder: taskFolderQuery.refresh,
    retryTaskFolder:
      !taskFolderResolved && taskFolderQuery.error !== null && !taskFolderQuery.isPending
        ? taskFolderQuery.refresh
        : null,
    folderIsRepo,
    offersGit,
  };
}
