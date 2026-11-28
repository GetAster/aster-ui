import { afterEach, expect, test } from "bun:test";
import { defaultPreferences, localPreferences, setDefaultPreferences } from "../src/preferences/local.ts";

/** A complete in-memory Storage, with optional failure. */
function storage(initial: Record<string, string> = {}, options: { failWrites?: boolean } = {}) {
  const data = new Map(Object.entries(initial));
  const fake = {
    get length() { return data.size; },
    key: (index: number) => [...data.keys()][index] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { if (options.failWrites) throw new Error("quota"); data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
  return { data, fake };
}
const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
function install(value: unknown) { Object.defineProperty(globalThis, "localStorage", { configurable: true, value }); }
afterEach(() => {
  if (previous) Object.defineProperty(globalThis, "localStorage", previous); else Reflect.deleteProperty(globalThis, "localStorage");
  setDefaultPreferences(undefined);
});

// Every value shape stored by earlier releases, as the exact text they wrote.
const stored = {
  "aster-grid:orders": JSON.stringify({ current: { columns: [{ field: "id", width: 90 }], sort: [], filters: {}, frozen: 0 }, named: { Mine: { columns: [], sort: [], filters: {}, frozen: 0 } } }),
  "aster-navigator:main": JSON.stringify({ current: { version: 1 }, named: {} }),
  "aster-split:nav": JSON.stringify({ width: 280, collapsed: true }),
  "aster-split:legacy": "312",
  "aster-sidebar:nav": JSON.stringify(["a", "b"]),
  "aster-conversation:composer-mode": "source",
};

test("existing stored state is read under the same keys and shapes", () => {
  install(storage(stored).fake);
  const prefs = localPreferences();
  expect(prefs.get("aster-grid:orders")).toEqual(JSON.parse(stored["aster-grid:orders"]));
  expect(prefs.get("aster-navigator:main")).toEqual({ current: { version: 1 }, named: {} });
  expect(prefs.get("aster-split:nav")).toEqual({ width: 280, collapsed: true });
  expect(prefs.get("aster-split:legacy")).toBe(312);
  expect(prefs.get("aster-sidebar:nav")).toEqual(["a", "b"]);
  expect(prefs.get("aster-conversation:composer-mode")).toBe("source");
  expect(prefs.get("aster-split:absent")).toBeUndefined();
});

test("values written by other code after the preferences exist are read, until this instance has an unsaved change", async () => {
  const { data, fake } = storage({ "aster-split:a": "250" });
  install(fake);
  const prefs = localPreferences();
  expect(prefs.get("aster-split:a")).toBe(250);
  data.set("aster-split:a", JSON.stringify({ width: 300, collapsed: false }));
  expect(prefs.get("aster-split:a")).toEqual({ width: 300, collapsed: false });
  data.delete("aster-split:a");
  expect(prefs.get("aster-split:a")).toBeUndefined();
  prefs.set("aster-split:a", { width: 1, collapsed: true });
  data.set("aster-split:a", "other");
  expect(prefs.get("aster-split:a")).toEqual({ width: 1, collapsed: true });
  await prefs.flush();
  expect(data.get("aster-split:a")).toBe(JSON.stringify({ width: 1, collapsed: true }));
  data.set("aster-split:a", "again");
  expect(prefs.get("aster-split:a")).toBe("again");
});

test("values are written back as the same text earlier releases wrote", async () => {
  const { data, fake } = storage();
  install(fake);
  const prefs = localPreferences();
  prefs.set("aster-split:nav", { width: 280, collapsed: true });
  prefs.set("aster-sidebar:nav", ["a", "b"]);
  prefs.set("aster-conversation:composer-mode", "source");
  prefs.set("aster-grid:orders", JSON.parse(stored["aster-grid:orders"]));
  await prefs.flush();
  expect(data.get("aster-split:nav")).toBe(stored["aster-split:nav"]);
  expect(data.get("aster-sidebar:nav")).toBe(stored["aster-sidebar:nav"]);
  expect(data.get("aster-conversation:composer-mode")).toBe("source");
  expect(data.get("aster-grid:orders")).toBe(stored["aster-grid:orders"]);
});

test("a string that would read back as other JSON is quoted, and round-trips", async () => {
  const { data, fake } = storage();
  install(fake);
  const prefs = localPreferences();
  for (const value of ["42", "true", "null", "[1]", "plain", ""]) prefs.set(`aster-test:${value}`, value);
  await prefs.flush();
  expect(data.get("aster-test:plain")).toBe("plain");
  expect(data.get("aster-test:42")).toBe('"42"');
  const again = localPreferences();
  for (const value of ["42", "true", "null", "[1]", "plain", ""]) expect(again.get(`aster-test:${value}`)).toBe(value);
});

test("removing a key removes it from storage", async () => {
  const { data, fake } = storage({ "aster-sidebar:nav": "[]" });
  install(fake);
  const prefs = localPreferences();
  prefs.remove("aster-sidebar:nav");
  await prefs.flush();
  expect(data.has("aster-sidebar:nav")).toBe(false);
});

test("blocked or absent storage never throws; saves fail into error and retry", async () => {
  Reflect.deleteProperty(globalThis, "localStorage");
  const none = localPreferences();
  expect(none.get("aster-split:x")).toBeUndefined();
  none.set("aster-split:x", { width: 1, collapsed: false });
  expect(none.get("aster-split:x")).toEqual({ width: 1, collapsed: false });
  expect(await none.flush().then(() => "ok", (error: Error) => error.message)).toBe("Browser storage is unavailable.");
  expect(none.error.value?.message).toBe("Browser storage is unavailable.");

  Object.defineProperty(globalThis, "localStorage", { configurable: true, get: () => { throw new Error("denied"); } });
  expect(() => localPreferences()).not.toThrow();

  const { fake } = storage({}, { failWrites: true });
  install(fake);
  const full = localPreferences();
  full.set("aster-split:y", { width: 2, collapsed: false });
  expect(await full.flush().then(() => "ok", () => "failed")).toBe("failed");
  expect(full.get("aster-split:y")).toEqual({ width: 2, collapsed: false });
});

test("the default is this browser's storage until one is set", async () => {
  const { data, fake } = storage({ "aster-split:z": "250" });
  install(fake);
  expect(defaultPreferences().get("aster-split:z")).toBe(250);
  expect(defaultPreferences()).toBe(defaultPreferences());
  const other = localPreferences();
  setDefaultPreferences(other);
  expect(defaultPreferences()).toBe(other);
  setDefaultPreferences(undefined);
  expect(defaultPreferences()).not.toBe(other);
  expect(data.size).toBe(1);
});
