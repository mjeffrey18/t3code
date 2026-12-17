import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { ListFilterIcon } from "lucide-react";
import { useState } from "react";

import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemLabel,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { SidebarHeaderIconButton } from "./SidebarThreadHeader";
import type { SidebarProviderEntry } from "./SidebarThreadRow";

type Filters = { environments: readonly string[]; providers: readonly string[] };
const ALL: Filters = { environments: [], providers: [] };

function providerId(thread: EnvironmentThreadShell) {
  return thread.runtime?.providerInstanceId ?? thread.modelSelection.instanceId;
}

export function useSidebarThreadFilters(
  threads: readonly EnvironmentThreadShell[],
  environments: ReadonlyMap<EnvironmentId, string>,
  entries: ReadonlyMap<string, ReadonlyMap<string, SidebarProviderEntry>>,
  onChange: () => void,
) {
  const [excluded, setExcluded] = useState(ALL);
  const active = excluded.environments.length + excluded.providers.length > 0;
  const filtered = active
    ? threads.filter(
        (thread) =>
          !excluded.environments.includes(thread.environmentId) &&
          !excluded.providers.includes(providerId(thread)),
      )
    : threads;
  function update(next: Filters) {
    onChange();
    setExcluded(next);
  }
  return {
    active,
    filtered,
    reset: () => update(ALL),
    menu: <ThreadFilterMenu {...{ threads, environments, entries, excluded, active, update }} />,
  };
}

function ThreadFilterMenu({
  threads,
  environments,
  entries,
  excluded,
  active,
  update,
}: {
  threads: readonly EnvironmentThreadShell[];
  environments: ReadonlyMap<EnvironmentId, string>;
  entries: ReadonlyMap<string, ReadonlyMap<string, SidebarProviderEntry>>;
  excluded: Filters;
  active: boolean;
  update: (next: Filters) => void;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const machines = new Map(environments);
  const providers = new Map<string, string>();
  if (open) {
    for (const instances of entries.values()) {
      for (const entry of instances.values()) {
        if (entry.enabled) providers.set(entry.instanceId, entry.displayName ?? entry.instanceId);
      }
    }
    for (const thread of threads) {
      if (!machines.has(thread.environmentId))
        machines.set(thread.environmentId, thread.environmentId);
      const id = providerId(thread);
      if (!providers.has(id)) {
        providers.set(
          id,
          entries.get(thread.environmentId)?.get(id)?.displayName ??
            thread.runtime?.providerName ??
            id,
        );
      }
    }
  }
  function section(field: keyof Filters, label: string, options: ReadonlyMap<string, string>) {
    const omitted = excluded[field];
    return (
      <MenuGroup>
        <MenuGroupLabel>{label}</MenuGroupLabel>
        {[...options]
          .sort((a, b) => a[1].localeCompare(b[1]))
          .map(([key, name]) => (
            <MenuCheckboxItem
              key={key}
              closeOnClick={false}
              checked={!omitted.includes(key)}
              onCheckedChange={(checked) =>
                update({
                  ...excluded,
                  [field]: checked ? omitted.filter((value) => value !== key) : [...omitted, key],
                })
              }
            >
              <MenuItemLabel>{name}</MenuItemLabel>
            </MenuCheckboxItem>
          ))}
      </MenuGroup>
    );
  }
  return (
    <Menu open={open} onOpenChange={setOpen}>
      <MenuTrigger
        render={<SidebarHeaderIconButton label={gt`Filter threads`} isActive={active} />}
      >
        <ListFilterIcon />
        {active ? (
          <span aria-hidden className="absolute top-1 right-1 size-1.5 rounded-full bg-primary" />
        ) : null}
      </MenuTrigger>
      <MenuPopup align="end">
        {section("environments", gt`Environment`, machines)}
        <MenuSeparator />
        {section("providers", gt`Provider`, providers)}
        <MenuSeparator />
        <MenuItem disabled={!active} onClick={() => update(ALL)}>
          <MenuItemLabel>
            <T>Reset filters</T>
          </MenuItemLabel>
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}
