import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";
import { ServerIcon } from "lucide-react";

import { EnvironmentMachineIcon } from "../EnvironmentMachineIcon";
import { SidebarFilterSection } from "./SidebarFilterSection";

export function SidebarEnvironmentFilter(props: {
  readonly label: string;
  readonly environments: readonly {
    readonly environmentId: EnvironmentId;
    readonly label: string;
  }[];
  readonly excludedEnvironmentIds: ReadonlySet<EnvironmentId>;
  readonly machineByEnvironmentId: ReadonlyMap<EnvironmentId, EnvironmentMachineKind>;
  readonly primaryEnvironmentId: EnvironmentId | null;
  readonly onChange: (excludedIds: ReadonlySet<EnvironmentId>) => void;
}) {
  const gt = useGT();

  return (
    <SidebarFilterSection
      icon={<ServerIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
      label={props.label}
      groupLabel={gt`Filter environments`}
      allLabel={gt`All environments`}
      options={props.environments.map((environment) => ({
        key: environment.environmentId,
        label: environment.label,
        checked: !props.excludedEnvironmentIds.has(environment.environmentId),
        icon: (
          <EnvironmentMachineIcon
            aria-hidden
            kind={props.machineByEnvironmentId.get(environment.environmentId) ?? "server"}
            className="size-3.5 shrink-0 text-muted-foreground"
          />
        ),
        hint:
          environment.environmentId === props.primaryEnvironmentId ? gt`This machine` : undefined,
      }))}
      onToggleAll={(checked) =>
        props.onChange(
          checked
            ? new Set()
            : new Set([
                ...props.excludedEnvironmentIds,
                ...props.environments.map((environment) => environment.environmentId),
              ]),
        )
      }
      onToggle={(environmentId, checked) => {
        const next = new Set(props.excludedEnvironmentIds);
        if (checked) next.delete(environmentId);
        else next.add(environmentId);
        props.onChange(next);
      }}
    />
  );
}
