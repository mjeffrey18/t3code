import * as Atom from "effect/reactivity/Atom";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const STORAGE_KEY = "t3code:custom:thread-groups-display:v1";

function createLocalStorageStub(options?: { throwOnSet?: boolean }): Storage {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      if (options?.throwOnSet) throw new Error("QuotaExceededError");
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (index) => [...store.keys()][index] ?? null,
    get length() {
      return store.size;
    },
  };
}

function stubTestWindow(storageOptions?: { throwOnSet?: boolean }) {
  const localStorage = createLocalStorageStub(storageOptions);
  const target = new EventTarget();
  const testWindow = {
    localStorage,
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
  } as unknown as Window & typeof globalThis;
  vi.stubGlobal("window", testWindow);
  vi.stubGlobal("localStorage", localStorage);
  return { testWindow, localStorage };
}

afterEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("threadGroupsDisplayStore", () => {
  it("defaults to true, persists updates/toggles, and updates the Effect Atom reactively", async () => {
    const { localStorage } = stubTestWindow();
    const { appAtomRegistry } = await import("./rpc/atomRegistry");
    const store = await import("./threadGroupsDisplayStore");

    const derived = Atom.make((get) => get(store.threadGroupsDisplayEnabledAtom));
    const observed: boolean[] = [];
    const unsubscribe = appAtomRegistry.subscribe(
      derived,
      (value) => {
        observed.push(value);
      },
      { immediate: true },
    );

    expect(store.readThreadGroupsDisplayEnabled()).toBe(true);
    expect(appAtomRegistry.get(store.threadGroupsDisplayEnabledAtom)).toBe(true);

    store.setThreadGroupsDisplayEnabled(false);
    expect(store.readThreadGroupsDisplayEnabled()).toBe(false);
    expect(appAtomRegistry.get(store.threadGroupsDisplayEnabledAtom)).toBe(false);
    expect(localStorage.getItem(STORAGE_KEY)).toBe("false");

    store.toggleThreadGroupsDisplayEnabled();
    expect(store.readThreadGroupsDisplayEnabled()).toBe(true);
    expect(appAtomRegistry.get(store.threadGroupsDisplayEnabledAtom)).toBe(true);
    expect(localStorage.getItem(STORAGE_KEY)).toBe("true");

    appAtomRegistry.set(store.threadGroupsDisplayEnabledAtom, false);
    expect(store.readThreadGroupsDisplayEnabled()).toBe(false);
    expect(localStorage.getItem(STORAGE_KEY)).toBe("false");

    expect(observed).toEqual([true, false, true, false]);
    unsubscribe();
  });

  it("falls back to true when stored value is invalid", async () => {
    const { localStorage } = stubTestWindow();
    localStorage.setItem(STORAGE_KEY, "not-a-boolean");
    const { appAtomRegistry } = await import("./rpc/atomRegistry");
    const store = await import("./threadGroupsDisplayStore");

    expect(store.readThreadGroupsDisplayEnabled()).toBe(true);
    expect(appAtomRegistry.get(store.threadGroupsDisplayEnabledAtom)).toBe(true);
  });

  it("falls back to memory override when localStorage.setItem throws and clears it on storage sync", async () => {
    const { testWindow, localStorage } = stubTestWindow({ throwOnSet: true });
    const { appAtomRegistry } = await import("./rpc/atomRegistry");
    const store = await import("./threadGroupsDisplayStore");

    store.setThreadGroupsDisplayEnabled(false);
    expect(store.readThreadGroupsDisplayEnabled()).toBe(false);
    expect(appAtomRegistry.get(store.threadGroupsDisplayEnabledAtom)).toBe(false);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    const event = new Event("storage") as StorageEvent;
    Object.defineProperty(event, "key", { value: STORAGE_KEY });
    testWindow.dispatchEvent(event);

    expect(store.readThreadGroupsDisplayEnabled()).toBe(true);
    expect(appAtomRegistry.get(store.threadGroupsDisplayEnabledAtom)).toBe(true);
  });

  it("uses in-memory fallback storage when window is unavailable", async () => {
    vi.stubGlobal("window", undefined);
    const { appAtomRegistry } = await import("./rpc/atomRegistry");
    const store = await import("./threadGroupsDisplayStore");

    expect(store.readThreadGroupsDisplayEnabled()).toBe(true);
    store.setThreadGroupsDisplayEnabled(false);
    expect(store.readThreadGroupsDisplayEnabled()).toBe(false);
    expect(appAtomRegistry.get(store.threadGroupsDisplayEnabledAtom)).toBe(false);
  });

  it("syncs updates and clears from cross-tab storage events to readers and atoms", async () => {
    const { testWindow, localStorage } = stubTestWindow();
    const { appAtomRegistry } = await import("./rpc/atomRegistry");
    const store = await import("./threadGroupsDisplayStore");

    expect(store.readThreadGroupsDisplayEnabled()).toBe(true);
    expect(appAtomRegistry.get(store.threadGroupsDisplayEnabledAtom)).toBe(true);

    localStorage.setItem(STORAGE_KEY, "false");
    const updateEvent = new Event("storage") as StorageEvent;
    Object.defineProperty(updateEvent, "key", { value: STORAGE_KEY });
    testWindow.dispatchEvent(updateEvent);

    expect(store.readThreadGroupsDisplayEnabled()).toBe(false);
    expect(appAtomRegistry.get(store.threadGroupsDisplayEnabledAtom)).toBe(false);

    localStorage.clear();
    const clearEvent = new Event("storage") as StorageEvent;
    Object.defineProperty(clearEvent, "key", { value: null });
    testWindow.dispatchEvent(clearEvent);

    expect(store.readThreadGroupsDisplayEnabled()).toBe(true);
    expect(appAtomRegistry.get(store.threadGroupsDisplayEnabledAtom)).toBe(true);
  });
});
