import { batch, signal, type ReadonlySignal } from "@preact/signals-core";
import type { Criteria, Query, SortKey } from "../criteria/ast.ts";
import { sortComparator } from "../criteria/evaluate.ts";
import { hasRelative } from "../criteria/relative.ts";
import { ODataError } from "../odata/errors.ts";
import type { ODataSource } from "../odata/source.ts";
import {
  DeltaExpiredError,
  RetryLaterError,
  type RemovedReason,
  type TrackedKey,
  type TrackedRowData,
  type TrackingLimits,
  type TrackingRefusal,
} from "../odata/tracking.ts";
import type { Entity, EntityType } from "../schema/model.ts";
import type { StoredRecord } from "../store/store.ts";

/** What a tracked query reads: one set, as a complete single-table query. */
export interface TrackedQueryDefinition {
  readonly set: string;
  /** Not relative dates: the defining query must read the same way each time it is rebuilt. */
  readonly filter?: Criteria;
  /** Direct properties. Key properties are added, so every row is identifiable. */
  readonly select?: readonly string[];
  /** The order `records` keeps, over selected fields; key order by default. */
  readonly sort?: readonly SortKey[];
}

export type TrackedStatus = "current" | "refreshing" | "rebaselining" | "error";
export type TrackedMode = "tracked" | "snapshot";

/** A row of a tracked query. `key` is the row's identity in this query only; it is not a `RecordStore` key. */
export interface TrackedRow extends StoredRecord {
  readonly key: TrackedKey;
}

export interface TrackedRemoval {
  readonly key: TrackedKey;
  /** What the service said; Aster's does not say. Either reason removes the row from this query's result. */
  readonly reason?: RemovedReason;
}

/** What one `refresh()` did. */
export interface TrackedRefresh {
  readonly upserted: number;
  readonly removed: readonly TrackedRemoval[];
  /** The rows were replaced by a full read (a 410, a snapshot, or no checkpoint). */
  readonly rebaselined: boolean;
}

export interface TrackOptions {
  /** Aborting during the initial load rejects `track()` and publishes nothing. */
  readonly signal?: AbortSignal;
  readonly limits?: TrackingLimits;
  /** Retries of a 429 or 503 within one refresh; 5 by default. */
  readonly retries?: number;
  /** Longest wait honoured from `Retry-After`, in milliseconds; 60 000 by default. */
  readonly maxRetryDelayMs?: number;
  /** Waits `ms`, rejecting when `signal` aborts. Injectable for tests; `setTimeout` by default. */
  readonly wait?: (ms: number, signal: AbortSignal) => Promise<void>;
}

const DEFAULT_RETRY_MS = 1000;

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
    };
    const onAbort = () => {
      done();
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      done();
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * A read-only result kept current with the service's delta protocol. It owns
 * its rows and never writes the `RecordStore`.
 *
 * Invariants: rows and the checkpoint change together, after a whole
 * request sequence has been read; a 410, 401 or 403 stops presenting rows
 * before anything else is asked; nothing is published after `dispose()`.
 * Create one with `DataContext.track()`.
 */
export class TrackedQuery {
  readonly #source: ODataSource;
  readonly #definition: TrackedQueryDefinition;
  readonly #query: Query;
  readonly #type: EntityType;
  readonly #order: (a: Entity, b: Entity) => number;
  readonly #known: readonly string[] | undefined;
  readonly #options: TrackOptions;
  readonly #wait: (ms: number, signal: AbortSignal) => Promise<void>;
  readonly #onDispose: ((query: TrackedQuery) => void) | undefined;
  readonly #lifetime = new AbortController();
  readonly #rows = new Map<TrackedKey, TrackedRow>();
  /** The entity id each row arrived with, for removals that name a row by id alone. */
  #ids = new Map<TrackedKey, string>();
  readonly #records = signal<readonly TrackedRow[]>([]);
  readonly #status = signal<TrackedStatus>("rebaselining");
  readonly #mode = signal<TrackedMode>("tracked");
  readonly #refusal = signal<TrackingRefusal | undefined>(undefined);
  readonly #error = signal<unknown>(undefined);
  #cursor: string | undefined;
  #generation = 0;
  #running: Promise<TrackedRefresh> | undefined;
  #disposed = false;

  /** Rows in `sort` order. */
  readonly records: ReadonlySignal<readonly TrackedRow[]> = this.#records;
  readonly status: ReadonlySignal<TrackedStatus> = this.#status;
  /** The last failure, until the next refresh succeeds. */
  readonly error: ReadonlySignal<unknown> = this.#error;

  /** Use `DataContext.track()`. */
  constructor(source: ODataSource, definition: TrackedQueryDefinition, options: TrackOptions = {}, onDispose?: (query: TrackedQuery) => void) {
    const type = source.schema.set(definition.set).type;
    if (definition.filter && hasRelative(definition.filter)) throw new Error("a tracked query's filter can't use relative dates");
    const selected = definition.select;
    if (selected) {
      for (const path of selected) if (!type.field(path)) throw new Error(`tracked select '${path}' is not a property of ${type.name}`);
      for (const k of definition.sort ?? []) if (!selected.includes(k.field)) throw new Error(`tracked sort field '${k.field}' is not selected`);
    }
    this.#source = source;
    this.#definition = definition;
    this.#type = type;
    this.#order = sortComparator(definition.sort ?? [], type);
    const select = selected && [...new Set([...selected, ...type.key])];
    this.#known = select;
    this.#query = {
      set: definition.set,
      ...(definition.filter ? { filter: definition.filter } : {}),
      ...(definition.sort?.length ? { orderBy: definition.sort } : {}),
      ...(select ? { select } : {}),
    };
    this.#options = options;
    this.#wait = options.wait ?? sleep;
    this.#onDispose = onDispose;
  }

  /** `"snapshot"` when the service declined tracking: `refresh()` then reads the query in full. */
  get mode(): TrackedMode {
    return this.#mode.value;
  }

  /** Why the service declined tracking, in snapshot mode. */
  get refusal(): TrackingRefusal | undefined {
    return this.#refusal.value;
  }

  /** The delta link of the last change set applied in full; undefined before a baseline or in snapshot mode. */
  get checkpoint(): string | undefined {
    return this.#cursor;
  }

  get definition(): TrackedQueryDefinition {
    return this.#definition;
  }

  get disposed(): boolean {
    return this.#disposed;
  }

  /** The first read. Rejects, with nothing published, when aborted or disposed meanwhile. */
  async load(): Promise<void> {
    const signal = this.#options.signal ? AbortSignal.any([this.#options.signal, this.#lifetime.signal]) : this.#lifetime.signal;
    try {
      await this.#start(signal);
    } catch (e) {
      this.dispose();
      throw e;
    }
  }

  /**
   * Catches up from the checkpoint, reading every page before anything is
   * applied. A call while one is running returns the running one, including
   * during a `Retry-After` wait.
   */
  refresh(): Promise<TrackedRefresh> {
    return this.#start(this.#lifetime.signal);
  }

  #start(signal: AbortSignal): Promise<TrackedRefresh> {
    if (this.#disposed) return Promise.reject(new Error("tracked query is disposed"));
    this.#running ??= this.#cycle(signal).finally(() => {
      this.#running = undefined;
    });
    return this.#running;
  }

  /** Cancels work in flight, clears rows and checkpoint. */
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#generation++;
    this.#lifetime.abort(new DOMException("tracked query disposed", "AbortError"));
    this.#cursor = undefined;
    this.#rows.clear();
    this.#ids.clear();
    this.#records.value = [];
    this.#onDispose?.(this);
  }

  async #cycle(signal: AbortSignal): Promise<TrackedRefresh> {
    const generation = ++this.#generation;
    const alive = () => {
      if (signal.aborted) throw signal.reason ?? new DOMException("aborted", "AbortError");
      if (this.#disposed || generation !== this.#generation) throw new DOMException("refresh superseded", "AbortError");
    };
    const retries = this.#options.retries ?? 5;
    const cap = this.#options.maxRetryDelayMs ?? 60_000;
    let rebaselined = false;
    let waits = 0;
    for (;;) {
      alive();
      const baseline = this.#cursor === undefined;
      this.#status.value = baseline && this.#mode.peek() === "tracked" ? "rebaselining" : "refreshing";
      try {
        const result = baseline ? await this.#baseline(signal, alive) : await this.#delta(signal, alive);
        this.#error.value = undefined;
        this.#status.value = "current";
        return { ...result, rebaselined: rebaselined || baseline };
      } catch (e) {
        alive();
        if (e instanceof DeltaExpiredError && !baseline) {
          // The history may be gone because the policy or caller changed: stop showing what it protected.
          this.#clear();
          rebaselined = true;
          continue;
        }
        if (e instanceof RetryLaterError && waits < retries) {
          waits++;
          await this.#wait(Math.min(e.retryAfterMs ?? DEFAULT_RETRY_MS, cap), signal);
          continue;
        }
        if (e instanceof ODataError && (e.status === 401 || e.status === 403)) this.#clear();
        else if (e instanceof DeltaExpiredError) this.#clear();
        this.#error.value = e;
        this.#status.value = "error";
        throw e;
      }
    }
  }

  async #baseline(signal: AbortSignal, alive: () => void): Promise<Omit<TrackedRefresh, "rebaselined">> {
    const read = await this.#source.trackedRead(this.#query, { signal, ...(this.#options.limits ? { limits: this.#options.limits } : {}) });
    alive();
    const next = new Map<TrackedKey, TrackedRow>();
    const ids = new Map<TrackedKey, string>();
    for (const row of read.rows) {
      next.set(row.key, this.#row(row));
      if (row.id !== undefined) ids.set(row.key, row.id);
    }
    const removed = [...this.#rows.keys()].filter((k) => !next.has(k)).map((key) => ({ key }));
    batch(() => {
      this.#rows.clear();
      for (const [k, row] of next) this.#rows.set(k, row);
      this.#ids = ids;
      this.#cursor = read.tracked ? read.deltaLink : undefined;
      this.#mode.value = read.tracked ? "tracked" : "snapshot";
      this.#refusal.value = read.tracked ? undefined : read.refusal;
      this.#publish();
    });
    return { upserted: next.size, removed };
  }

  async #delta(signal: AbortSignal, alive: () => void): Promise<Omit<TrackedRefresh, "rebaselined">> {
    const link = this.#cursor!;
    const delta = await this.#source.changes(link, { set: this.#definition.set, signal, ...(this.#options.limits ? { limits: this.#options.limits } : {}) });
    alive();
    const next = new Map(this.#rows);
    const ids = new Map(this.#ids);
    const removed: TrackedRemoval[] = [];
    let upserted = 0;
    for (const c of delta.changes) {
      if (c.kind === "upsert") {
        next.set(c.row.key, this.#row(this.#merged(next.get(c.row.key), c.row)));
        if (c.row.id !== undefined) ids.set(c.row.key, c.row.id);
        upserted++;
      } else {
        // An id that names no row held is a removal of something this query never showed.
        const key = c.key ?? [...ids].find(([, id]) => id === c.id)?.[0];
        if (key === undefined) continue;
        next.delete(key);
        ids.delete(key);
        removed.push({ key, ...(c.reason ? { reason: c.reason } : {}) });
      }
    }
    batch(() => {
      this.#rows.clear();
      for (const [k, row] of next) this.#rows.set(k, row);
      this.#ids = ids;
      this.#cursor = delta.deltaLink;
      this.#publish();
    });
    return { upserted, removed };
  }

  /** A changed entity carries at least its changed properties; the rest stay as they were. */
  #merged(before: TrackedRow | undefined, data: TrackedRowData): TrackedRowData {
    if (!before) return data;
    const { record } = data;
    const hidden = record.hidden ?? before.hidden;
    return {
      key: data.key,
      record: { ...record, entity: { ...before.entity, ...record.entity }, ...(hidden ? { hidden } : {}) },
    };
  }

  #row(data: TrackedRowData): TrackedRow {
    const { record } = data;
    const hidden = record.hidden;
    const known = this.#known ?? (hidden ? this.#type.fields.map((f) => f.name) : undefined);
    return {
      ...record,
      key: data.key,
      ...(known ? { known: new Set(known.filter((name) => !hidden?.has(name))) } : {}),
    };
  }

  #clear(): void {
    batch(() => {
      this.#cursor = undefined;
      this.#rows.clear();
      this.#ids.clear();
      this.#records.value = [];
    });
  }

  #publish(): void {
    const rows = [...this.#rows.values()];
    rows.sort((a, b) => this.#order(a.entity, b.entity) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    this.#records.value = rows;
  }
}
