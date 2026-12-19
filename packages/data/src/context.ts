import { batch, computed, effect, signal, untracked, type ReadonlySignal, type Signal } from "@preact/signals-core";
import { creatableWithChildren, invert, own, writable, type NewEntity, type ChangeSet, type FieldChange } from "./changes/changeset.ts";
import { Collection, type CollectionOptions } from "./collection/collection.ts";
import { Summary } from "./collection/summary.ts";
import { Groups } from "./collection/groups.ts";
import { Grouping, type GroupingOptions } from "./collection/grouping.ts";
import { sameQuery, type Aggregate } from "./criteria/compile.ts";
import type { ComputeColumn, Query } from "./criteria/ast.ts";
import { ODataError, UnconfirmedWriteError, versionUnconfirmed } from "./odata/errors.ts";
import { keyPredicate } from "./odata/tracking.ts";
import { ODataSource, type ActionParameters, type ActionResult, type Deltas, type ODataSourceOptions } from "./odata/source.ts";
import { TrackedQuery, type TrackedQueryDefinition, type TrackOptions } from "./tracked/tracked-query.ts";
import type { Entity, EntityType, Schema, Value } from "./schema/model.ts";
import type { AsterEntitySets } from "./entity-sets.ts";
import type { EntitySetName, Loaded, TypedQuery } from "./typed.ts";
import { keyFromText, keyOf, keyText, keyValues, type KeyText } from "./store/keys.ts";
import { RecordStore, type StoredRecord } from "./store/store.ts";
import type { Transport } from "./transport.ts";
import type { WriteOutcome } from "./edit/outcome.ts";
import type { Lifetime } from "./composition/lifetime.ts";
import { releasedCollection, warnUnownedAcquisition } from "./composition/session-diagnostics.ts";
import { addDays, checkZone, dayOf, startOfDay } from "./time/day.ts";

/** Data resources acquired for a single mount attempt. */
export type SessionData = Pick<DataContext, "collection" | "groups">;

/** What the host knows about the network, fed from `online` and `offline` events without the data core touching the DOM. */
export interface ReachabilitySource {
  /** Calls `listener` on each change and returns the unsubscribe. */
  subscribe(listener: (state: "online" | "offline") => void): () => void;
}

/** Whether the service last answered: `"unknown"` until a request settles or after the network returns. */
export type Reachability = "reachable" | "unreachable" | "unknown";

export interface DataContextOptions {
  now?: () => number;
  /**
   * Where a relative date's days are counted: `"UTC"` (the default) or an IANA
   * time zone such as `"America/Los_Angeles"`. It is the application's
   * business day, fixed for the context; display settings never change it.
   */
  dayZone?: string;
  /** Network events from the host; `"offline"` makes `reachability` unreachable, `"online"` unknown. */
  reachabilitySource?: ReachabilitySource;
}

/** A write's outcome that no view was left to show; see `DataContext.writeOutcomes`. */
export interface UnobservedWrite {
  readonly set: string;
  /** The record, when the write was to an existing one. */
  readonly key?: KeyText;
  readonly outcome: WriteOutcome;
  /** Removes it from `writeOutcomes`. */
  readonly dismiss: () => void;
}

export interface Saved {
  readonly key: KeyText;
  readonly record: StoredRecord;
  /** What the save did, for undo and change logs. */
  readonly change: ChangeSet;
  /**
   * Set when the write was accepted but the record couldn't be read back and
   * its new version is unknown: `record` is built from the values sent, and
   * the next write to it first reads the record again.
   */
  readonly unconfirmed?: true;
}

/**
 * One client's view of a service: the store, every live collection, and the
 * writes that keep them in step. All writes go through here so sync sees them.
 */
export class DataContext {
  readonly source: ODataSource;
  readonly store: RecordStore;
  readonly #collections = new Set<Collection>();
  /** Stops a collection following its query signal. */
  readonly #following = new Map<Collection, () => void>();
  /** Keys asked for through `lookup` and not yet answered, by set. */
  readonly #wanted = new Map<string, Map<KeyText, readonly string[] | undefined>>();
  readonly #requested = new Set<string>();
  readonly #tracked = new Set<TrackedQuery>();
  readonly #reachability = signal<Reachability>("unknown");
  readonly #unsubscribe: (() => void)[] = [];
  readonly #actionLifetime = new AbortController();
  /** Records whose last write was accepted but whose version is unknown (`set key`). */
  readonly #unconfirmed = new Set<string>();
  #disposed = false;

  /**
   * Whether the service is reachable: a `NetworkError` from any request sets
   * `"unreachable"`, any HTTP response (4xx and 5xx included) `"reachable"`.
   */
  get reachability(): ReadonlySignal<Reachability> {
    return this.#reachability;
  }

  readonly #writeOutcomes = signal<readonly UnobservedWrite[]>([]);
  /**
   * Outcomes of writes whose view went away while they were in flight: an
   * edit disposed mid-save reports here, so a shell can still say what
   * happened. Each stays until dismissed.
   */
  get writeOutcomes(): ReadonlySignal<readonly UnobservedWrite[]> {
    return this.#writeOutcomes;
  }

  /** Adds an outcome nobody is left to show to `writeOutcomes`. Writes aren't aborted on close: aborting doesn't undo a write. */
  reportWriteOutcome(set: string, key: KeyText | undefined, outcome: WriteOutcome): void {
    const entry: UnobservedWrite = {
      set,
      ...(key === undefined ? {} : { key }),
      outcome,
      dismiss: () => { this.#writeOutcomes.value = this.#writeOutcomes.peek().filter((e) => e !== entry); },
    };
    this.#writeOutcomes.value = [...this.#writeOutcomes.peek(), entry];
  }

  /** The clock relative dates in queries are resolved against, once per query, refresh or reload. */
  readonly now: () => number;
  /** Where relative dates count days; see `DataContextOptions.dayZone`. */
  readonly dayZone: string;
  #day: Signal<string> | undefined;
  #dayTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * Today in `dayZone` as `YYYY-MM-DD`. It changes at each day start there,
   * within a minute of it, and late if the page was asleep, then catches up.
   * Open views keep the day they resolved until they refresh; read this to
   * refresh at midnight.
   */
  get dayChanged(): ReadonlySignal<string> {
    if (!this.#day) {
      this.#day = signal(dayOf(this.now(), this.dayZone));
      this.#watchDay();
    }
    return this.#day;
  }

  #watchDay(): void {
    if (this.#disposed) return;
    const now = this.now();
    const today = dayOf(now, this.dayZone);
    if (this.#day!.peek() !== today) this.#day!.value = today;
    // A timer can fire late after sleep or throttling, and the clock can be replaced, so check at least each minute.
    const next = startOfDay(addDays(today, 1), this.dayZone);
    this.#dayTimer = setTimeout(() => this.#watchDay(), Math.max(0, Math.min(next - now, 60_000)));
    (this.#dayTimer as { unref?: () => void }).unref?.();
  }

  constructor(source: ODataSource, options: DataContextOptions = {}) {
    this.source = source;
    this.now = options.now ?? Date.now;
    this.dayZone = checkZone(options.dayZone ?? "UTC");
    this.#unsubscribe.push(source.observe((outcome) => {
      this.#reachability.value = outcome === "answered" ? "reachable" : "unreachable";
    }));
    if (options.reachabilitySource) {
      this.#unsubscribe.push(options.reachabilitySource.subscribe((state) => {
        this.#reachability.value = state === "offline" ? "unreachable" : "unknown";
      }));
    }
    this.store = new RecordStore(source.schema);
    this.store.subscribe((change) => {
      for (const c of this.#collections) c.apply(change);
    });
  }

  /** `serviceRoot` or `continuation` say where the service's own links may lead; see `ODataSourceOptions`. */
  static async connect(transport: Transport, options: DataContextOptions & ODataSourceOptions = {}): Promise<DataContext> {
    const { now, dayZone, reachabilitySource, ...links } = options;
    if (dayZone) checkZone(dayZone);
    const ctx = new DataContext(await ODataSource.connect(transport, links), {
      ...(now ? { now } : {}),
      ...(dayZone ? { dayZone } : {}),
      ...(reachabilitySource ? { reachabilitySource } : {}),
    });
    ctx.#reachability.value = "reachable";
    return ctx;
  }

  /**
   * A query kept current by the service's delta protocol, in rows of its own
   * (never the `RecordStore`). Resolves after the first complete read; an
   * aborted `signal`, or `dispose()`, rejects and publishes nothing.
   */
  async track(definition: TrackedQueryDefinition, options: TrackOptions = {}): Promise<TrackedQuery> {
    if (this.#disposed) throw new Error("data context is disposed");
    if (options.signal?.aborted) throw options.signal.reason;
    const tracked = new TrackedQuery(this.source, definition, options, (t) => this.#tracked.delete(t));
    this.#tracked.add(tracked);
    await tracked.load();
    return tracked;
  }

  /** Tracked queries this context currently owns. */
  get liveTracked(): number { return this.#tracked.size; }

  /**
   * Ends this context's service: tracked queries stop and clear their rows and
   * checkpoints, and in-flight tracked requests and actions are aborted. Hosts call it on
   * logout or account switch; collections are released with `release`.
   */
  dispose(): void {
    this.#disposed = true;
    clearTimeout(this.#dayTimer);
    this.#actionLifetime.abort();
    for (const stop of this.#unsubscribe.splice(0)) stop();
    for (const t of [...this.#tracked]) t.dispose();
  }

  get schema(): Schema {
    return this.source.schema;
  }

  /**
   * A live collection. Given a signal, the collection follows it: each new
   * query replaces the rows and loads again.
   *
   * For a set registered in `AsterEntitySets` (see `aster-model types`) the
   * field names in `filter`, `orderBy` and `select` are checked and the rows
   * are typed. Other sets, and queries with `compute` columns, keep the
   * untyped signature.
   */
  /** A registered set never reaches this signature, so a misspelt field is an error and not a fall-through. */
  collection<S extends string>(query: Query & { readonly set: S extends EntitySetName ? never : S }, options?: CollectionOptions): Collection;
  /** A query that computes columns: its aliases are not in the model, so any set takes it untyped. */
  collection(query: Query & { readonly compute: readonly ComputeColumn[] }, options?: CollectionOptions): Collection;
  collection(query: ReadonlySignal<Query>, options?: CollectionOptions): Collection;
  /** The typed signature, last so that a misspelt field is reported against it. */
  collection<S extends EntitySetName>(query: TypedQuery<S> | ReadonlySignal<TypedQuery<S>>, options?: CollectionOptions): Collection<Loaded<AsterEntitySets[S]>>;
  collection(query: Query | ReadonlySignal<Query>, options?: CollectionOptions): Collection {
    const collection = this.#collection(query, options);
    warnUnownedAcquisition(this, "collection", collection);
    return collection;
  }

  #collection(query: Query | ReadonlySignal<Query>, options?: CollectionOptions, active?: ReadonlySignal<boolean>): Collection {
    const following = "set" in query ? undefined : query;
    const c = new Collection(this.store, this.source, following ? following.peek() : (query as Query), { now: this.now, dayZone: this.dayZone, ...options }, active);
    this.#collections.add(c);
    if (following) {
      this.#following.set(
        c,
        effect(() => {
          const q = following.value;
          untracked(() => !sameQuery(q, c.query) && c.setQuery(q));
        }),
      );
    }
    return c;
  }

  /** Live group counts and aggregates of a query by one field; `dispose()` them when done. */
  groups(query: Query | ReadonlySignal<Query>, field: string, aggregates: readonly Aggregate[] = []): Groups {
    const groups = new Groups(this.store, this.source, query, field, aggregates, this.now, undefined, this.dayZone);
    warnUnownedAcquisition(this, "groups");
    return groups;
  }

  /** Acquires collections and groups owned by a lifetime and leaves the context borrowed. */
  ownedBy(lifetime: Lifetime, active?: ReadonlySignal<boolean>): SessionData {
    return {
      collection: (query: Query | ReadonlySignal<Query>, options?: CollectionOptions) => {
        lifetime.signal.throwIfAborted();
        const collection = this.#collection(query, options, active);
        lifetime.defer(() => this.release(collection));
        return collection;
      },
      groups: (query, field, aggregates) => {
        lifetime.signal.throwIfAborted();
        return lifetime.own(new Groups(this.store, this.source, query, field, aggregates, this.now, active, this.dayZone));
      },
    } as SessionData;
  }

  /** A lazy hierarchy of grouped queries and paged leaf records. Dispose when done. */
  grouping(query: Query | ReadonlySignal<Query>, fields: readonly string[], aggregates: readonly Aggregate[] = [], options: GroupingOptions = {}): Grouping {
    return new Grouping(this, query, fields, aggregates, options);
  }

  /** Exact query totals; dispose when the consuming view closes. */
  summary(query: Query | ReadonlySignal<Query>, aggregates: readonly Aggregate[] = []): Summary {
    return new Summary(this.store, this.source, query, aggregates, this.now, this.dayZone);
  }

  /** Number of collections this context currently owns for synchronization. */
  get liveCollections(): number { return this.#collections.size; }

  /** Stops syncing a collection, following its query and pending reads. */
  release(collection: Collection): void {
    collection.dispose();
    this.#collections.delete(collection);
    this.#following.get(collection)?.();
    this.#following.delete(collection);
    releasedCollection(collection);
  }

  /**
   * One record by key, for showing a foreign key's display value. A record
   * that isn't in the store is fetched; lookups made in the same task share
   * one request per set.
   */
  lookup(set: string, key: KeyText, fields?: readonly string[]): ReadonlySignal<Entity | undefined> {
    const type = this.schema.set(set).type;
    if (fields) for (const name of fields) if (!type.field(name)) throw new TypeError(`Unknown lookup field ${set}.${name}`);
    const selected = fields ? [...new Set([...type.key, ...fields])].sort() : undefined;
    const record = this.store.get(set, key);
    const required = selected ?? (record?.known ? type.fields.filter(field => !["None", "Write", "Org.OData.Core.V1.Permission/None", "Org.OData.Core.V1.Permission/Write"].includes(String(field.annotations["Core.Permissions"] ?? ""))).map(field => field.name) : []);
    const missing = !record || required.some(name => !record.hidden?.has(name) && (record.known ? !record.known.has(name) : record.entity[name] === undefined));
    const id = `${set} ${key} ${selected?.join(",") ?? "*"}`;
    if (missing && !this.#requested.has(id)) {
      this.#requested.add(id);
      let wanted = this.#wanted.get(set);
      if (!wanted) {
        wanted = new Map();
        this.#wanted.set(set, wanted);
        queueMicrotask(() => void this.#fetchWanted(set));
      }
      const previous = wanted.get(key);
      wanted.set(key, wanted.has(key) && (!previous || !selected) ? undefined : [...new Set([...(previous ?? []), ...(selected ?? [])])]);
      if (!selected) wanted.set(key, undefined);
    }
    const stored = this.store.record(set, key);
    return computed(() => stored.value?.entity);
  }

  /**
   * Creates a record. Owned navigations in `values` are children created with it
   * in one deep insert; any other name that isn't a field is a TypeError, raised
   * before anything is sent.
   */
  async create(set: string, values: NewEntity, by?: object): Promise<Saved> {
    const type = this.schema.set(set).type;
    const sent = creatableWithChildren(type, values, navigation => this.schema.set(navigation.target).type);
    let record: StoredRecord;
    let unconfirmed = false;
    try {
      record = await this.source.create(set, sent);
    } catch (e) {
      // Committed: the key is the one the service named, so a second save can't create it again.
      const named = e instanceof UnconfirmedWriteError && e.location !== undefined ? keyFromLink(type, set, e.location) : undefined;
      // Committed where the client can't tell: the write stays reported as applied, so nothing sends it again.
      if (!(e instanceof UnconfirmedWriteError) || !named) throw e;
      record = { entity: { ...own(sent), ...named }, ...(e.etag === undefined ? {} : { etag: e.etag }) };
      unconfirmed = e.etag === undefined;
    }
    const key = this.store.put(set, record, save(by));
    if (unconfirmed) this.#unconfirmed.add(`${set} ${key}`);
    return { key, record, change: { kind: "create", set, values: sent }, ...(unconfirmed ? { unconfirmed: true } : {}) };
  }

  /** Calls a bound action through this context's transport. Pass a key for an entity-bound action. */
  async action(
    set: string,
    name: string,
    parameters: ActionParameters = {},
    options: { key?: KeyText; ifMatch?: string; signal?: AbortSignal } = {},
  ): Promise<ActionResult | undefined> {
    const lifetime = this.#actionLifetime.signal;
    const held = options.key === undefined || !this.#unconfirmed.has(`${set} ${options.key}`) ? undefined : this.store.get(set, options.key);
    // Once confirmed, the fresh tag is the precondition unless the caller named one.
    const confirmed = held ? (await this.#confirm(set, options.key!, held)).etag : undefined;
    const ifMatch = options.ifMatch ?? confirmed;
    const editLink = options.key === undefined ? undefined : this.store.get(set, options.key)?.editLink;
    return this.source.action(set, name, parameters, {
      ...(options.key === undefined ? {} : { key: keyFromText(options.key) }),
      ...(editLink === undefined ? {} : { editLink }),
      ...(ifMatch === undefined ? {} : { ifMatch }),
      signal: options.signal === undefined ? lifetime : AbortSignal.any([lifetime, options.signal]),
    });
  }

  /**
   * Sends only `changes`, with `ifMatch` or else the stored record's ETag.
   * `deltas` changes children or references in the same request (deep update).
   */
  async update(set: string, key: KeyText, changes: Entity, by?: object, ifMatch?: string, deltas?: Deltas): Promise<Saved> {
    let before = this.#require(set, key);
    const id = `${set} ${key}`;
    if (this.#unconfirmed.has(id)) before = await this.#confirm(set, key, before, Object.keys(changes));
    let record: StoredRecord;
    let unconfirmed = false;
    try {
      record = await this.#guard(set, key, () =>
        this.source.update(set, keyFromText(key), changes, ifMatch ?? before.etag, deltas, before.editLink),
      );
    } catch (e) {
      if (!(e instanceof UnconfirmedWriteError)) throw e;
      // Committed: the record now holds what was sent, at the version the answer named, if it did.
      const { etag: _stale, ...rest } = before;
      record = { ...rest, entity: { ...before.entity, ...changes }, ...(e.etag === undefined ? {} : { etag: e.etag }) };
      unconfirmed = e.etag === undefined;
    }
    // An answer without an edit link doesn't move the record; its edit URL is unchanged.
    if (record.editLink === undefined && before.editLink !== undefined) record = { ...record, editLink: before.editLink };
    batch(() => {
      this.store.put(set, record, save(by));
      // The service has committed, so a child deleted by the deep update is gone for every view, as after `remove`. An unlink is not a deletion.
      if (deltas) this.#evictRemoved(set, deltas, by);
    });
    if (unconfirmed) this.#unconfirmed.add(id);
    const fieldChanges: Record<string, FieldChange> = {};
    for (const [name, to] of Object.entries(changes)) fieldChanges[name] = { from: before.entity[name] ?? null, to };
    return { key, record, change: { kind: "update", set, key: keyFromText(key), changes: fieldChanges }, ...(unconfirmed ? { unconfirmed: true } : {}) };
  }

  /** Removes from the store each record a committed deep update deleted, at any depth. */
  #evictRemoved(set: string, deltas: Deltas, by: object | undefined): void {
    const type = this.schema.set(set).type;
    for (const [nav, entries] of Object.entries(deltas)) {
      const target = type.navigation(nav)?.target;
      if (!target) continue;
      for (const entry of entries) {
        if ("removed" in entry) this.store.remove(target, keyText(entry.removed), save(by));
        else if ("values" in entry && entry.nested) this.#evictRemoved(target, entry.nested, by);
      }
    }
  }

  /**
   * Reads a record whose version is unknown before anything more is written
   * to it, it is deleted, or it is sent an action. A read that fails sends
   * nothing. A field in `fields` that the service holds differently from what
   * was last known is a 412, so the usual conflict handling decides; a fresh
   * ETag alone never authorises the overwrite or the delete. Without `fields`
   * (a delete or an action takes the whole record) every user-editable field
   * counts: not computed, not a key, not hidden from the caller.
   */
  async #confirm(set: string, key: KeyText, before: StoredRecord, fields?: readonly string[]): Promise<StoredRecord> {
    let fresh: StoredRecord | undefined;
    try {
      fresh = await this.reload(set, key);
    } catch (cause) {
      throw versionUnconfirmed(cause);
    }
    this.#unconfirmed.delete(`${set} ${key}`);
    if (!fresh) throw new ODataError(404, "NotFound", "This record no longer exists.", [], undefined, undefined, { notApplied: true });
    const type = this.schema.set(set).type;
    const compared = fields ?? type.fields.filter(f => !f.computed && !type.key.includes(f.name) && !before.hidden?.has(f.name) && !fresh.hidden?.has(f.name)).map(f => f.name);
    if (compared.some(name => (fresh.entity[name] ?? null) !== (before.entity[name] ?? null))) {
      throw new ODataError(412, "PreconditionFailed", "This record changed since it was saved.", [], undefined, fresh.etag, { notApplied: true });
    }
    return fresh;
  }

  async remove(set: string, key: KeyText, by?: object, ifMatch?: string): Promise<ChangeSet> {
    let before = this.#require(set, key);
    if (this.#unconfirmed.has(`${set} ${key}`)) before = await this.#confirm(set, key, before);
    await this.#guard(set, key, () => this.source.delete(set, keyFromText(key), ifMatch ?? before.etag, before.editLink));
    this.#unconfirmed.delete(`${set} ${key}`);
    this.store.remove(set, key, save(by));
    // A hidden field's `null` isn't what was stored, so an undo mustn't write it back.
    const values = before.hidden ? Object.fromEntries(Object.entries(before.entity).filter(([f]) => !before.hidden!.has(f))) : before.entity;
    return { kind: "delete", set, key: keyFromText(key), values };
  }

  /** Reads one record again; a record that's gone is removed. */
  async reload(set: string, key: KeyText, origin: "fetch" | "external" = "fetch"): Promise<StoredRecord | undefined> {
    try {
      const record = await this.source.get(set, keyFromText(key), this.store.get(set, key)?.editLink);
      this.store.put(set, record, { kind: origin });
      return record;
    } catch (e) {
      if (e instanceof ODataError && e.status === 404) {
        this.store.remove(set, key, { kind: origin });
        return undefined;
      }
      throw e;
    }
  }

  /**
   * Runs a change set, such as the inverse of an earlier save. `ifMatch`
   * pins an update or delete to that version instead of the stored one.
   */
  async run(change: ChangeSet, by?: object, ifMatch?: string): Promise<Saved | ChangeSet> {
    switch (change.kind) {
      case "create":
        return this.create(change.set, change.values, by);
      case "update": {
        const to: Record<string, Value> = {};
        for (const [name, c] of Object.entries(change.changes)) to[name] = c.to;
        const type = this.schema.set(change.set).type;
        const key = keyText(change.key);
        return this.update(change.set, key, writable(type, to), by, ifMatch);
      }
      case "delete":
        return this.remove(change.set, keyText(change.key), by, ifMatch);
    }
  }

  /**
   * Undoes a save. Given the `Saved`, the inverse is pinned to the version
   * that save produced, so a change someone made since is a 412, not
   * overwritten.
   */
  undo(saved: Saved | ChangeSet, by?: object): Promise<Saved | ChangeSet> {
    const change = "change" in saved ? saved.change : saved;
    const type = this.schema.set(change.set).type;
    const created = "record" in saved ? keyValues(type, saved.record.entity) : undefined;
    return this.run(invert(change, type, created), by, "record" in saved ? saved.record.etag : undefined);
  }

  async #fetchWanted(set: string): Promise<void> {
    const wanted = this.#wanted.get(set) ?? new Map<KeyText, readonly string[] | undefined>();
    const keys = [...wanted.keys()];
    const requested = [...this.#requested];
    const answered = (key: KeyText) => {
      for (const id of requested) if (id.startsWith(`${set} ${key} `)) this.#requested.delete(id);
    };
    this.#wanted.delete(set);
    const type = this.schema.set(set).type;
    const [keyField] = type.key;
    const fields = [...wanted.values()].some(value => value === undefined) ? undefined : [...new Set([...wanted.values()].flatMap(value => value ?? []))];
    try {
      if (type.key.length === 1 && keyField !== undefined || fields) {
        const filter = type.key.length === 1 && keyField !== undefined
          ? { op: "in" as const, field: keyField, values: keys.map(k => keyFromText(k)[0]!) }
          : { op: "or" as const, args: keys.map(k => ({ op: "and" as const, args: type.key.map((field, i) => ({ op: "eq" as const, field, value: keyFromText(k)[i]! })) })) };
        const page = await this.source.query({ set, filter, ...(fields ? { select: fields } : {}) }, { top: keys.length });
        this.store.putAll(set, page.records, { kind: "fetch" }, fields);
        for (const record of page.records) answered(keyOf(type, record.entity));
      } else {
        await Promise.all(keys.map(async key => { if (await this.reload(set, key)) answered(key); }));
      }
    } catch {
      // The records stay missing; a later lookup asks again.
      for (const id of this.#requested) if (keys.some(key => id.startsWith(`${set} ${key} `))) this.#requested.delete(id);
    }
  }

  #require(set: string, key: KeyText): StoredRecord {
    const record = this.store.get(set, key);
    if (!record) throw new Error(`${set} ${key} isn't loaded`);
    return record;
  }

  /** On 412 the stored record is refreshed, so the caller can show what changed. */
  async #guard<T>(set: string, key: KeyText, write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (e) {
      if (e instanceof ODataError && (e.status === 412 || e.status === 404)) await this.reload(set, key, "external");
      throw e;
    }
  }
}

/** The key a `Location` or `OData-EntityId` names, as typed key values. */
function keyFromLink(type: EntityType, set: string, link: string): Record<string, Value> | undefined {
  const parts = keyPredicate(type, set, link);
  if (!parts) return undefined;
  return Object.fromEntries(type.key.map((name, i) => {
    const text = parts[i]!;
    switch (type.field(name)?.type) {
      case "Edm.Byte": case "Edm.SByte": case "Edm.Int16": case "Edm.Int32": case "Edm.Single": case "Edm.Double": return [name, Number(text)];
      case "Edm.Boolean": return [name, text === "true"];
      default: return [name, text];
    }
  }));
}

function save(by: object | undefined) {
  return by ? ({ kind: "save", by } as const) : ({ kind: "save" } as const);
}
