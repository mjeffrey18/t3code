import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  PROVIDER_DISPLAY_NAMES,
  type ProviderDriverKind,
  type EnvironmentId,
} from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { ListFilterIcon } from "lucide-react";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import { useRef } from "react";
import * as Schema from "effect/Schema";
import { useLocalStorage } from "../../hooks/useLocalStorage";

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

const FilterSchema = Schema.Struct({
  environments: Schema.Array(Schema.String),
  providers: Schema.Array(Schema.String),
});
type Filters = typeof FilterSchema.Type;
export const SIDEBAR_FILTERS_KEY = "t3code:custom:sidebar-filters:v1";
const ALL: Filters = { environments: [], providers: [] };

type Entries = ReadonlyMap<string, ReadonlyMap<string, SidebarProviderEntry>>;

function providerKey(id: string, entry: SidebarProviderEntry | undefined) {
  return JSON.stringify([id, entry?.driverKind ?? id, providerName(id, entry)]);
}

function providerName(id: string, entry: SidebarProviderEntry | undefined) {
  return (
    entry?.displayName ??
    PROVIDER_DISPLAY_NAMES[id as ProviderDriverKind] ??
    id.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase())
  );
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
        name: providerName(id, entry),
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

  const [excluded, setExcluded] = useLocalStorage(SIDEBAR_FILTERS_KEY, ALL, FilterSchema);
  const pending = excluded.environments.length + excluded.providers.length > 0;
  function options() {
    const visible = filterVisibleThreadListThreads(threads, { delegatedUnderParent });
    const machines = new Map<string, string>(environments);
    for (const { environmentId } of visible) {
      if (!machines.has(environmentId)) machines.set(environmentId, environmentId);
    }
    return { machines, providers: providerOptions(entries, machines, visible) };
  }
  const available = pending ? options() : null;
  const providerFilter = excluded.providers.some((id) => available?.providers.has(id));
  const active = providerFilter || excluded.environments.some((id) => available?.machines.has(id));
  const filtered = active
    ? threads.filter((thread) => {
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
      <Menu>
        <MenuTrigger
          render={
            <SidebarHeaderIconButton
              ref={trigger}
              label={active ? gt`Filter threads (active)` : gt`Filter threads`}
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
          <FilterChoices
            options={() => available ?? options()}
            excluded={excluded}
            update={update}
          />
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

function FilterChoices({
  options,
  excluded,
  update,
}: {
  options: () => { machines: ReadonlyMap<string, string>; providers: ReadonlyMap<string, string> };
  excluded: Filters;
  update: (next: Filters) => void;
}) {
  const gt = useGT();
  const { machines, providers } = options();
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
    <>
      {section("environments", gt`Environment`, machines)}
      <MenuSeparator />
      {section("providers", gt`Provider`, providers)}
    </>
  );
}
