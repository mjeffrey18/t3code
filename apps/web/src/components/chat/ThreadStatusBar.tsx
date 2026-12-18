import { useThreadWorkspaceRevision, type ThreadWorkspace } from "../../hooks/useWorkspaceRevision";
import { shortcutLabelForCommand } from "../../keybindings";
import { observeIntersection } from "../../lib/observeIntersection";
import { useAtomValue } from "@effect/atom-react";
import { formatDiffCount } from "@t3tools/client-runtime/diff-count";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  branchChangesStatusRevision,
  revisionedQuery,
} from "@t3tools/client-runtime/state/revisionedQuery";
import { visibleThreadPullRequests } from "@t3tools/client-runtime/thread-pull-requests";
import { resolveEnvironmentMachineKind } from "@t3tools/contracts/server";
import { type EnvironmentId, type ThreadId } from "@t3tools/contracts/baseSchemas";
import { type HostResourcesSnapshot } from "@t3tools/contracts/resourceTelemetry";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import { type VcsStatusResult } from "@t3tools/contracts/git";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { T, useGT, useMessages } from "gt-react";
import {
  BotIcon,
  GitBranchIcon,
  GitBranchPlusIcon,
  GlobeIcon,
  PanelRightIcon,
  PlusIcon,
  SquareMenuIcon,
} from "lucide-react";
import {
  use,
  useRef,
  useState,
  type Ref,
  useSyncExternalStore,
  type ComponentProps,
  type MouseEvent as ReactMouseEvent,
} from "react";

import { useComposerDraftStore, type DraftId } from "../../composerDraftStore";
import {
  selectThreadBranchBaseRef,
  useDiffPanelSessionStore,
  useDiffPanelStore,
} from "../../diffPanelStore";
import { useClientSettings } from "../../hooks/useSettings";
import { useT3ProjectFileState } from "../../hooks/useT3ProjectFileScripts";
import { useOpenPrLink } from "../../lib/openPullRequestLink";
import { useOwnerWindow } from "../../lib/ownerWindow";
import { cn } from "../../lib/utils";
import { useThreadDiscoveredPorts } from "../../portDiscoveryState";
import { useQuietThreadShell } from "../../state/entities";
import { useEnvironment } from "../../state/environments";
import { useFilesystemReadAccess } from "../../state/filesystem";
import { environmentHostPressureAtom, environmentPresentations } from "../../state/presentation";
import { useEnvironmentQuery } from "../../state/query";
import { reviewEnvironment } from "../../state/review";
import { serverEnvironment } from "../../state/server";
import { vcsEnvironment } from "../../state/vcs";
import { setThreadDetailsLayoutMode } from "../../threadDetailsLayoutStore";
import { BranchToolbar } from "../BranchToolbar";
import { resolveBranchToolbarValue, resolveEffectiveEnvMode } from "../BranchToolbar.logic";
import { connectionPhaseDotClassName } from "../ConnectionStatusDot";
import { EnvironmentMachineIcon } from "../EnvironmentMachineIcon";
import GitActionsControl from "../GitActionsControl";
import { resolveChangesTotals } from "../GitActionsControl.logic";
import ProjectScriptsControl from "../ProjectScriptsControl";
import { ChangeBreakdownGrid } from "../pullRequest/ChangeBreakdownGrid";
import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";
import { useThreadDisplayedPullRequest } from "../ThreadStatusIndicators";
import { Menu, MenuItem, MenuItemLabel, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Spinner } from "../ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { HiddenThreadContext } from "./backgroundThread";
import { OpenInPicker } from "./OpenInPicker";
import { ThreadDetailsItemsMenuItems } from "./ThreadDetailsItemsMenu";
import { ThreadDetailsMachineLoad } from "./ThreadDetailsMachineLoad";
import { ThreadDetailsPanel } from "./ThreadDetailsPanel";
import { ThreadDetailsThreadPrRows } from "./ThreadDetailsPrRows";
import {
  ThreadDetailsContext,
  ThreadDetailsUsage,
  type ThreadDetailsUsageInput,
  type UsageTone,
} from "./ThreadDetailsUsage";
import { ThreadRelationshipsPanel } from "./ThreadRelationshipsControl";
import { ThreadServersPanel } from "./ThreadServersPanel";
import {
  countActiveThreadWork,
  resolveContextWindowPercent,
  resolveMachineLoadSummary,
  resolveStatusBarGitVisibility,
} from "./ThreadStatusBar.logic";
import { TaskFolderRetry } from "./TaskFolderRetry";
import { useThreadDetailsWorkspaceGates } from "./useThreadDetailsWorkspaceGates";

export interface ThreadStatusBarProps extends Omit<
  ComponentProps<typeof ThreadDetailsPanel>,
  "anchor" | "handle"
> {
  readonly isWorking: boolean;
  readonly activeSubagentCount: number;
  readonly onOpenThreadDetailsPopover: () => void;
}

const STATUS_BAR_BUTTON_CLASS =
  "inline-flex h-5 max-w-full shrink-0 cursor-pointer items-center gap-1 rounded px-1.5 text-xs text-muted-foreground outline-none transition-colors hover:bg-black/[0.05] hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-popup-open:bg-black/[0.06] data-popup-open:text-foreground dark:hover:bg-white/[0.08] dark:data-popup-open:bg-white/[0.1]";

const IDLE_HOST_RESOURCES_ATOM = Atom.make(
  AsyncResult.initial<HostResourcesSnapshot, never>(),
).pipe(Atom.withLabel("thread-status-bar:machine-load:idle"));

const readServerDocumentVisible = () => true;

function useOwnerDocumentVisible(): boolean {
  const ownerDocument = useOwnerWindow().document;
  return useSyncExternalStore(
    (onStoreChange) => {
      ownerDocument.addEventListener("visibilitychange", onStoreChange);
      return () => ownerDocument.removeEventListener("visibilitychange", onStoreChange);
    },
    () => ownerDocument.visibilityState !== "hidden",
    readServerDocumentVisible,
  );
}

const toneTextClass = (tone: UsageTone) =>
  tone === "error"
    ? "text-error-foreground"
    : tone === "warning"
      ? "text-warning-foreground"
      : undefined;

function StatusBarEnvironmentSegment({
  props,
  branchToolbarProps,
}: {
  readonly props: ThreadStatusBarProps;
  readonly branchToolbarProps: Omit<
    ComponentProps<typeof BranchToolbar>,
    "layout" | "panelSection" | "showGitControls"
  >;
}) {
  const gt = useGT();
  const environment = useEnvironment(props.environmentId);
  const activeOption =
    props.availableEnvironments.find((entry) => entry.environmentId === props.environmentId) ??
    null;
  const phase = environment?.connection.phase ?? "available";
  const machineKind =
    activeOption?.machine ?? resolveEnvironmentMachineKind(environment?.serverConfig ?? null);
  const label =
    props.autoEnvironmentLabel ?? activeOption?.label ?? environment?.label ?? gt`Local`;

  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            className={cn(STATUS_BAR_BUTTON_CLASS, "min-w-9 shrink")}
            aria-label={gt`Environment: ${{ label }}`}
          >
            <span
              aria-hidden
              className={cn("size-1.5 shrink-0 rounded-full", connectionPhaseDotClassName(phase))}
            />
            <EnvironmentMachineIcon aria-hidden kind={machineKind} className="size-3 shrink-0" />
            <span className="max-w-28 truncate text-foreground/85">{label}</span>
          </button>
        }
      />
      <PopoverPopup side="top" align="start" width="sm" padding="compact">
        <div className="flex flex-col gap-1">
          <BranchToolbar
            layout="panel"
            panelSection="workspace"
            availableEnvironments={props.availableEnvironments}
            {...(props.onEnvironmentChange
              ? { onEnvironmentChange: props.onEnvironmentChange }
              : {})}
            autoEnvironmentLabel={props.autoEnvironmentLabel}
            onAutoEnvironment={props.onAutoEnvironment}
            {...branchToolbarProps}
            showGitControls={props.offersWorkspaceModes}
          />
          {props.showOpenInPicker ? (
            <OpenInPicker
              openFavoriteEditorShortcutLabel={shortcutLabelForCommand(
                props.keybindings,
                "editor.openFavorite",
              )}
              environmentId={props.environmentId}
              availableEditors={props.availableEditors}
              openInCwd={props.gitCwd}
              enableShortcut={props.openInShortcutEnabled}
              displayMode="panel"
            />
          ) : null}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

function StatusBarDiffStatsSegment({
  environmentId,
  activeThreadRef,
  gitCwd,
  workspaceMutationId,
  draftId,
  gitStatus,
  onOpenChanges,
}: {
  readonly environmentId: EnvironmentId;
  readonly activeThreadRef: ScopedThreadRef;
  readonly gitCwd: string;
  readonly workspaceMutationId: string | null;
  readonly draftId?: DraftId | undefined;
  readonly gitStatus: VcsStatusResult | null;
  readonly onOpenChanges?: (() => void) | undefined;
}) {
  const gt = useGT();
  const messages = useMessages();
  const ignoreWhitespaceSetting = useClientSettings((settings) => settings.diffIgnoreWhitespace);
  const ignoreWhitespace =
    useDiffPanelSessionStore((state) => state.ignoreWhitespace) ?? ignoreWhitespaceSetting;
  const changesBaseRef = useDiffPanelStore((state) =>
    selectThreadBranchBaseRef(state, activeThreadRef),
  );
  const { canReadFiles } = useFilesystemReadAccess(environmentId, messages);
  const isRepo = gitStatus?.isRepo === true;
  const changesStatusRevision = branchChangesStatusRevision(gitStatus) ?? null;
  const changesPreview = useEnvironmentQuery(
    isRepo && canReadFiles && changesStatusRevision !== null
      ? revisionedQuery(
          reviewEnvironment.diffPreview({
            environmentId,
            input: {
              cwd: gitCwd,
              ...(changesBaseRef ? { baseRef: changesBaseRef } : {}),
              ignoreWhitespace,
              metadataOnly: true,
              sourceKind: "branch-range",
            },
          }),
          workspaceMutationId,
          { detail: changesStatusRevision },
        )
      : null,
  );
  if (!isRepo) return null;

  const resolvedChangesTotals = resolveChangesTotals(
    gitStatus,
    changesPreview.data?.sources.find((source) => source.kind === "branch-range"),
  );
  if (resolvedChangesTotals === null) return null;
  const insertions = resolvedChangesTotals.insertions;
  const deletions = resolvedChangesTotals.deletions;
  const breakdown = resolvedChangesTotals.breakdown;
  if (draftId !== undefined && insertions === 0 && deletions === 0) return null;

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            className={cn(STATUS_BAR_BUTTON_CLASS, "font-mono tabular-nums")}
            disabled={!onOpenChanges}
            onClick={onOpenChanges}
            aria-label={gt`Changes: ${{ additions: insertions }} additions, ${{ deletions }} deletions`}
          >
            <span
              aria-hidden
              className={insertions > 0 ? "text-diff-addition-foreground" : "text-muted-foreground"}
            >
              +{formatDiffCount(insertions)}
            </span>
            <span
              aria-hidden
              className={deletions > 0 ? "text-diff-deletion-foreground" : "text-muted-foreground"}
            >
              -{formatDiffCount(deletions)}
            </span>
          </button>
        }
      />
      {breakdown && (insertions > 0 || deletions > 0) ? (
        <TooltipPopup key={JSON.stringify(breakdown)} side="top">
          <ChangeBreakdownGrid breakdown={breakdown} total={{ additions: insertions, deletions }} />
        </TooltipPopup>
      ) : (
        <TooltipPopup side="top">
          <T>Open changes</T>
        </TooltipPopup>
      )}
    </Tooltip>
  );
}

function StatusBarGitSegment({
  props,
  activeThreadRef,
  folderIsRepo,
  showBranchAndDiff,
  showGitActions,
  branchToolbarProps,
  triggerRef,
  popoverOpen,
  onPopoverOpenChange,
}: {
  readonly props: ThreadStatusBarProps;
  readonly activeThreadRef: ScopedThreadRef;
  readonly folderIsRepo: boolean;
  readonly showBranchAndDiff: boolean;
  readonly showGitActions: boolean;
  readonly branchToolbarProps: Omit<
    ComponentProps<typeof BranchToolbar>,
    "layout" | "panelSection" | "showGitControls"
  >;
  readonly triggerRef: Ref<HTMLButtonElement>;
  readonly popoverOpen: boolean;
  readonly onPopoverOpenChange: (open: boolean) => void;
}) {
  const gt = useGT();
  const serverThread = useQuietThreadShell(activeThreadRef);
  const draftThread = useComposerDraftStore((store) =>
    props.draftId
      ? store.getDraftSession(props.draftId)
      : store.getDraftThreadByRef(activeThreadRef),
  );
  const gitStatusQuery = useEnvironmentQuery(
    showBranchAndDiff && props.gitCwd !== null
      ? vcsEnvironment.status({
          environmentId: props.environmentId,
          input: { cwd: props.gitCwd },
        })
      : null,
  );

  if (!showBranchAndDiff && !showGitActions) return null;

  const gitActionsControl =
    showGitActions && props.gitCwd !== null ? (
      <GitActionsControl
        showActions
        showChanges={false}
        gitCwd={props.gitCwd}
        name={props.activeProjectName ?? ""}
        workspaceMutationId={props.workspaceMutationId}
        activeThreadRef={activeThreadRef}
        {...(props.draftId ? { draftId: props.draftId } : {})}
        {...(props.onOpenChanges ? { onOpenChanges: props.onOpenChanges } : {})}
      />
    ) : null;

  if (!showBranchAndDiff && gitActionsControl !== null) {
    return (
      <Popover open={popoverOpen} onOpenChange={onPopoverOpenChange}>
        <PopoverTrigger
          render={
            <button
              ref={triggerRef}
              type="button"
              className={STATUS_BAR_BUTTON_CLASS}
              aria-label={gt`Git actions`}
            >
              <GitBranchPlusIcon aria-hidden className="size-3 shrink-0" />
              <span>
                <T>Git</T>
              </span>
            </button>
          }
        />
        <PopoverPopup side="top" align="start" width="sm" padding="compact">
          {gitActionsControl}
        </PopoverPopup>
      </Popover>
    );
  }

  const gitStatus = gitStatusQuery.data ?? null;
  const activeWorktreePath = props.forceNewWorktree
    ? null
    : (serverThread?.worktreePath ?? draftThread?.worktreePath ?? props.worktreePath);
  const activeThreadBranch =
    props.activeThreadBranchOverride !== undefined
      ? props.activeThreadBranchOverride
      : (serverThread?.branch ?? draftThread?.branch ?? null);
  const effectiveEnvMode = resolveEffectiveEnvMode({
    activeWorktreePath,
    hasServerThread: serverThread !== null,
    draftThreadEnvMode: draftThread?.envMode,
  });
  const resolvedBranch = resolveBranchToolbarValue({
    envMode: effectiveEnvMode,
    activeWorktreePath,
    activeThreadBranch,
    currentGitBranch: gitStatus?.isRepo ? gitStatus.refName : null,
  });
  const isConfirmedDetachedHead = gitStatus?.isRepo === true && gitStatus.refName === null;
  const branchName = resolvedBranch ?? (isConfirmedDetachedHead ? gt`Detached HEAD` : gt`Branch`);
  const branchAriaLabel =
    resolvedBranch !== null || isConfirmedDetachedHead
      ? gt`Branch: ${{ branch: branchName }}`
      : gt`Branch`;

  return (
    <>
      <Popover open={popoverOpen} onOpenChange={onPopoverOpenChange}>
        <PopoverTrigger
          render={
            <button
              type="button"
              className={cn(STATUS_BAR_BUTTON_CLASS, "min-w-6 shrink")}
              ref={triggerRef}
              aria-label={branchAriaLabel}
            >
              <GitBranchIcon aria-hidden className="size-3 shrink-0" />
              <span className="max-w-28 truncate @xl/status-bar:max-w-44">{branchName}</span>
            </button>
          }
        />
        <PopoverPopup side="top" align="start" width="sm" padding="compact">
          <div className="flex flex-col gap-1">
            <BranchToolbar
              layout="panel"
              panelSection="branch"
              showGitControls={folderIsRepo}
              {...branchToolbarProps}
            />
            {gitActionsControl}
          </div>
        </PopoverPopup>
      </Popover>
      {props.gitCwd !== null ? (
        <StatusBarDiffStatsSegment
          environmentId={props.environmentId}
          activeThreadRef={activeThreadRef}
          gitCwd={props.gitCwd}
          workspaceMutationId={props.workspaceMutationId}
          draftId={props.draftId}
          gitStatus={gitStatus}
          onOpenChanges={props.onOpenChanges}
        />
      ) : null}
    </>
  );
}

function StatusBarPullRequestSegment({
  props,
  activeThreadRef,
  project,
  offersGit,
  folderIsRepo,
}: {
  readonly props: ThreadStatusBarProps;
  readonly activeThreadRef: ScopedThreadRef;
  readonly project: ReturnType<typeof useThreadDetailsWorkspaceGates>["project"];
  readonly offersGit: boolean;
  readonly folderIsRepo: boolean;
}) {
  const gt = useGT();
  const thread = useQuietThreadShell(activeThreadRef);
  const gitStatusQuery = useEnvironmentQuery(
    offersGit && folderIsRepo && props.gitCwd !== null
      ? vcsEnvironment.status({
          environmentId: props.environmentId,
          input: { cwd: props.gitCwd },
        })
      : null,
  );
  const gitStatus = gitStatusQuery.data ?? null;
  const displayed = useThreadDisplayedPullRequest(
    props.environmentId,
    thread,
    gitStatus?.pr ?? null,
    gitStatus?.sourceControlProvider,
  );
  const openPrLink = useOpenPrLink(activeThreadRef);
  if (displayed.number === undefined || displayed.url === undefined) return null;

  const visibleCount = visibleThreadPullRequests(thread?.pullRequests ?? []).length;
  const hasMultiplePrs = visibleCount > 1;
  const extraCount = Math.max(0, visibleCount - 1);
  const prUrl = displayed.url;
  const PrIcon = displayed.status?.Icon ?? PullRequestGlyph.pullRequest;
  const prColorClass = displayed.status?.colorClass;
  const prTooltip = displayed.status?.tooltip ?? gt`Pull request #${{ number: displayed.number }}`;

  if (hasMultiplePrs) {
    return (
      <Popover>
        <PopoverTrigger
          render={
            <button
              type="button"
              className={cn(STATUS_BAR_BUTTON_CLASS, "hidden @md/status-bar:inline-flex")}
              aria-label={gt`Pull requests: #${{ number: displayed.number }} and ${{ count: extraCount }} more`}
            >
              <PrIcon aria-hidden className={cn("size-3 shrink-0", prColorClass)} />
              <span className={cn("tabular-nums", prColorClass)}>#{displayed.number}</span>
              <span className="tabular-nums text-muted-foreground">+{extraCount}</span>
            </button>
          }
        />
        <PopoverPopup side="top" align="start" width="sm" padding="compact">
          <ThreadDetailsThreadPrRows
            threadRef={activeThreadRef}
            project={project}
            branchPr={gitStatus?.pr ?? null}
            branchSourceControlProvider={gitStatus?.sourceControlProvider}
            composerTarget={props.composerDraftTarget}
          />
        </PopoverPopup>
      </Popover>
    );
  }

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            className={cn(STATUS_BAR_BUTTON_CLASS, "hidden @md/status-bar:inline-flex")}
            onClick={(event) => void openPrLink(event, prUrl)}
            onAuxClick={(event) => void openPrLink(event, prUrl)}
            aria-label={prTooltip}
          >
            <PrIcon aria-hidden className={cn("size-3 shrink-0", prColorClass)} />
            <span className={cn("tabular-nums", prColorClass)}>#{displayed.number}</span>
          </button>
        }
      />
      <TooltipPopup side="top">{prTooltip}</TooltipPopup>
    </Tooltip>
  );
}

function StatusBarWorkingSegment({
  environmentId,
  threadId,
  draftId,
  isWorking,
  activeSubagentCount,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly draftId?: DraftId | undefined;
  readonly isWorking: boolean;
  readonly activeSubagentCount: number;
}) {
  const gt = useGT();
  const workingCount = countActiveThreadWork({ isWorking, activeSubagentCount });
  if (workingCount === 0) return null;

  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            className={cn(STATUS_BAR_BUTTON_CLASS, "hidden @sm/status-bar:inline-flex")}
            aria-label={gt`${{ count: workingCount }} working`}
          >
            <Spinner size="xs" aria-hidden />
            <span className="tabular-nums text-foreground/85 @xl/status-bar:hidden">
              {workingCount}
            </span>
            <span className="hidden tabular-nums text-foreground/85 @xl/status-bar:inline">
              {gt`${{ count: workingCount }} working`}
            </span>
          </button>
        }
      />
      <PopoverPopup side="top" align="start" width="sm" padding="compact">
        {!draftId ? (
          <div className="peer empty:hidden">
            <ThreadRelationshipsPanel
              environmentId={environmentId}
              threadId={threadId}
              showLineage
              showSideChats
            />
          </div>
        ) : null}
        <div
          className={cn(
            "px-2 py-1.5 text-xs text-muted-foreground",
            !draftId && "hidden peer-empty:block",
          )}
        >
          <T>Thread is actively working.</T>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

function StatusBarQuickActionsButton({
  props,
  showGitActions,
  onOpenGitActions,
}: {
  readonly props: ThreadStatusBarProps;
  readonly showGitActions: boolean;
  readonly onOpenGitActions: () => void;
}) {
  const gt = useGT();
  const t3File = useT3ProjectFileState(
    props.environmentId,
    props.activeProjectScripts !== undefined ? props.gitCwd : null,
  );
  const showScripts = props.activeProjectScripts !== undefined;
  const canOpenGitActions = showGitActions && props.gitCwd !== null;

  return (
    <Menu
      onOpenChange={(open) => {
        if (open && showScripts) t3File.refresh();
      }}
    >
      <MenuTrigger
        render={
          <button type="button" className={STATUS_BAR_BUTTON_CLASS} aria-label={gt`Quick actions`}>
            <PlusIcon aria-hidden className="size-3.5" />
          </button>
        }
      />
      {/* Keep mounted so ProjectScriptEditorDialog survives closing the menu on Add/Edit. */}
      <MenuPopup side="top" align="start" keepMounted>
        {props.showOpenInPicker ? (
          <OpenInPicker
            displayMode="items"
            openFavoriteEditorShortcutLabel={shortcutLabelForCommand(
              props.keybindings,
              "editor.openFavorite",
            )}
            environmentId={props.environmentId}
            availableEditors={props.availableEditors}
            openInCwd={props.gitCwd}
            enableShortcut={false}
          />
        ) : null}
        {showScripts && props.activeProjectScripts ? (
          <>
            {props.showOpenInPicker ? <MenuSeparator /> : null}
            <ProjectScriptsControl
              presentation="items"
              environmentId={props.environmentId}
              scripts={props.activeProjectScripts}
              fileScripts={t3File.scripts}
              onActionsMenuOpen={t3File.refresh}
              preferredScriptId={props.preferredScriptId}
              onRunScript={props.onRunProjectScript}
              onAddScript={props.onAddProjectScript}
              onUpdateScript={props.onUpdateProjectScript}
              onDeleteScript={props.onDeleteProjectScript}
            />
          </>
        ) : null}
        {canOpenGitActions ? (
          <>
            {props.showOpenInPicker || showScripts ? <MenuSeparator /> : null}
            <MenuItem onClick={onOpenGitActions}>
              <GitBranchIcon aria-hidden />
              <MenuItemLabel>
                <T>Git actions</T>
              </MenuItemLabel>
            </MenuItem>
          </>
        ) : null}
        {props.showOpenInPicker || showScripts || canOpenGitActions ? <MenuSeparator /> : null}
        <MenuItem onClick={props.onOpenThreadDetailsPopover}>
          <SquareMenuIcon aria-hidden />
          <MenuItemLabel>
            <T>Open full thread details</T>
          </MenuItemLabel>
        </MenuItem>
        <MenuItem onClick={() => setThreadDetailsLayoutMode("card")}>
          <PanelRightIcon aria-hidden />
          <MenuItemLabel>
            <T>Switch to classic details card</T>
          </MenuItemLabel>
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}

function StatusBarContextSegment({
  cwd,
  environmentId,
  usage,
}: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string | null;
  readonly usage: ThreadDetailsUsageInput;
}) {
  const gt = useGT();
  const resolved = resolveContextWindowPercent(usage.contextWindow);
  if (resolved === null || usage.contextWindow === null) return null;

  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            className={cn(STATUS_BAR_BUTTON_CLASS, toneTextClass(resolved.tone))}
            aria-label={gt`Context: ${{ percent: resolved.percent }}% used`}
          >
            <span className="hidden @lg/status-bar:inline">
              {gt({ context: "context window status bar label" })`Context`}
            </span>
            <span className="tabular-nums">{`${resolved.percent}%`}</span>
          </button>
        }
      />
      <PopoverPopup side="top" align="end" width="sm" padding="compact">
        <div className="flex flex-col gap-1">
          <ThreadDetailsContext usage={usage.contextWindow} />
          <ThreadDetailsUsage
            cwd={cwd}
            providerInstanceId={usage.providerInstanceId}
            model={usage.model}
            sources={usage.sources}
            environmentId={environmentId}
          />
        </div>
      </PopoverPopup>
    </Popover>
  );
}

function StatusBarMachineLoadSegment({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const [visible, setVisible] = useState(false);
  return (
    <div
      className="hidden @2xl/status-bar:flex"
      ref={(node) => {
        if (node) return observeIntersection(node, (entry) => setVisible(entry.isIntersecting));
      }}
    >
      {visible ? <VisibleMachineLoad environmentId={environmentId} /> : null}
    </div>
  );
}

function VisibleMachineLoad({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const hiddenThread = use(HiddenThreadContext);
  const documentVisible = useOwnerDocumentVisible();
  const pollingActive = !hiddenThread && documentVisible;
  const result = useAtomValue(
    pollingActive
      ? serverEnvironment.liveHostResources({ environmentId, input: {} })
      : IDLE_HOST_RESOURCES_ATOM,
  );
  const pressure = useAtomValue(environmentHostPressureAtom, (pressures) =>
    pressures.get(environmentId),
  );
  const connected = useAtomValue(
    environmentPresentations.presentationsAtom,
    (presentations) => presentations.get(environmentId)?.connection.phase === "connected",
  );
  // Keep live gauges hidden after a reconnect until a sample newer than the pre-drop one arrives.
  const sample = result._tag === "Success" ? result.value : null;
  const [staleSample, setStaleSample] = useState<typeof sample>(null);
  if (!connected && sample !== null && sample !== staleSample) setStaleSample(sample);
  if (!connected || sample === null || sample === staleSample) return null;

  const summary = resolveMachineLoadSummary(sample, pressure);
  if (
    summary.cpuPercent === null &&
    summary.memoryPercent === null &&
    summary.diskPercent === null
  ) {
    return null;
  }

  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            className={cn(STATUS_BAR_BUTTON_CLASS, "gap-2 tabular-nums")}
            aria-label={gt`Machine load`}
          >
            {summary.cpuPercent !== null ? (
              <span className={toneTextClass(summary.cpuTone)}>
                {gt({ context: "machine load status bar label" })`CPU`} {`${summary.cpuPercent}%`}
              </span>
            ) : null}
            {summary.memoryPercent !== null ? (
              <span className={toneTextClass(summary.memoryTone)}>
                {gt({ context: "machine load status bar label" })`Mem`}{" "}
                {`${summary.memoryPercent}%`}
              </span>
            ) : null}
            {summary.diskPercent !== null ? (
              <span className={toneTextClass(summary.diskTone)}>
                {gt({ context: "machine load status bar label" })`Disk`} {`${summary.diskPercent}%`}
              </span>
            ) : null}
          </button>
        }
      />
      <PopoverPopup side="top" align="end" width="sm" padding="compact">
        <ThreadDetailsMachineLoad environmentId={environmentId} />
      </PopoverPopup>
    </Popover>
  );
}

function StatusBarAgentsSegment({
  environmentId,
  threadId,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}) {
  const gt = useGT();
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            className={cn(STATUS_BAR_BUTTON_CLASS, "hidden @sm/status-bar:inline-flex")}
            aria-label={gt`Agents`}
          >
            <BotIcon aria-hidden className="size-3 shrink-0" />
            <span className="hidden @lg/status-bar:inline">
              <T>Agents</T>
            </span>
          </button>
        }
      />
      <PopoverPopup side="top" align="end" width="sm" padding="compact">
        <div className="peer empty:hidden">
          <ThreadRelationshipsPanel
            environmentId={environmentId}
            threadId={threadId}
            showLineage
            showSideChats
          />
        </div>
        <div className="hidden px-2 py-1.5 text-xs text-muted-foreground peer-empty:block">
          <T>No related agents or side chats yet.</T>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

function StatusBarServersSegment({
  environmentId,
  threadId,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}) {
  const gt = useGT();
  const servers = useThreadDiscoveredPorts({ environmentId, threadId });
  if (servers.length === 0) return null;

  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            className={cn(STATUS_BAR_BUTTON_CLASS, "hidden @sm/status-bar:inline-flex")}
            aria-label={gt`${{ count: servers.length }} running`}
          >
            <GlobeIcon aria-hidden className="size-3 shrink-0 text-success" />
            <span className="tabular-nums @xl/status-bar:hidden">{servers.length}</span>
            <span className="hidden tabular-nums @xl/status-bar:inline">
              {gt`${{ count: servers.length }} running`}
            </span>
          </button>
        }
      />
      <PopoverPopup side="top" align="end" width="sm" padding="compact">
        <ThreadServersPanel environmentId={environmentId} threadId={threadId} />
      </PopoverPopup>
    </Popover>
  );
}

export function ThreadStatusBar({
  workspace,
  ...rest
}: Omit<ThreadStatusBarProps, "workspaceMutationId"> & { workspace: ThreadWorkspace }) {
  const props = { ...rest, workspaceMutationId: useThreadWorkspaceRevision(workspace) };
  const [menuPosition, setMenuPosition] = useState<{ x: number; y: number } | null>(null);
  const gitTrigger = useRef<HTMLButtonElement>(null);
  const [gitPopoverOpen, setGitPopoverOpen] = useState(false);
  const activeThreadRef = scopeThreadRef(props.environmentId, props.threadId);
  const { project, tracksFolders, retryTaskFolder, taskFolder, folderIsRepo, offersGit } =
    useThreadDetailsWorkspaceGates({
      environmentId: props.environmentId,
      projectId: props.projectId,
      worktreePath: props.worktreePath,
      isServerThread: props.isServerThread,
      gitCwd: props.gitCwd,
      isGitRepo: props.isGitRepo,
    });
  const { showBranchAndDiff, showGitActions } = resolveStatusBarGitVisibility({
    offersGit,
    folderIsRepo,
    tracksFolders,
    taskFolder,
    activeProjectName: props.activeProjectName,
  });

  const branchToolbarProps = {
    environmentId: props.environmentId,
    threadId: props.threadId,
    projectId: props.projectId,
    worktreePath: props.worktreePath,
    isServerThread: props.isServerThread,
    ...(props.draftId ? { draftId: props.draftId } : {}),
    onEnvModeChange: props.onEnvModeChange,
    startFromOrigin: props.startFromOrigin,
    onStartFromOriginChange: props.onStartFromOriginChange,
    envMode: props.envMode,
    ...(props.activeThreadBranchOverride !== undefined
      ? { activeThreadBranchOverride: props.activeThreadBranchOverride }
      : {}),
    ...(props.onActiveThreadBranchOverrideChange
      ? { onActiveThreadBranchOverrideChange: props.onActiveThreadBranchOverrideChange }
      : {}),
    envLocked: props.envLocked,
    forceNewWorktree: props.forceNewWorktree ?? false,
    onComposerFocusRequest: props.onComposerFocusRequest,
    ...(props.onCheckoutPullRequestRequest
      ? { onCheckoutPullRequestRequest: props.onCheckoutPullRequestRequest }
      : {}),
  };

  const handleContextMenu = (event: ReactMouseEvent<HTMLDivElement>) => {
    const target = event.target;
    const selection = event.currentTarget.ownerDocument.getSelection();
    if (
      !(target instanceof Element) ||
      !event.currentTarget.contains(target) ||
      target.closest("input, textarea, [contenteditable], a[href]") ||
      (selection &&
        !selection.isCollapsed &&
        (event.currentTarget.contains(selection.anchorNode) ||
          event.currentTarget.contains(selection.focusNode)))
    ) {
      return;
    }
    event.preventDefault();
    setMenuPosition({ x: event.clientX, y: event.clientY });
  };

  return (
    <>
      <div
        data-thread-status-bar
        onContextMenu={handleContextMenu}
        className="@container/status-bar flex h-7 shrink-0 items-center justify-between gap-2 border-t border-border/60 bg-background/95 px-2.5 text-xs select-none"
      >
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <div className="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]">
            <StatusBarEnvironmentSegment props={props} branchToolbarProps={branchToolbarProps} />
            {retryTaskFolder ? <TaskFolderRetry retry={retryTaskFolder} /> : null}
            <StatusBarGitSegment
              props={props}
              activeThreadRef={activeThreadRef}
              folderIsRepo={folderIsRepo}
              showBranchAndDiff={showBranchAndDiff}
              showGitActions={showGitActions}
              branchToolbarProps={branchToolbarProps}
              triggerRef={gitTrigger}
              popoverOpen={gitPopoverOpen}
              onPopoverOpenChange={setGitPopoverOpen}
            />
            <StatusBarPullRequestSegment
              props={props}
              activeThreadRef={activeThreadRef}
              project={project}
              offersGit={offersGit}
              folderIsRepo={folderIsRepo}
            />
            <StatusBarWorkingSegment
              environmentId={props.environmentId}
              threadId={props.threadId}
              draftId={props.draftId}
              isWorking={props.isWorking}
              activeSubagentCount={props.activeSubagentCount}
            />
          </div>
          <StatusBarQuickActionsButton
            props={props}
            showGitActions={showGitActions}
            onOpenGitActions={() => {
              gitTrigger.current?.scrollIntoView({
                block: "nearest",
                inline: "nearest",
                behavior: "instant",
              });
              setGitPopoverOpen(true);
            }}
          />
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <StatusBarContextSegment
            cwd={props.gitCwd}
            environmentId={props.environmentId}
            usage={props.usage}
          />
          <StatusBarMachineLoadSegment environmentId={props.environmentId} />
          {!props.draftId ? (
            <StatusBarAgentsSegment environmentId={props.environmentId} threadId={props.threadId} />
          ) : null}
          {!props.draftId ? (
            <StatusBarServersSegment
              environmentId={props.environmentId}
              threadId={props.threadId}
            />
          ) : null}
        </div>
      </div>

      <Menu
        open={menuPosition !== null}
        onOpenChange={(open) => {
          if (!open) setMenuPosition(null);
        }}
      >
        <MenuPopup
          anchor={
            menuPosition
              ? {
                  getBoundingClientRect: () => new DOMRect(menuPosition.x, menuPosition.y, 0, 0),
                }
              : undefined
          }
          align="start"
          side="top"
        >
          <ThreadDetailsItemsMenuItems />
        </MenuPopup>
      </Menu>
    </>
  );
}
