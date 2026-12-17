import { useSyncExternalStore } from "react";

import { createMemoryStorage } from "./lib/storage";

export type ThreadDetailsLayoutMode = "bar" | "card";

const THREAD_DETAILS_LAYOUT_KEY = "t3code:custom:thread-details-layout:v1";
const DEFAULT_LAYOUT_MODE: ThreadDetailsLayoutMode = "bar";

const fallbackStorage = createMemoryStorage();
let memoryOverride: ThreadDetailsLayoutMode | null = null;
const listeners = new Set<() => void>();

function parseThreadDetailsLayoutMode(raw: string | null): ThreadDetailsLayoutMode {
  return raw === "card" || raw === "bar" ? raw : DEFAULT_LAYOUT_MODE;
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

export function readThreadDetailsLayoutMode(): ThreadDetailsLayoutMode {
  if (memoryOverride !== null) return memoryOverride;
  const storage = browserStorage();
  if (!storage) {
    const raw = fallbackStorage.getItem(THREAD_DETAILS_LAYOUT_KEY);
    return parseThreadDetailsLayoutMode(typeof raw === "string" ? raw : null);
  }
  try {
    return parseThreadDetailsLayoutMode(storage.getItem(THREAD_DETAILS_LAYOUT_KEY));
  } catch {
    return DEFAULT_LAYOUT_MODE;
  }
}

export function setThreadDetailsLayoutMode(mode: ThreadDetailsLayoutMode): void {
  const storage = browserStorage();
  if (!storage) {
    fallbackStorage.setItem(THREAD_DETAILS_LAYOUT_KEY, mode);
    memoryOverride = null;
    notifyListeners();
    return;
  }
  try {
    storage.setItem(THREAD_DETAILS_LAYOUT_KEY, mode);
    memoryOverride = null;
  } catch {
    memoryOverride = mode;
  }
  notifyListeners();
}

export function toggleThreadDetailsLayoutMode(): void {
  setThreadDetailsLayoutMode(readThreadDetailsLayoutMode() === "bar" ? "card" : "bar");
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  const handleStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== THREAD_DETAILS_LAYOUT_KEY) return;
    memoryOverride = null;
    notifyListeners();
  };
  window.addEventListener("storage", handleStorage);
  import.meta.hot?.dispose(() => window.removeEventListener("storage", handleStorage));
}

export function useThreadDetailsLayoutMode(): ThreadDetailsLayoutMode {
  return useSyncExternalStore(subscribe, readThreadDetailsLayoutMode, () => DEFAULT_LAYOUT_MODE);
}
