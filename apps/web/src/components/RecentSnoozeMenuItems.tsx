import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import { useMessages } from "gt-react";
import { useState } from "react";

import { resolveRecentSnoozes } from "./recentCustomSnoozes";
import { pickSnoozePreset, type SnoozePreset } from "./Sidebar.snooze";
import { MenuItem, MenuItemDetail, MenuSeparator } from "./ui/menu";

/** Mounts with the menu's popup, so each opening reads the list once and keeps its order. */
export function RecentSnoozeMenuItems(props: {
  readonly timestampFormat: TimestampFormat;
  readonly environmentId: EnvironmentId;
  readonly onSnooze: (preset: SnoozePreset) => void;
}) {
  const messages = useMessages();
  const [recent] = useState(() =>
    resolveRecentSnoozes(new Date(), props.timestampFormat, messages),
  );
  if (recent.length === 0) return null;
  return (
    <>
      <MenuSeparator />
      {recent.map((preset) => (
        <MenuItem
          key={preset.id}
          onClick={(event) => {
            event.stopPropagation();
            const picked = pickSnoozePreset(
              recent,
              preset.id,
              props.timestampFormat,
              props.environmentId,
              messages,
            );
            if (picked) props.onSnooze(picked);
          }}
        >
          {preset.label}
          <MenuItemDetail>{preset.whenLabel}</MenuItemDetail>
        </MenuItem>
      ))}
    </>
  );
}
