import { currentThreadGroup } from "@t3tools/client-runtime/state/thread-groups";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";

import {
  readServerEnvironmentThreadGroupsEnabled,
  readThreadGroupMembers,
} from "../state/entities";

/**
 * The group a group draft's first send starts its thread in, under the group's current name.
 * Undefined when the draft has no group or the machine it sends to has Thread groups off.
 */
export function draftSendGroup(
  group: ThreadGroup | undefined,
  environmentId: EnvironmentId,
): ThreadGroup | undefined {
  if (!group || !readServerEnvironmentThreadGroupsEnabled(environmentId)) return undefined;
  const members = readThreadGroupMembers(group.id);
  return members[0]?.group ?? group;
}
