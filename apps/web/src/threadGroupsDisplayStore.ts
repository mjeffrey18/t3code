import { Atom } from "effect/reactivity";
import { useSyncExternalStore } from "react";

import { createMemoryStorage } from "./lib/storage";
import { appAtomRegistry } from "./rpc/atomRegistry";

const THREAD_GROUPS_DISPLAY_KEY = "t3code:custom:thread-groups-display:v1";
const DEFAULT_ENABLED = true;

const fallbackStorage = createMemoryStorage();
let memoryOverride: boolean | null = null;
const listeners = new Set<() => void>();

function parseThreadGroupsDisplayEnabled(raw: string | null): boolean {
  return raw === "false" ? false : DEFAULT_ENABLED;
}

function browserStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    const storage = window.localStorage;
    return typeof storage?.getItem === "function" &&
      typeof storage?.setItem === "function" &&
      typeof storage?.removeItem === "function"
      ? storage
      : null;
  } catch {
    return null;
  }
}

function notifyListeners(): void {
  for (const listener of listeners) listener();
}

function persistThreadGroupsDisplayEnabled(enabled: boolean): void {
  const serialized = enabled ? "true" : "false";
  const storage = browserStorage();
  if (!storage) {
    fallbackStorage.setItem(THREAD_GROUPS_DISPLAY_KEY, serialized);
    memoryOverride = null;
    return;
  }
  try {
    storage.setItem(THREAD_GROUPS_DISPLAY_KEY, serialized);
    memoryOverride = null;
  } catch {
    memoryOverride = enabled;
  }
}

export function readThreadGroupsDisplayEnabled(): boolean {
  if (memoryOverride !== null) return memoryOverride;
  const storage = browserStorage();
  if (!storage) {
    const raw = fallbackStorage.getItem(THREAD_GROUPS_DISPLAY_KEY);
    return parseThreadGroupsDisplayEnabled(typeof raw === "string" ? raw : null);
  }
  try {
    return parseThreadGroupsDisplayEnabled(storage.getItem(THREAD_GROUPS_DISPLAY_KEY));
  } catch {
    return DEFAULT_ENABLED;
  }
}

const threadGroupsDisplayStateAtom = Atom.make<boolean>(readThreadGroupsDisplayEnabled()).pipe(
  Atom.keepAlive,
  Atom.withLabel("web-thread-groups-display-enabled:state"),
);

export const threadGroupsDisplayEnabledAtom: Atom.Writable<boolean, boolean> = Atom.writable(
  (get) => get(threadGroupsDisplayStateAtom),
  (ctx, enabled: boolean) => {
    persistThreadGroupsDisplayEnabled(enabled);
    ctx.set(threadGroupsDisplayStateAtom, enabled);
    notifyListeners();
  },
).pipe(Atom.withLabel("web-thread-groups-display-enabled"));

export function setThreadGroupsDisplayEnabled(enabled: boolean): void {
  appAtomRegistry.set(threadGroupsDisplayEnabledAtom, enabled);
}

export function toggleThreadGroupsDisplayEnabled(): void {
  setThreadGroupsDisplayEnabled(!readThreadGroupsDisplayEnabled());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  const handleStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== THREAD_GROUPS_DISPLAY_KEY) return;
    memoryOverride = null;
    appAtomRegistry.set(threadGroupsDisplayStateAtom, readThreadGroupsDisplayEnabled());
    notifyListeners();
  };
  window.addEventListener("storage", handleStorage);
  import.meta.hot?.dispose(() => window.removeEventListener("storage", handleStorage));
}

export function useThreadGroupsDisplayEnabled(): boolean {
  return useSyncExternalStore(subscribe, readThreadGroupsDisplayEnabled, () => DEFAULT_ENABLED);
}
