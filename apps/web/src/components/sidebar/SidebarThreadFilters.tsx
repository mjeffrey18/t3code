import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { ListFilterIcon } from "lucide-react";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import { useState, useRef } from "react";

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

type Entries = ReadonlyMap<string, ReadonlyMap<string, SidebarProviderEntry>>;

function providerKey(id: string, entry: SidebarProviderEntry | undefined) {
  return JSON.stringify([id, entry?.driverKind, entry?.displayName]);
}

export function providerOptions(
  entries: Entries,
  machines: ReadonlyMap<string, string>,
  threads: readonly EnvironmentThreadShell[],
) {
  const options = new Map<string, { name: string; id: string; locations: Set<string> }>();
  function add(environment: string, id: string, entry: SidebarProviderEntry | undefined) {
    const key = providerKey(id, entry);
    const location = machines.get(environment) ?? environment;
    const existing = options.get(key);
    if (existing) existing.locations.add(location);
    else
      options.set(key, {
        name:
          entry?.displayName ??
          id.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase()),
        id,
        locations: new Set([location]),
      });
  }
  for (const [environment, instances] of entries) {
    for (const entry of instances.values()) {
      if (entry.enabled) add(environment, entry.instanceId, entry);
    }
  }
  for (const thread of threads) {
    const id = thread.runtime?.providerInstanceId ?? thread.modelSelection.instanceId;
    const entry = entries.get(thread.environmentId)?.get(id);
    if (!entry?.enabled) add(thread.environmentId, id, entry);
  }
  const labels = new Map<string, string>();
  for (const [key, option] of options) {
    const duplicates = [...options.values()].filter((other) => other.name === option.name);
    const location = [...option.locations].join(", ");
    const sameLocation = duplicates.some(
      (other) => other !== option && [...other.locations].join(", ") === location,
    );
    labels.set(
      key,
      duplicates.length === 1
        ? option.name
        : [option.name, location, ...(sameLocation ? [option.id] : [])].join(" · "),
    );
  }
  return labels;
}

export function useSidebarThreadFilters(
  threads: readonly EnvironmentThreadShell[],
  environments: ReadonlyMap<EnvironmentId, string>,
  entries: Entries,
  delegatedUnderParent: ReadonlySet<string>,
  onChange: () => void,
) {
  const gt = useGT();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [excluded, setExcluded] = useState(ALL);
  const pending = excluded.environments.length + excluded.providers.length > 0;
  const visible =
    open || pending ? filterVisibleThreadListThreads(threads, { delegatedUnderParent }) : [];
  const machines = new Map<string, string>(environments);
  for (const { environmentId } of visible) {
    if (!machines.has(environmentId)) machines.set(environmentId, environmentId);
  }
  const providers =
    open || pending ? providerOptions(entries, machines, visible) : new Map<string, string>();
  const providerFilter = excluded.providers.some((id) => providers.has(id));
  const active = providerFilter || excluded.environments.some((id) => machines.has(id));
  const filtered = active
    ? visible.filter((thread) => {
        if (excluded.environments.includes(thread.environmentId)) return false;
        const id = thread.runtime?.providerInstanceId ?? thread.modelSelection.instanceId;
        return (
          !providerFilter ||
          !excluded.providers.includes(providerKey(id, entries.get(thread.environmentId)?.get(id)))
        );
      })
    : threads;
  function update(next: Filters) {
    onChange();
    setExcluded(next);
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
  return {
    active,
    filtered,
    providerFilter,
    excludedEnvironments: excluded.environments,
    reset: () => {
      update(ALL);
      trigger.current?.focus();
    },
    menu: (
      <Menu open={open} onOpenChange={setOpen}>
        <MenuTrigger
          render={
            <SidebarHeaderIconButton
              ref={trigger}
              aria-pressed={active}
              label={gt`Filter threads`}
              isActive={active}
            />
          }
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
    ),
  };
}
