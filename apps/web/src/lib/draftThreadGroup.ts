import { currentThreadGroup } from "@t3tools/client-runtime/state/thread-groups";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";

import {
  readServerEnvironmentThreadGroupsEnabled,
  readUnstrippedThreadGroupById,
} from "../state/entities";

interface DraftSendGroupReaders {
  readonly readServerThreadGroupsEnabled: (environmentId: EnvironmentId) => boolean;
  readonly readUnstrippedGroupById: (groupId: string) => ThreadGroup | null;
}

const DEFAULT_READERS: DraftSendGroupReaders = {
  readServerThreadGroupsEnabled: readServerEnvironmentThreadGroupsEnabled,
  readUnstrippedGroupById: readUnstrippedThreadGroupById,
};

/**
 * The group a group draft's first send starts its thread in, under the group's current name.
 * Undefined when the draft has no group or the machine it sends to has Thread groups off.
 */
export function draftSendGroup(
  group: ThreadGroup | undefined,
  environmentId: EnvironmentId,
  readers: DraftSendGroupReaders = DEFAULT_READERS,
): ThreadGroup | undefined {
  if (!group || !readers.readServerThreadGroupsEnabled(environmentId)) return undefined;
  return readers.readUnstrippedGroupById(group.id) ?? group;
}
