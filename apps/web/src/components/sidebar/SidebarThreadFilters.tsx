import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import { type ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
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

function providerKey(environment: string, id: string) {
  return JSON.stringify([environment, id]);
}

function legacyKey(id: string, entry: SidebarProviderEntry | undefined) {
  return JSON.stringify([id, entry?.driverKind ?? id, providerName(id, entry)]);
}

function providerName(id: string, entry: SidebarProviderEntry | undefined) {
  return (
    entry?.displayName ??
    PROVIDER_DISPLAY_NAMES[id as ProviderDriverKind] ??
    id.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase())
  );
}

type ProviderChoice = { name: string; keys: string[]; hidden: boolean; legacy: string };

export function providerOptions(
  entries: Entries,
  machines: ReadonlyMap<string, string>,
  threads: readonly EnvironmentThreadShell[],
  excluded: readonly string[] = [],
) {
  const options = new Map<
    string,
    {
      name: string;
      id: string;
      locations: Set<string>;
      keys: Set<string>;
      legacy: string;
      hidden: boolean;
    }
  >();
  function add(environment: string, id: string, entry: SidebarProviderEntry | undefined) {
    const legacy = legacyKey(id, entry);
    const stable = providerKey(environment, id);
    const hidden = excluded.includes(stable) || excluded.includes(legacy);
    // Merge identical options across machines only while their selections agree.
    const key = JSON.stringify([legacy, hidden]);
    const location = machines.get(environment) ?? environment;
    const existing = options.get(key);
    if (existing) {
      existing.locations.add(location);
      existing.keys.add(stable);
    } else
      options.set(key, {
        name: providerName(id, entry),
        id,
        locations: new Set([location]),
        keys: new Set([stable]),
        legacy,
        hidden,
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
  const labels = new Map<string, ProviderChoice>();
  for (const option of options.values()) {
    const duplicates = [...options.values()].filter((other) => other.name === option.name);
    const location = [...option.locations].join(", ");
    const sameLocation = duplicates.some(
      (other) => other !== option && [...other.locations].join(", ") === location,
    );
    labels.set(JSON.stringify([...option.keys]), {
      keys: [...option.keys],
      hidden: option.hidden,
      legacy: option.legacy,
      name:
        duplicates.length === 1
          ? option.name
          : [option.name, location, ...(sameLocation ? [option.id] : [])].join(" · "),
    });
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
    return { machines, providers: providerOptions(entries, machines, visible, excluded.providers) };
  }
  const available = pending ? options() : null;
  const hiddenProviders = new Set(
    [...(available?.providers.values() ?? [])].flatMap((option) =>
      option.hidden ? option.keys : [],
    ),
  );
  const providerFilter = hiddenProviders.size > 0;
  const active = providerFilter || excluded.environments.some((id) => available?.machines.has(id));
  const filtered = active
    ? threads.filter((thread) => {
        if (excluded.environments.includes(thread.environmentId)) return false;
        const id = thread.runtime?.providerInstanceId ?? thread.modelSelection.instanceId;
        return !providerFilter || !hiddenProviders.has(providerKey(thread.environmentId, id));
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
          <MenuItem disabled={!pending} onClick={() => update(ALL)}>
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
  options: () => {
    machines: ReadonlyMap<string, string>;
    providers: ReturnType<typeof providerOptions>;
  };
  excluded: Filters;
  update: (next: Filters) => void;
}) {
  const gt = useGT();
  const { machines, providers } = options();
  function section(
    field: keyof Filters,
    label: string,
    options: ReadonlyMap<string, string | ProviderChoice>,
  ) {
    const omitted = excluded[field];
    const choices = [...options].map(([key, item]) =>
      typeof item === "string"
        ? { key, name: item, keys: [key], hidden: omitted.includes(key), legacy: key }
        : { key, ...item },
    );
    return (
      <MenuGroup>
        <MenuGroupLabel>{label}</MenuGroupLabel>
        {choices
          .sort((a, b) => a.name.localeCompare(b.name))
          .map(({ key, name, keys, hidden, legacy }) => (
            <MenuCheckboxItem
              key={key}
              closeOnClick={false}
              checked={!hidden}
              onCheckedChange={(checked) =>
                update({
                  ...excluded,
                  [field]: checked
                    ? omitted.filter((value) => value !== legacy && !keys.includes(value))
                    : [...omitted, ...keys],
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
