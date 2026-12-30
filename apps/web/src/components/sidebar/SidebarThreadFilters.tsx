import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { PROVIDER_DISPLAY_NAMES } from "@t3tools/contracts/model";
import { type ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { part, plural, useGT } from "gt-react";
import { BotIcon } from "lucide-react";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import * as Schema from "effect/Schema";
import { useLocalStorage } from "../../hooks/useLocalStorage";

import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { SidebarFilterSection } from "./SidebarFilterSection";
import type { SidebarProviderEntry } from "./SidebarThreadRow";

const FilterSchema = Schema.Struct({
  providers: Schema.Array(Schema.String),
});
type Filters = typeof FilterSchema.Type;
export const SIDEBAR_FILTERS_KEY = "t3code:custom:sidebar-filters:v1";
const ALL: Filters = { providers: [] };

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

type ProviderChoice = {
  name: string;
  keys: string[];
  hidden: boolean;
  legacy: string;
  entry: SidebarProviderEntry | undefined;
};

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
      entry: SidebarProviderEntry | undefined;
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
        entry,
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
      entry: option.entry,
      name:
        duplicates.length === 1
          ? option.name
          : [option.name, location, ...(sameLocation ? [option.id] : [])].join(" · "),
    });
  }
  return labels;
}

export function useSidebarProviderFilter(
  threads: readonly EnvironmentThreadShell[],
  environments: ReadonlyMap<EnvironmentId, string>,
  entries: Entries,
  delegatedUnderParent: ReadonlySet<string>,
  onChange: () => void,
) {
  const [{ providers: excluded }, setExcluded] = useLocalStorage(
    SIDEBAR_FILTERS_KEY,
    ALL,
    FilterSchema,
  );
  function options() {
    const visible = filterVisibleThreadListThreads(threads, { delegatedUnderParent });
    return [...providerOptions(entries, environments, visible, excluded).values()].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }
  const hiddenProviders = new Set(
    excluded.length === 0 ? [] : options().flatMap((option) => (option.hidden ? option.keys : [])),
  );
  const active = hiddenProviders.size > 0;
  return {
    active,
    excluded,
    options,
    filtered: active
      ? threads.filter((thread) => {
          const id = thread.runtime?.providerInstanceId ?? thread.modelSelection.instanceId;
          return !hiddenProviders.has(providerKey(thread.environmentId, id));
        })
      : threads,
    update: (providers: readonly string[]) => {
      onChange();
      setExcluded({ providers });
    },
  };
}

export function SidebarProviderFilter({
  options,
  excluded,
  onChange,
}: {
  readonly options: () => readonly ProviderChoice[];
  readonly excluded: readonly string[];
  readonly onChange: (excluded: readonly string[]) => void;
}) {
  const gt = useGT();
  const choices = options();
  const selected = choices.filter((choice) => !choice.hidden);
  const filtered = selected.length < choices.length;
  if (choices.length < 2 && !filtered) return null;
  const label = !filtered
    ? gt`All providers`
    : selected.length === 0
      ? gt`No providers`
      : selected.length === 1
        ? selected[0]!.name
        : gt`${plural(
            { count: selected.length },
            {
              one: part`${{ count: selected.length }} providers`,
              other: part`${{ count: selected.length }} providers`,
            },
          )}`;

  return (
    <SidebarFilterSection
      icon={<BotIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
      label={label}
      groupLabel={gt`Filter providers`}
      allLabel={gt`All providers`}
      options={choices.map((choice) => ({
        key: choice.keys[0]!,
        label: choice.name,
        checked: !choice.hidden,
        icon: choice.entry ? (
          <ProviderInstanceIcon
            driverKind={choice.entry.driverKind}
            displayName={choice.entry.displayName}
            accentColor={choice.entry.accentColor}
            acpRegistryAgentId={choice.entry.acpRegistryAgentId}
            acpRegistryIconUrl={choice.entry.acpRegistryIconUrl}
            size="compact"
          />
        ) : (
          <BotIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        ),
      }))}
      onToggleAll={(checked) =>
        onChange(
          checked ? [] : [...new Set([...excluded, ...choices.flatMap((choice) => choice.keys)])],
        )
      }
      onToggle={(key, checked) => {
        const choice = choices.find((candidate) => candidate.keys[0] === key)!;
        onChange(
          checked
            ? excluded.filter((value) => value !== choice.legacy && !choice.keys.includes(value))
            : [...excluded, ...choice.keys],
        );
      }}
    />
  );
}
