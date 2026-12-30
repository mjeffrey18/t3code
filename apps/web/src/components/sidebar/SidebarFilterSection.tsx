import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";

import { Checkbox } from "../ui/checkbox";

export function SidebarFilterSection<Key extends string>(props: {
  readonly icon: ReactNode;
  readonly label: string;
  readonly groupLabel: string;
  readonly allLabel: string;
  readonly options: readonly {
    readonly key: Key;
    readonly label: string;
    readonly checked: boolean;
    readonly icon: ReactNode;
    readonly hint?: string | undefined;
  }[];
  readonly onToggleAll: (checked: boolean) => void;
  readonly onToggle: (key: Key, checked: boolean) => void;
}) {
  const allSelected = props.options.every((option) => option.checked);
  const [expanded, setExpanded] = useState(!allSelected);
  const panelId = useId();

  return (
    <div className="shrink-0 border-t border-border/70 p-1">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => setExpanded((value) => !value)}
        className="flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-left text-base outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:min-h-7 sm:text-sm"
      >
        {props.icon}
        <span dir="auto" className="min-w-0 flex-1 truncate">
          {props.label}
        </span>
        {expanded ? (
          <ChevronUpIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronDownIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        )}
      </button>
      {expanded ? (
        <div
          id={panelId}
          role="group"
          aria-label={props.groupLabel}
          className="max-h-[min(14rem,calc(var(--available-height)-10rem))] overflow-y-auto"
        >
          <label className="flex min-h-8 cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-base hover:bg-accent sm:min-h-7 sm:text-sm">
            <Checkbox
              checked={allSelected}
              indeterminate={!allSelected && props.options.some((option) => option.checked)}
              onCheckedChange={(checked) => props.onToggleAll(checked)}
            />
            <span>{props.allLabel}</span>
          </label>
          {props.options.map((option) => (
            <label
              key={option.key}
              className="flex min-h-8 cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-base hover:bg-accent sm:min-h-7 sm:text-sm"
            >
              <Checkbox
                checked={option.checked}
                onCheckedChange={(checked) => props.onToggle(option.key, checked)}
              />
              {option.icon}
              <span dir="auto" className="min-w-0 flex-1 truncate">
                {option.label}
              </span>
              {option.hint ? (
                <span className="text-xs text-muted-foreground">{option.hint}</span>
              ) : null}
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}
