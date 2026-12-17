import { EnvironmentId, type ThreadGroup } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { appAtomRegistry } from "../rpc/atomRegistry";
import { findUnstrippedThreadGroupById } from "../state/entities";
import { createEffectiveThreadGroupsEnabledAtom } from "../state/threads";
import { setThreadGroupsDisplayEnabled } from "../threadGroupsDisplayStore";
import { draftSendGroup } from "./draftThreadGroup";

const envA = EnvironmentId.make("env-a");
const envB = EnvironmentId.make("env-b");

afterEach(() => {
  setThreadGroupsDisplayEnabled(true);
});

describe("draftSendGroup and unstripped thread-group resolution", () => {
  it("keeps server grouping and resolves renamed group labels from unstripped snapshots when sidebar display is hidden", () => {
    const serverEnabled = new Map<EnvironmentId, boolean>([[envA, true]]);
    const serverEnabledAtom = Atom.family((environmentId: EnvironmentId) =>
      Atom.make(serverEnabled.get(environmentId) === true),
    );
    const effectiveAtom = createEffectiveThreadGroupsEnabledAtom(serverEnabledAtom);
    const snapshots = new Map<EnvironmentId, ReadonlyArray<{ readonly group: ThreadGroup | null }>>(
      [[envA, [{ group: { id: "group-1", name: "Renamed Group" } }]]],
    );

    expect(appAtomRegistry.get(effectiveAtom(envA))).toBe(true);
    setThreadGroupsDisplayEnabled(false);
    expect(appAtomRegistry.get(effectiveAtom(envA))).toBe(false);

    const readers = {
      readServerThreadGroupsEnabled: (environmentId: EnvironmentId) =>
        serverEnabled.get(environmentId) === true,
      readUnstrippedGroupById: (groupId: string) =>
        findUnstrippedThreadGroupById(groupId, {
          environmentIds: [envA],
          isServerEnabled: (environmentId) => serverEnabled.get(environmentId) === true,
          readThreads: (environmentId) => snapshots.get(environmentId),
        }),
    };

    expect(draftSendGroup({ id: "group-1", name: "Old Name" }, envA, readers)).toEqual({
      id: "group-1",
      name: "Renamed Group",
    });

    const unmatchedGroup: ThreadGroup = { id: "group-new", name: "Brand New" };
    expect(draftSendGroup(unmatchedGroup, envA, readers)).toEqual(unmatchedGroup);

    setThreadGroupsDisplayEnabled(true);
    expect(appAtomRegistry.get(effectiveAtom(envA))).toBe(true);
  });

  it("returns undefined when server Thread groups are disabled and skips disabled environments during unstripped lookup", () => {
    const serverEnabled = new Map<EnvironmentId, boolean>([
      [envA, false],
      [envB, true],
    ]);
    const snapshots = new Map<EnvironmentId, ReadonlyArray<{ readonly group: ThreadGroup | null }>>(
      [
        [envA, [{ group: { id: "group-1", name: "Disabled Env Stale Name" } }]],
        [envB, [{ group: { id: "group-1", name: "Enabled Env Name" } }]],
      ],
    );
    const readers = {
      readServerThreadGroupsEnabled: (environmentId: EnvironmentId) =>
        serverEnabled.get(environmentId) === true,
      readUnstrippedGroupById: (groupId: string) =>
        findUnstrippedThreadGroupById(groupId, {
          environmentIds: [envA, envB],
          isServerEnabled: (environmentId) => serverEnabled.get(environmentId) === true,
          readThreads: (environmentId) => snapshots.get(environmentId),
        }),
    };

    const draftGroup: ThreadGroup = { id: "group-1", name: "Original" };
    expect(draftSendGroup(draftGroup, envA, readers)).toBeUndefined();
    expect(draftSendGroup(undefined, envB, readers)).toBeUndefined();
    expect(draftSendGroup(draftGroup, envB, readers)).toEqual({
      id: "group-1",
      name: "Enabled Env Name",
    });
  });
});
