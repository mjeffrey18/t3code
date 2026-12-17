import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const STORAGE_KEY = "t3code:custom:thread-details-layout:v1";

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

describe("threadDetailsLayoutStore", () => {
  it("defaults to bar and persists updates and toggles", async () => {
    const { localStorage } = stubTestWindow();
    const store = await import("./threadDetailsLayoutStore");

    expect(store.readThreadDetailsLayoutMode()).toBe("bar");

    store.setThreadDetailsLayoutMode("card");
    expect(store.readThreadDetailsLayoutMode()).toBe("card");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("card");

    store.toggleThreadDetailsLayoutMode();
    expect(store.readThreadDetailsLayoutMode()).toBe("bar");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("bar");

    store.toggleThreadDetailsLayoutMode();
    expect(store.readThreadDetailsLayoutMode()).toBe("card");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("card");
  });

  it("falls back to bar when stored value is invalid", async () => {
    const { localStorage } = stubTestWindow();
    localStorage.setItem(STORAGE_KEY, "invalid-mode");
    const store = await import("./threadDetailsLayoutStore");

    expect(store.readThreadDetailsLayoutMode()).toBe("bar");
  });

  it("falls back to memory override when localStorage.setItem throws and clears it on storage sync", async () => {
    const { testWindow, localStorage } = stubTestWindow({ throwOnSet: true });
    const store = await import("./threadDetailsLayoutStore");

    store.setThreadDetailsLayoutMode("card");
    expect(store.readThreadDetailsLayoutMode()).toBe("card");
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    // A cross-tab storage event clears the memory override and reflects storage state.
    const event = new Event("storage") as StorageEvent;
    Object.defineProperty(event, "key", { value: STORAGE_KEY });
    testWindow.dispatchEvent(event);

    expect(store.readThreadDetailsLayoutMode()).toBe("bar");
  });

  it("syncs updates from cross-tab storage events", async () => {
    const { testWindow, localStorage } = stubTestWindow();
    const store = await import("./threadDetailsLayoutStore");

    expect(store.readThreadDetailsLayoutMode()).toBe("bar");

    localStorage.setItem(STORAGE_KEY, "card");
    const updateEvent = new Event("storage") as StorageEvent;
    Object.defineProperty(updateEvent, "key", { value: STORAGE_KEY });
    testWindow.dispatchEvent(updateEvent);
    expect(store.readThreadDetailsLayoutMode()).toBe("card");

    localStorage.clear();
    const clearEvent = new Event("storage") as StorageEvent;
    Object.defineProperty(clearEvent, "key", { value: null });
    testWindow.dispatchEvent(clearEvent);
    expect(store.readThreadDetailsLayoutMode()).toBe("bar");
  });
});
