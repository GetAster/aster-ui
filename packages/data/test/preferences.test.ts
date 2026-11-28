import { expect, test } from "bun:test";
import { Preferences, type PreferenceBackend } from "../src/index.ts";

type Changes = Readonly<Record<string, unknown>>;

/** A backend whose saves finish only when the test lets them. */
function manual(initial: Record<string, unknown> = {}) {
  const saves: { changes: Changes; done: () => void; fail: (error: Error) => void }[] = [];
  const stored = { ...initial };
  const applied: Changes[] = [];
  const backend: PreferenceBackend = {
    load: () => ({ ...stored }),
    save: changes => new Promise<void>((resolve, reject) => {
      saves.push({
        changes,
        done: () => {
          for (const [key, value] of Object.entries(changes)) { if (value === undefined) delete stored[key]; else stored[key] = value; }
          applied.push(changes);
          resolve();
        },
        fail: reject,
      });
    }),
  };
  return { backend, saves, stored, applied };
}
const ticks = async (n = 5) => { for (let i = 0; i < n; i++) await Promise.resolve(); };

test("reads are synchronous, copy on the way in and out, and see unsaved writes", async () => {
  const prefs = await Preferences.from({ load: async () => ({ a: { n: 1 } }), save() {} });
  expect(prefs.get("a")).toEqual({ n: 1 });
  const value = { list: [1, 2] };
  prefs.set("b", value);
  value.list.push(3);
  expect(prefs.get("b")).toEqual({ list: [1, 2] });
  (prefs.get<{ list: number[] }>("b")!).list.push(9);
  expect(prefs.get("b")).toEqual({ list: [1, 2] });
  prefs.remove("a");
  expect(prefs.get("a")).toBeUndefined();
  expect(prefs.get("missing")).toBeUndefined();
});

test("memory preferences keep values, never error, and flush at once", async () => {
  const prefs = Preferences.memory();
  prefs.set("k", "v");
  await prefs.flush();
  expect(prefs.get("k")).toBe("v");
  expect(prefs.error.value).toBeUndefined();
});

test("fromSync loads without waiting and rejects an asynchronous backend", () => {
  const prefs = Preferences.fromSync({ load: () => ({ k: 1 }), save() {} });
  expect(prefs.get("k")).toBe(1);
  expect(() => Preferences.fromSync({ load: (async () => ({})) as never, save() {} })).toThrow(TypeError);
});

test("values that are not JSON data throw and change nothing; undefined removes", async () => {
  const prefs = Preferences.memory();
  prefs.set("keep", 1);
  const cycle: Record<string, unknown> = {}; cycle.self = cycle;
  for (const bad of [() => 1, Symbol("s"), 1n, Number.NaN, Infinity, cycle, new Date(), new Map(), [undefined]]) {
    expect(() => prefs.set("keep", bad)).toThrow(TypeError);
  }
  expect(prefs.get("keep")).toBe(1);
  prefs.set("object", { a: undefined, b: 2 });
  expect(prefs.get("object")).toEqual({ b: 2 });
  prefs.set("keep", undefined);
  expect(prefs.get("keep")).toBeUndefined();
  const odd = Preferences.fromSync({ load: () => ({ ok: 1, bad: new Date(), worse: () => 1 }), save() {} });
  expect(odd.get("ok")).toBe(1);
  expect(odd.get("bad")).toBeUndefined();
});

test("a key's last write wins and writes before the microtask coalesce into one save", async () => {
  const { backend, saves } = manual();
  const prefs = Preferences.fromSync(backend as never);
  prefs.set("a", 1); prefs.set("a", 2); prefs.set("b", "x"); prefs.remove("b"); prefs.set("c", 3);
  expect(saves).toHaveLength(0);
  await ticks();
  expect(saves).toHaveLength(1);
  expect(saves[0]!.changes).toEqual({ a: 2, b: undefined, c: 3 });
  saves[0]!.done();
  await prefs.flush();
});

test("saves are serialised: changes made during a save wait and coalesce into the next", async () => {
  const { backend, saves, stored } = manual();
  const prefs = Preferences.fromSync(backend as never);
  prefs.set("a", 1);
  await ticks();
  expect(saves).toHaveLength(1);
  prefs.set("a", 2); prefs.set("a", 3); prefs.set("b", 1);
  await ticks();
  expect(saves).toHaveLength(1);
  saves[0]!.done();
  await ticks();
  expect(saves).toHaveLength(2);
  expect(saves[1]!.changes).toEqual({ a: 3, b: 1 });
  saves[1]!.done();
  await prefs.flush();
  expect(stored).toEqual({ a: 3, b: 1 });
});

test("a write just as a save finishes is still saved", async () => {
  const { backend, saves } = manual();
  const prefs = Preferences.fromSync(backend as never);
  prefs.set("a", 1);
  await ticks();
  saves[0]!.done();
  prefs.set("a", 2);
  await ticks();
  expect(saves).toHaveLength(2);
  expect(saves[1]!.changes).toEqual({ a: 2 });
  saves[1]!.done();
  await prefs.flush();
});

test("a failed save keeps changes pending, sets error and retries on the next change", async () => {
  const { backend, saves, stored } = manual();
  const prefs = Preferences.fromSync(backend as never);
  prefs.set("a", 1);
  await ticks();
  saves[0]!.fail(new Error("disk full"));
  await ticks();
  expect(prefs.error.value?.message).toBe("disk full");
  expect(prefs.get("a")).toBe(1);
  expect(saves).toHaveLength(1);
  prefs.set("b", 2);
  await ticks();
  expect(saves).toHaveLength(2);
  expect(saves[1]!.changes).toEqual({ a: 1, b: 2 });
  saves[1]!.done();
  await ticks();
  expect(prefs.error.value).toBeUndefined();
  expect(stored).toEqual({ a: 1, b: 2 });
});

test("a failed save does not overwrite a newer write made during it", async () => {
  const { backend, saves, stored } = manual();
  const prefs = Preferences.fromSync(backend as never);
  prefs.set("a", 1); prefs.set("b", 1);
  await ticks();
  prefs.set("a", 2);
  saves[0]!.fail(new Error("x"));
  await ticks();
  const retry = prefs.flush();
  await ticks();
  expect(saves[1]!.changes).toEqual({ a: 2, b: 1 });
  saves[1]!.done();
  await retry;
  expect(stored).toEqual({ a: 2, b: 1 });
});

test("a backend that throws synchronously is an error, not an unhandled exception", async () => {
  let fail = true;
  const seen: Changes[] = [];
  const prefs = Preferences.fromSync({ load: () => ({}), save(changes) { if (fail) throw new Error("blocked"); seen.push(changes); } });
  prefs.set("a", 1);
  expect(await prefs.flush().then(() => "resolved", (error: Error) => error.message)).toBe("blocked");
  expect(prefs.error.value?.message).toBe("blocked");
  fail = false;
  await prefs.flush();
  expect(seen).toEqual([{ a: 1 }]);
  expect(prefs.error.value).toBeUndefined();
});

test("flush resolves with nothing pending, waits for in-flight and queued saves, and rejects on failure", async () => {
  const { backend, saves } = manual();
  const prefs = Preferences.fromSync(backend as never);
  await prefs.flush();
  prefs.set("a", 1);
  let flushed = false;
  const flush = prefs.flush().then(() => { flushed = true; });
  await ticks();
  prefs.set("a", 2);
  saves[0]!.done();
  await ticks();
  expect(flushed).toBe(false);
  saves[1]!.done();
  await flush;
  expect(flushed).toBe(true);

  prefs.set("a", 3);
  const outcome = prefs.flush().then(() => "resolved", (error: Error) => error.message);
  await ticks();
  saves[2]!.fail(new Error("nope"));
  expect(await outcome).toBe("nope");
  expect(prefs.error.value?.message).toBe("nope");
});

test("an unchanged value is not saved again, a removal of an absent key is not saved at all", async () => {
  const { backend, saves } = manual({ a: { n: 1 } });
  const prefs = Preferences.fromSync(backend as never);
  prefs.set("a", { n: 1 });
  prefs.remove("nothing");
  await ticks();
  expect(saves).toHaveLength(0);
  await prefs.flush();
});

test("a removed key is saved as undefined and a later set revives it", async () => {
  const { backend, saves, stored } = manual({ a: 1 });
  const prefs = Preferences.fromSync(backend as never);
  prefs.remove("a");
  await ticks();
  expect(saves[0]!.changes).toEqual({ a: undefined });
  saves[0]!.done();
  prefs.set("a", 5);
  await ticks();
  saves[1]!.done();
  await prefs.flush();
  expect(stored).toEqual({ a: 5 });
});

test("saves applied to the backend never land out of order", async () => {
  const { backend, saves, applied } = manual();
  const prefs = Preferences.fromSync(backend as never);
  for (let i = 1; i <= 5; i++) { prefs.set("n", i); await ticks(); }
  while (saves.length > applied.length) { saves[applied.length]!.done(); await ticks(); }
  await prefs.flush();
  expect(applied.map(c => c.n)).toEqual([...applied.map(c => c.n)].sort());
  expect(applied.at(-1)).toEqual({ n: 5 });
});

test("a backend read shows outside changes for keys without unsaved changes", async () => {
  const store: Record<string, unknown> = { a: 1 };
  let release: (() => void) | undefined;
  const prefs = Preferences.fromSync({
    load: () => ({}),
    read: key => store[key],
    save: changes => new Promise<void>(resolve => { release = () => { Object.assign(store, changes); resolve(); }; }),
  });
  expect(prefs.get("a")).toBe(1);
  store.a = 2;
  expect(prefs.get("a")).toBe(2);
  delete store.a;
  expect(prefs.get("a")).toBeUndefined();
  prefs.set("b", 1);
  store.b = "outside";
  expect(prefs.get("b")).toBe(1);
  await ticks();
  store.b = "outside again";
  expect(prefs.get("b")).toBe(1);
  release!();
  await prefs.flush();
  expect(prefs.get("b")).toBe(1);
  store.b = 3;
  expect(prefs.get("b")).toBe(3);
});

test("a throwing backend read reads as absent; unsaved values stay readable after a failed save", async () => {
  const prefs = Preferences.fromSync({
    load: () => ({}),
    read: () => { throw new Error("blocked"); },
    save() { throw new Error("blocked"); },
  });
  expect(prefs.get("a")).toBeUndefined();
  prefs.set("a", 5);
  await prefs.flush().catch(() => undefined);
  expect(prefs.get("a")).toBe(5);
  prefs.remove("a");
  expect(prefs.get("a")).toBeUndefined();
});
