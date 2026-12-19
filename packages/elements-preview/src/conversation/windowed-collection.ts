// A bounded window over a long ordered set, read by keyset and kept live by
// tracking only the window's own key range. Used through windowedConversation.
import { batch, signal, type ReadonlySignal } from "@preact/signals-core";
import { ODataError, sortComparator, type Criteria, type DataContext, type Entity, type SortKey, type TrackedQuery, type TrackedRefresh, type Value } from "@getaster/data";

/**
 * Follows one tracked range's checkpoint and calls `pull` when it may have
 * changed (and once when it starts); returns the range's watch.
 */
export type ChangeHints = (tracked: TrackedQuery, pull: () => Promise<TrackedRefresh | undefined>) => ChangeWatch;

/** One tracked range's hints. */
export interface ChangeWatch {
  stop(): void;
  /**
   * Pulls now, as a hint would. Every catch-up of a watched range goes
   * through here, so the hint source knows the checkpoint applied.
   */
  wake(): Promise<void>;
}

export interface WindowedOptions {
  readonly set: string;
  /** Immutable ordering fields, ascending; the last one is unique (`["seq", "id"]`). */
  readonly order: readonly string[];
  /** A scope the service doesn't already apply. */
  readonly filter?: Criteria;
  readonly select?: readonly string[];
  /** Rows per keyset read; 50 by default. */
  readonly pageSize?: number;
  /** Most rows the window keeps, and so the most one tracked range holds; 300 by default, at most 9,000. */
  readonly maxEntries?: number;
  /** Keep the window's range tracked; on by default. */
  readonly live?: boolean;
  /** How long navigation must pause before the tracked range moves to the new window; 250 ms by default. */
  readonly settleMs?: number;
  /** Newer rows counted beyond the window before the arrivals range is re-anchored; 1,000 by default. */
  readonly arrivalsLimit?: number;
  /**
   * Follows a tracked range's checkpoint and calls `pull` on each hint that it
   * changed (and once when it starts). Without it, the host calls `refresh()`.
   */
  readonly watch?: ChangeHints;
  /**
   * Rows of the tracked range that changed, arrived or went since the window
   * last had them, as each baseline or change set applies. Rows leaving only
   * because the window moved or trimmed are not removals.
   */
  readonly onChange?: (change: { readonly upserted: readonly Entity[]; readonly removed: readonly Value[] }) => void;
  /** Access to the set was refused (401 or 403): the rows are gone and tracking has stopped. */
  readonly onWithdraw?: (error: unknown) => void;
  /** Following stopped for another reason (the service failed, a link was refused); rows stay and tracking retries. */
  readonly onInterrupt?: (error: unknown) => void;
  /** Following works again after an interruption. */
  readonly onResume?: () => void;
}

/** What one operation cost: requests made and rows read. */
export interface WindowedTrace {
  readonly operation: string;
  readonly requests: number;
  readonly rows: number;
  readonly ms: number;
}

type Key = readonly Value[];

/**
 * A window of at most `maxEntries` rows of one ordered set: the latest rows,
 * rows around one row, and pages older and newer than what it holds. The rows
 * in the window are tracked as one closed key range (open above when the
 * window reaches the newest row), so edits, removals and arrivals inside it
 * apply without reading anything outside it. Away from the newest rows, a
 * second small range counts arrivals. Nothing between the window and the
 * newest rows is read, kept or tracked.
 */
export class WindowedCollection {
  readonly #ctx: DataContext;
  readonly #o: Required<Omit<WindowedOptions, "filter" | "select" | "watch" | "onChange" | "onWithdraw" | "onInterrupt" | "onResume">> & Pick<WindowedOptions, "filter" | "select" | "watch" | "onChange" | "onWithdraw" | "onInterrupt" | "onResume">;
  readonly #compare: (a: Entity, b: Entity) => number;
  readonly #rows = signal<readonly Entity[]>([]);
  readonly #hasOlder = signal(false);
  readonly #hasNewer = signal(false);
  readonly #arrivals = signal(0);
  readonly #busy = signal<string | undefined>(undefined);
  readonly #error = signal<unknown>(undefined);
  readonly #traces: WindowedTrace[] = [];
  /** Bumped by each navigation; an answer for an older one is dropped. */
  #generation = 0;
  #range: Range | undefined;
  #recent: Recent | undefined;
  #settle: ReturnType<typeof setTimeout> | undefined;
  /** Aborts a range baseline still loading once another supersedes it, so they never queue up behind the service's limits. */
  #loading: AbortController | undefined;
  #disposed = false;

  readonly rows: ReadonlySignal<readonly Entity[]> = this.#rows;
  readonly hasOlder: ReadonlySignal<boolean> = this.#hasOlder;
  /** False when the window holds the newest row. */
  readonly hasNewer: ReadonlySignal<boolean> = this.#hasNewer;
  /** Rows newer than the window, counted while it is away from the newest; capped near `arrivalsLimit`. */
  readonly arrivals: ReadonlySignal<number> = this.#arrivals;
  readonly busy: ReadonlySignal<string | undefined> = this.#busy;
  readonly error: ReadonlySignal<unknown> = this.#error;

  constructor(ctx: DataContext, options: WindowedOptions) {
    const maxEntries = options.maxEntries ?? 300;
    if (maxEntries > 9000) throw new Error("maxEntries must stay under a tracked range's 10,000 rows");
    this.#ctx = ctx;
    this.#o = { pageSize: 50, live: true, settleMs: 250, arrivalsLimit: 1000, ...options, maxEntries };
    this.#compare = sortComparator(this.#sort(), ctx.source.schema.set(options.set).type);
  }

  /** What each operation cost so far. */
  get traces(): readonly WindowedTrace[] { return this.#traces; }
  /** Tracked ranges held now: the window's, and the arrivals range while away from the newest. */
  #recoveries = 0;
  /** Checkpoints re-read after the service let them go (410) since this window was made. */
  get recoveries(): number { return this.#recoveries; }

  get watches(): number { return (this.#range ? 1 : 0) + (this.#recent ? 1 : 0); }

  /** The newest `pageSize` rows. */
  latest(signal?: AbortSignal): Promise<void> {
    return this.#navigate("latest", signal, async (trace) => {
      const page = await this.#read(trace, undefined, "before", this.#o.pageSize + 1);
      const hasOlder = page.length > this.#o.pageSize;
      return { rows: page.slice(-this.#o.pageSize), hasOlder, hasNewer: false };
    });
  }

  /** The oldest `pageSize` rows. */
  earliest(signal?: AbortSignal): Promise<void> {
    return this.#navigate("earliest", signal, async (trace) => {
      const page = await this.#read(trace, undefined, "after", this.#o.pageSize + 1);
      return { rows: page.slice(0, this.#o.pageSize), hasOlder: false, hasNewer: page.length > this.#o.pageSize };
    });
  }

  /** `pageSize` rows each side of the row with key `key`, that row included. Rejects when it no longer exists. */
  around(key: Value | readonly Value[], signal?: AbortSignal): Promise<void> {
    return this.#navigate("around", signal, async (trace) => {
      const set = this.#o.set;
      const keyValues = Array.isArray(key) ? key : [key];
      trace.requests++;
      const anchor = (await this.#ctx.source.get(set, keyValues as never)).entity;
      trace.signal?.throwIfAborted();
      const at = this.#key(anchor);
      const half = Math.ceil(this.#o.pageSize / 2);
      const [before, after] = await Promise.all([
        this.#read(trace, at, "before", half + 1),
        this.#read(trace, at, "after", half + 1),
      ]);
      return {
        rows: [...before.slice(-half), anchor, ...after.slice(0, half)],
        hasOlder: before.length > half,
        hasNewer: after.length > half,
      };
    });
  }

  /** Reads a page before the first row, dropping the newest rows past `maxEntries`. False when there is nothing older. */
  async older(signal?: AbortSignal): Promise<boolean> {
    const first = this.#rows.peek()[0];
    if (!first || !this.#hasOlder.peek()) return false;
    await this.#extend("older", signal, async (trace) => {
      const page = await this.#read(trace, this.#key(first), "before", this.#o.pageSize + 1);
      const rows = [...page.slice(-this.#o.pageSize), ...this.#rows.peek()];
      const drop = Math.max(0, rows.length - this.#o.maxEntries);
      return { rows: drop ? rows.slice(0, -drop) : rows, hasOlder: page.length > this.#o.pageSize, hasNewer: this.#hasNewer.peek() || drop > 0 };
    });
    return true;
  }

  /** Reads a page after the last row, dropping the oldest rows past `maxEntries`. False when the window holds the newest. */
  async newer(signal?: AbortSignal): Promise<boolean> {
    const last = this.#rows.peek().at(-1);
    if (!last || !this.#hasNewer.peek()) return false;
    await this.#extend("newer", signal, async (trace) => {
      const page = await this.#read(trace, this.#key(last), "after", this.#o.pageSize + 1);
      const rows = [...this.#rows.peek(), ...page.slice(0, this.#o.pageSize)];
      const drop = Math.max(0, rows.length - this.#o.maxEntries);
      return { rows: rows.slice(drop), hasOlder: this.#hasOlder.peek() || drop > 0, hasNewer: page.length > this.#o.pageSize };
    });
    return true;
  }

  /**
   * Catches the tracked ranges up: edits, removals and arrivals in the
   * window, and the count of newer rows. Each range reads its whole change
   * set before anything applies.
   */
  async refresh(): Promise<void> {
    const range = this.#range;
    const recent = this.#recent;
    // A watched range catches up through its hints, which then acknowledge the checkpoint applied.
    if (range?.watch || recent?.watch) {
      await Promise.all([range?.watch?.wake(), recent?.watch?.wake()]);
      return;
    }
    const started = performance.now();
    const results = (await Promise.all([range?.tracked.refresh(), recent?.tracked.refresh()]).catch((e) => this.#fail(e, true))).map((r) => this.#recovered(r));
    if (range || recent) this.#resumed();
    if (range && range === this.#range && results[0]) this.#applyRange(range, results[0]);
    if (recent && recent === this.#recent) this.#countArrivals(recent);
    this.#trace({ operation: "refresh", requests: 0, rows: (results[0]?.upserted ?? 0) + (results[1]?.upserted ?? 0), ms: performance.now() - started });
  }

  dispose(): void {
    this.#disposed = true;
    this.#generation++;
    clearTimeout(this.#settle);
    this.#loading?.abort();
    this.#stop(this.#range);
    this.#stop(this.#recent);
    this.#range = this.#recent = undefined;
  }

  /**
   * Records a failure and rethrows it. A refusal of access withdraws what the
   * caller could see: rows, tracking and watches go, so nothing from the
   * scope stays on screen.
   */
  #fail(e: unknown, following = false): never {
    if (e instanceof ODataError && (e.status === 401 || e.status === 403)) {
      this.#generation++;
      clearTimeout(this.#settle);
      this.#loading?.abort();
      this.#stop(this.#range);
      this.#stop(this.#recent);
      this.#range = this.#recent = undefined;
      batch(() => {
        this.#rows.value = [];
        this.#hasOlder.value = this.#hasNewer.value = false;
        this.#arrivals.value = 0;
        this.#error.value = e;
      });
      this.#o.onWithdraw?.(e);
    } else {
      this.#error.value = e;
      if (following) this.#interrupt(e);
    }
    throw e;
  }

  #interrupted = false;
  #retryMs = 1_000;
  #interrupt(e: unknown): void {
    if (this.#disposed || (e instanceof DOMException && e.name === "AbortError")) return;
    if (!this.#interrupted) { this.#interrupted = true; this.#o.onInterrupt?.(e); }
  }
  #resumed(): void {
    this.#retryMs = 1_000;
    if (!this.#interrupted) return;
    this.#interrupted = false;
    this.#error.value = undefined;
    this.#o.onResume?.();
  }

  /** Tries following again now: tracks the window if it isn't tracked, or catches it up. */
  resume(): void {
    if (this.#disposed || !this.#rows.peek().length) return;
    if (!this.#range) this.#scheduleTracking(this.#generation);
    else void this.refresh().catch(() => {});
  }

  /** Checkpoints the service no longer holds are re-read in place, never shown empty; counted for diagnosis. */
  #recovered<T extends TrackedRefresh | undefined>(result: T): T {
    if (result?.rebaselined) {
      this.#recoveries++;
      this.#trace({ operation: "recover", requests: 1, rows: result.upserted, ms: 0 });
    }
    return result;
  }

  #stop(held: { readonly tracked: TrackedQuery; watch: ChangeWatch | undefined } | undefined): void {
    held?.watch?.stop();
    held?.tracked.dispose();
  }

  // ── navigation ──

  async #navigate(name: string, signal: AbortSignal | undefined, read: (trace: Trace) => Promise<Window>): Promise<void> {
    const generation = ++this.#generation;
    clearTimeout(this.#settle);
    // A new place: what was tracked no longer covers the window.
    this.#stop(this.#range);
    this.#range = undefined;
    await this.#run(name, generation, signal, read);
  }

  async #extend(name: string, signal: AbortSignal | undefined, read: (trace: Trace) => Promise<Window>): Promise<void> {
    await this.#run(name, ++this.#generation, signal, read);
  }

  async #run(name: string, generation: number, signal: AbortSignal | undefined, read: (trace: Trace) => Promise<Window>): Promise<void> {
    signal?.throwIfAborted();
    const trace: Trace = { requests: 0, rows: 0, ...(signal ? { signal } : {}) };
    const started = performance.now();
    this.#busy.value = name;
    try {
      const window = await read(trace);
      // A cancelled read changes nothing; the caller has moved on.
      signal?.throwIfAborted();
      if (generation !== this.#generation || this.#disposed) return;
      batch(() => {
        this.#rows.value = window.rows;
        this.#hasOlder.value = window.hasOlder;
        this.#hasNewer.value = window.hasNewer;
        this.#error.value = undefined;
      });
      this.#trace({ operation: name, requests: trace.requests, rows: trace.rows, ms: performance.now() - started });
      this.#scheduleTracking(generation);
    } catch (e) {
      if (generation === this.#generation && !signal?.aborted) this.#fail(e);
      throw e;
    } finally {
      if (generation === this.#generation) this.#busy.value = undefined;
    }
  }

  /** One keyset read of `top` rows strictly before or after `at` (or the newest rows), in ascending order. */
  async #read(trace: Trace, at: Key | undefined, side: "before" | "after", top: number): Promise<Entity[]> {
    const descending = side === "before";
    const bound = at && this.#beyond(at, side === "before" ? "lt" : "gt");
    const filter = this.#and(this.#o.filter, bound);
    trace.requests++;
    const page = await this.#ctx.source.query(
      { set: this.#o.set, ...(filter ? { filter } : {}), orderBy: this.#sort(descending), ...(this.#o.select ? { select: this.#o.select } : {}) },
      { top, ...(trace.signal ? { signal: trace.signal } : {}) },
    );
    const rows = page.records.map((r) => r.entity);
    trace.rows += rows.length;
    return descending ? rows.reverse() : rows;
  }

  // ── tracking ──

  #scheduleTracking(generation: number): void {
    if (!this.#o.live) return;
    clearTimeout(this.#settle);
    // Navigation supersedes a range still loading for an earlier window.
    this.#loading?.abort();
    this.#settle = setTimeout(() => void this.#track(generation).catch((e) => {
      if (generation !== this.#generation || this.#disposed || (e instanceof DOMException && e.name === "AbortError")) return;
      if (e instanceof ODataError && (e.status === 401 || e.status === 403)) {
        try { this.#fail(e); } catch { /* withdrawn */ }
        return;
      }
      this.#error.value = e;
      this.#interrupt(e);
      // Tracking could not start: try again, backing off, until it does or the window moves.
      this.#settle = setTimeout(() => { if (generation === this.#generation) this.#scheduleTracking(generation); }, this.#retryMs);
      this.#retryMs = Math.min(this.#retryMs * 2, 30_000);
    }), this.#o.settleMs);
  }

  /** Tracks the window's key range, replacing the range tracked before once the new one has its baseline. */
  async #track(generation: number): Promise<void> {
    const rows = this.#rows.peek();
    if (!rows.length || generation !== this.#generation || this.#disposed) return;
    const from = this.#key(rows[0]!);
    const to = this.#hasNewer.peek() ? this.#key(rows.at(-1)!) : undefined;
    const started = performance.now();
    this.#loading?.abort();
    const loading = (this.#loading = new AbortController());
    const tracked = await this.#ctx.track({
      set: this.#o.set,
      filter: this.#and(this.#o.filter, this.#and(this.#beyond(from, "ge"), to && this.#beyond(to, "le")))!,
      sort: this.#sort(),
      ...(this.#o.select ? { select: this.#o.select } : {}),
    }, { signal: loading.signal });
    if (generation !== this.#generation || this.#disposed) return void tracked.dispose();
    this.#stop(this.#range);
    const range: Range = { tracked, from, to, watch: undefined };
    this.#range = range;
    range.watch = this.#o.watch?.(tracked, async () => {
      if (range !== this.#range) return undefined;
      const result = this.#recovered(await tracked.refresh().catch((e) => this.#fail(e, true)));
      this.#resumed();
      if (range === this.#range) this.#applyRange(range, result);
      return result;
    });
    this.#applyRange(range, undefined);
    this.#resumed();
    this.#trace({ operation: "track", requests: 1, rows: tracked.records.peek().length, ms: performance.now() - started });
    await this.#trackArrivals(generation);
  }

  /** Away from the newest rows, a range after the window's newest row known to the service counts arrivals. */
  async #trackArrivals(generation: number): Promise<void> {
    if (!this.#hasNewer.peek()) {
      this.#stop(this.#recent);
      this.#recent = undefined;
      this.#arrivals.value = 0;
      return;
    }
    if (this.#recent) return;
    // The newest row now: arrivals are what comes after it.
    const trace = { requests: 0, rows: 0 };
    const newest = (await this.#read(trace, undefined, "before", 1))[0];
    if (!newest || generation !== this.#generation) return;
    await this.#anchorArrivals(this.#key(newest), generation);
  }

  async #anchorArrivals(after: Key, generation: number): Promise<void> {
    const tracked = await this.#ctx.track({
      set: this.#o.set,
      filter: this.#and(this.#o.filter, this.#beyond(after, "gt"))!,
      sort: this.#sort(),
      select: this.#o.order,
    });
    if (generation !== this.#generation || this.#disposed) return void tracked.dispose();
    this.#stop(this.#recent);
    const recent: Recent = { tracked, after, watch: undefined };
    this.#recent = recent;
    recent.watch = this.#o.watch?.(tracked, async () => {
      if (recent !== this.#recent) return undefined;
      const result = this.#recovered(await tracked.refresh().catch((e) => this.#fail(e, true)));
      this.#resumed();
      if (recent === this.#recent) this.#countArrivals(recent);
      return result;
    });
    this.#countArrivals(recent);
  }

  #countArrivals(recent: Recent): void {
    const seen = recent.tracked.records.peek();
    this.#arrivals.value = seen.length;
    // Bounded: once the arrivals range nears its limit, start it again after the newest it holds.
    if (seen.length >= this.#o.arrivalsLimit) void this.#anchorArrivals(this.#key(seen.at(-1)!.entity), this.#generation);
  }

  /** The tracked rows replace the window's rows in their key range; rows outside it, read since, stay. */
  #applyRange(range: Range, _result: TrackedRefresh | undefined): void {
    const tracked = range.tracked.records.peek().map((r) => r.entity);
    const current = this.#rows.peek();
    const before = current.filter((r) => this.#cmpKey(r, range.from) < 0);
    const after = range.to === undefined ? [] : current.filter((r) => this.#cmpKey(r, range.to!) > 0);
    let rows = [...before, ...tracked, ...after];
    if (this.#o.onChange) {
      const id = this.#o.order.at(-1)!;
      const had = new Map(current.filter((r) => this.#cmpKey(r, range.from) >= 0 && (range.to === undefined || this.#cmpKey(r, range.to) <= 0)).map((r) => [r[id] ?? null, JSON.stringify(r)]));
      const upserted = tracked.filter((r) => had.get(r[id] ?? null) !== JSON.stringify(r));
      const now = new Set(tracked.map((r) => r[id] ?? null));
      const removed = [...had.keys()].filter((k) => !now.has(k));
      if (upserted.length || removed.length) this.#o.onChange({ upserted, removed });
    }
    // Arrivals at the newest end push the oldest rows out; the range follows once things settle.
    if (rows.length > this.#o.maxEntries) {
      rows = rows.slice(rows.length - this.#o.maxEntries);
      this.#hasOlder.value = true;
      this.#scheduleTracking(this.#generation);
    }
    this.#rows.value = rows;
  }

  // ── keys and criteria ──

  #sort(descending = false): SortKey[] {
    return this.#o.order.map((field) => (descending ? { field, descending: true } : { field }));
  }

  #key(row: Entity): Key {
    return this.#o.order.map((f) => row[f] ?? null);
  }

  #cmpKey(row: Entity, key: Key): number {
    const probe: Entity = Object.fromEntries(this.#o.order.map((f, i) => [f, key[i] ?? null]));
    return this.#compare(row, probe);
  }

  /** Rows beyond `key` in order, `key` itself too with `ge`/`le`: `(a gt A) or (a eq A and b op B)`. */
  #beyond(key: Key, op: "gt" | "lt" | "ge" | "le"): Criteria {
    const fields = this.#o.order;
    const strict = op === "ge" ? "gt" : op === "le" ? "lt" : op;
    const args: Criteria[] = fields.map((field, i) => {
      const equal: Criteria[] = fields.slice(0, i).map((f, j) => ({ op: "eq", field: f, value: key[j] ?? null }) as Criteria);
      const step = { op: i === fields.length - 1 ? op : strict, field, value: key[i] ?? null } as Criteria;
      return equal.length ? { op: "and", args: [...equal, step] } : step;
    });
    if (args.length === 1) return args[0]!;
    // The leading field alone, inclusive, is a bound an index can seek to; the "or" alone is only a filter.
    const seek = { op: op === "gt" || op === "ge" ? "ge" : "le", field: fields[0]!, value: key[0] ?? null } as Criteria;
    return { op: "and", args: [seek, { op: "or", args }] };
  }

  #and(a: Criteria | undefined, b: Criteria | undefined): Criteria | undefined {
    return a && b ? { op: "and", args: [a, b] } : (a ?? b);
  }

  #trace(trace: WindowedTrace): void {
    this.#traces.push(trace);
    if (this.#traces.length > 1000) this.#traces.splice(0, 500);
  }
}

interface Trace { requests: number; rows: number; readonly signal?: AbortSignal }

interface Recent {
  readonly tracked: TrackedQuery;
  readonly after: Key;
  watch: ChangeWatch | undefined;
}

interface Range {
  watch: ChangeWatch | undefined;
  readonly tracked: TrackedQuery;
  readonly from: Key;
  /** Undefined: open above, the window holds the newest row. */
  readonly to: Key | undefined;
}

interface Window {
  readonly rows: readonly Entity[];
  readonly hasOlder: boolean;
  readonly hasNewer: boolean;
}
