import * as Atom from "effect/reactivity/Atom";
import { useAtomValue } from "@effect/atom-react";

import { appAtomRegistry } from "./rpc/atomRegistry";

const THREAD_GROUPS_DISPLAY_KEY = "t3code:custom:thread-groups-display:v1";
function readStoredPreference(): boolean {
  try {
    return window.localStorage.getItem(THREAD_GROUPS_DISPLAY_KEY) !== "false";
  } catch {
    return true;
  }
}

const threadGroupsDisplayStateAtom = Atom.make(readStoredPreference()).pipe(Atom.keepAlive);

export function readThreadGroupsDisplayEnabled(): boolean {
  return appAtomRegistry.get(threadGroupsDisplayEnabledAtom);
}

export const threadGroupsDisplayEnabledAtom: Atom.Writable<boolean, boolean> = Atom.writable(
  (get) => get(threadGroupsDisplayStateAtom),
  (ctx, enabled: boolean) => {
    ctx.set(threadGroupsDisplayStateAtom, enabled);
    try {
      window.localStorage.setItem(THREAD_GROUPS_DISPLAY_KEY, String(enabled));
    } catch {
      // Keep the in-session preference when browser storage is unavailable.
    }
  },
).pipe(Atom.withLabel("web-thread-groups-display-enabled"));

export function setThreadGroupsDisplayEnabled(enabled: boolean): void {
  appAtomRegistry.set(threadGroupsDisplayEnabledAtom, enabled);
}

export function toggleThreadGroupsDisplayEnabled(): void {
  setThreadGroupsDisplayEnabled(!readThreadGroupsDisplayEnabled());
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  const handleStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== THREAD_GROUPS_DISPLAY_KEY) return;
    if (event.storageArea && event.storageArea !== window.localStorage) return;
    appAtomRegistry.set(threadGroupsDisplayStateAtom, readStoredPreference());
  };
  window.addEventListener("storage", handleStorage);
  import.meta.hot?.dispose(() => window.removeEventListener("storage", handleStorage));
}

export function useThreadGroupsDisplayEnabled(): boolean {
  return useAtomValue(threadGroupsDisplayEnabledAtom);
}
