import { signal, type ReadonlySignal } from "@preact/signals-core";

/** The store behind `Preferences`: a browser's storage, a native store, IndexedDB. */
export interface PreferenceBackend {
  /** Everything stored. Called once, by `Preferences.from`. */
  load(): Promise<Readonly<Record<string, unknown>>> | Readonly<Record<string, unknown>>;
  /** Applies changes: a key's new value, or `undefined` to remove it. May throw or reject; the changes are then kept and retried. */
  save(changes: Readonly<Record<string, unknown | undefined>>): Promise<void> | void;
  /**
   * Optional, synchronous: the stored value for one key. A backend that other
   * code can change (browser storage) offers it so reads see those changes;
   * keys with unsaved changes here still read from memory.
   */
  read?(key: string): unknown;
}

/** A backend whose `load` answers at once, for `Preferences.fromSync`. */
export interface SyncPreferenceBackend extends PreferenceBackend {
  load(): Readonly<Record<string, unknown>>;
}

const REMOVED = Symbol("removed");

/**
 * A person's remembered settings: small JSON values by key, read from memory
 * and kept in a backend.
 *
 * Invariants:
 * - Reads are synchronous and see every write at once, saved or not. Without
 *   a backend `read`, they come from memory; with one, a key with no unsaved
 *   change reads the backend's current value.
 * - A key's last write wins. Saves are serialised: one is in flight, and
 *   changes made meanwhile are coalesced into the next, so an older save never
 *   lands after a newer one. Saving starts in a microtask, not inside `set`.
 * - A failed save keeps its changes pending and sets `error`; the next change
 *   or `flush()` retries them. `error` clears when a save succeeds.
 * - Values are JSON data: null, booleans, finite numbers, strings, arrays and
 *   plain objects. `set` stores a copy and `get` returns a copy, so neither
 *   side can change the stored value by mutating its own. A property whose
 *   value is `undefined` is omitted; `set(key, undefined)` removes the key;
 *   anything else (functions, symbols, bigints, NaN or infinite numbers,
 *   cycles, class instances, `undefined` in an array) throws a `TypeError` and
 *   changes nothing. Backend values that are not JSON data are ignored on load.
 */
export class Preferences {
  readonly #backend: PreferenceBackend | undefined;
  readonly #values = new Map<string, unknown>();
  readonly #pending = new Map<string, unknown>();
  /** The batch being saved: still unsaved, so it reads from memory. */
  #flying: ReadonlyMap<string, unknown> | undefined;
  readonly #error = signal<Error | undefined>(undefined);
  #inflight: Promise<void> | undefined;
  #scheduled = false;

  /** The last save's failure, until a save succeeds. */
  readonly error: ReadonlySignal<Error | undefined> = this.#error;

  /** Prefer `memory`, `from` or `fromSync`; `loaded` is what the backend already holds. */
  constructor(backend: PreferenceBackend | undefined, loaded: Readonly<Record<string, unknown>>) {
    this.#backend = backend;
    for (const [key, value] of Object.entries(loaded)) {
      try { this.#values.set(key, json(value)); } catch { /* not JSON data: ignored */ }
    }
  }

  /** Preferences kept only for the life of the page. */
  static memory(): Preferences {
    return new Preferences(undefined, {});
  }

  /** Preferences backed by `backend`, ready once it has loaded. */
  static async from(backend: PreferenceBackend): Promise<Preferences> {
    return new Preferences(backend, await backend.load());
  }

  /** As `from`, for a backend that loads synchronously (browser storage). */
  static fromSync(backend: SyncPreferenceBackend): Preferences {
    const loaded = backend.load();
    if (typeof (loaded as { then?: unknown } | null)?.then === "function") throw new TypeError("fromSync needs a backend whose load is synchronous; use from");
    return new Preferences(backend, loaded);
  }

  get(key: string): unknown;
  get<T>(key: string): T | undefined;
  get(key: string): unknown {
    this.#refresh(key);
    return this.#values.has(key) ? json(this.#values.get(key)) : undefined;
  }

  /** Brings memory up to date with a backend that can be read and changed elsewhere. */
  #refresh(key: string): void {
    const read = this.#backend?.read;
    if (!read || this.#pending.has(key) || this.#flying?.has(key)) return;
    let stored: unknown;
    try { stored = read.call(this.#backend, key); } catch { stored = undefined; }
    try {
      if (stored === undefined) this.#values.delete(key); else this.#values.set(key, json(stored));
    } catch { this.#values.delete(key); }
  }

  set(key: string, value: unknown): void {
    if (value === undefined) return this.remove(key);
    const next = json(value);
    this.#refresh(key);
    if (!this.#pending.has(key) && this.#values.has(key) && same(this.#values.get(key), next)) return;
    this.#values.set(key, next);
    this.#pending.set(key, next);
    this.#schedule();
  }

  remove(key: string): void {
    this.#refresh(key);
    if (!this.#pending.has(key) && !this.#values.has(key)) return;
    this.#values.delete(key);
    this.#pending.set(key, REMOVED);
    this.#schedule();
  }

  /** Resolves when everything set so far is saved; rejects with the error when a save fails. */
  async flush(): Promise<void> {
    for (;;) {
      if (!this.#inflight && this.#pending.size) this.#start();
      if (!this.#inflight) return;
      await this.#inflight;
      const error = this.#error.peek();
      if (error && this.#pending.size) throw error;
    }
  }

  #schedule(): void {
    if (!this.#backend) { this.#pending.clear(); return; }
    if (this.#inflight || this.#scheduled) return;
    this.#scheduled = true;
    queueMicrotask(() => {
      this.#scheduled = false;
      if (!this.#inflight && this.#pending.size) this.#start();
    });
  }

  #start(): void {
    if (this.#backend) this.#inflight = this.#run(this.#backend);
  }

  /** Clears `#inflight` synchronously on exit, so a write that follows always schedules a save. */
  async #run(backend: PreferenceBackend): Promise<void> {
    // Yield first so a synchronous failure still ends after `#start` has stored this promise.
    await null;
    try {
      while (this.#pending.size) {
        const batch = new Map(this.#pending);
        this.#pending.clear();
        this.#flying = batch;
        try {
          await backend.save(Object.fromEntries([...batch].map(([key, value]) => [key, value === REMOVED ? undefined : value])));
        } catch (cause) {
          // Writes made during the save are newer and stay; the rest return to pending.
          for (const [key, value] of batch) if (!this.#pending.has(key)) this.#pending.set(key, value);
          this.#error.value = cause instanceof Error ? cause : new Error(String(cause));
          return;
        } finally {
          this.#flying = undefined;
        }
      }
      this.#error.value = undefined;
    } finally {
      this.#inflight = undefined;
    }
  }
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** A deep copy of JSON data; throws a TypeError for anything else. */
function json(value: unknown, seen: readonly object[] = []): unknown {
  switch (typeof value) {
    case "string":
    case "boolean":
      return value;
    case "number":
      if (!Number.isFinite(value)) throw new TypeError("a preference must be JSON data: numbers must be finite");
      return value;
    case "object": {
      if (value === null) return null;
      if (seen.includes(value)) throw new TypeError("a preference must be JSON data: no cycles");
      const path = [...seen, value];
      if (Array.isArray(value)) return value.map(item => {
        if (item === undefined) throw new TypeError("a preference must be JSON data: undefined in an array");
        return json(item, path);
      });
      const proto = Object.getPrototypeOf(value);
      if (proto !== Object.prototype && proto !== null) throw new TypeError("a preference must be JSON data: plain objects only");
      const out: Record<string, unknown> = {};
      for (const [key, item] of Object.entries(value)) {
        if (item !== undefined) Object.defineProperty(out, key, { value: json(item, path), enumerable: true, writable: true, configurable: true });
      }
      return out;
    }
    default:
      throw new TypeError(`a preference must be JSON data, not ${typeof value}`);
  }
}
