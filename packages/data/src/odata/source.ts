import type { ComputeColumn, Query } from "../criteria/ast.ts";
import { formatKeyLiteral, toApply, toQueryString, type Aggregate } from "../criteria/compile.ts";
import type { Criteria, SortKey } from "../criteria/ast.ts";
import { parseCsdl, SchemaError } from "../schema/csdl.ts";
import type { Entity, Schema, Value } from "../schema/model.ts";
import type { NewEntity } from "../changes/changeset.ts";
import type { KeyValues } from "../store/keys.ts";
import type { StoredRecord } from "../store/store.ts";
import { NetworkError, type Method, type ODataRequest, type ODataResponse, type Transport } from "../transport.ts";
import { accepted, errorFromResponse, invalidResponse, ODataError, UnconfirmedWriteError } from "./errors.ts";
import { serviceLinks, type ContinuationResolver } from "./links.ts";
import { control, toRecord } from "./records.ts";
import {
  DEFAULT_LIMITS,
  DeltaExpiredError,
  parsePage,
  parseRetryAfter,
  RetryLaterError,
  TrackingProtocolError,
  utf8Length,
  type TrackedBaseline,
  type TrackedChange,
  type TrackedDelta,
  type TrackedRowData,
  type TrackingLimits,
  type TrackingRefusal,
} from "./tracking.ts";

export interface Page {
  readonly records: readonly StoredRecord[];
  /** Present when the request asked for `$count` and the server gave one. */
  readonly count?: number;
  /** `count` is the server's estimate (`@AsterData.CountEstimated`), not exact. */
  readonly estimated?: boolean;
}

/** An action argument in its JSON wire representation. Use strings for exact Int64 and Decimal values. */
export type ActionValue = Value | readonly ActionValue[] | { readonly [name: string]: ActionValue | undefined };
export type ActionParameters = Readonly<Record<string, ActionValue | undefined>>;
export type ActionResult = Readonly<Record<string, unknown>>;

/** Instance annotation aster-odata writes (`Aster.Data.V1`, alias `AsterData`). */
const COUNT_ESTIMATED = ["@AsterData.CountEstimated", "@Aster.Data.V1.CountEstimated"];

const ACCEPT = "application/json;odata.metadata=minimal;IEEE754Compatible=true";

/**
 * Where continuation links (`@odata.nextLink`, `@odata.deltaLink`) may lead.
 * `serviceRoot` admits absolute and root-relative links under it;
 * `continuation` replaces the rule outright. With neither (and a transport
 * that declares no root) only service-relative links pass.
 */
export interface ODataSourceOptions {
  readonly serviceRoot?: string;
  readonly continuation?: ContinuationResolver;
}

/** A transport built for one service root, which its links may name. */
export type ServiceTransport = Transport & { readonly serviceRoot?: string };

/** OData 4.01 over a transport. A failure is an `ODataError`, or whatever the transport itself raises (a `NetworkError` from `fetchTransport`). */
export class ODataSource {
  readonly schema: Schema;
  readonly #transport: Transport;
  readonly #resolve: ContinuationResolver;
  readonly #observers = new Set<(outcome: "answered" | "unreachable") => void>();

  constructor(schema: Schema, transport: Transport, options: ODataSourceOptions = {}) {
    this.schema = schema;
    this.#transport = transport;
    this.#resolve = options.continuation ?? serviceLinks(options.serviceRoot ?? (transport as ServiceTransport).serviceRoot);
  }

  static async connect(transport: Transport, options: ODataSourceOptions = {}): Promise<ODataSource> {
    const res = await transport({ method: "GET", url: "$metadata", headers: { accept: "application/json", "odata-maxversion": "4.01" } });
    if (res.status !== 200) throw errorFromResponse(res.status, res.body, undefined, res.headers["x-aster-operation-id"]);
    let csdl: unknown;
    try {
      csdl = JSON.parse(res.body);
    } catch {
      const xml = res.body.trimStart().startsWith("<");
      throw new SchemaError(xml ? "$metadata is not CSDL JSON; XML CSDL is not supported" : "$metadata is not JSON", "$metadata");
    }
    return new ODataSource(parseCsdl(csdl), transport, options);
  }

  /**
   * Hears every request's outcome: `"answered"` for any HTTP response (4xx and
   * 5xx included), `"unreachable"` for a `NetworkError`. Aborts and other
   * failures are not reported. Returns the unsubscribe.
   */
  observe(listener: (outcome: "answered" | "unreachable") => void): () => void {
    this.#observers.add(listener);
    return () => void this.#observers.delete(listener);
  }

  /** A continuation link as the service-relative URL the transport takes; throws `LinkBoundaryError` outside the boundary. */
  resolveLink(link: string): string {
    return this.#resolve(link);
  }

  /**
   * A tracked baseline: the query read in full with `Prefer:
   * odata.track-changes`, every `@odata.nextLink` followed. Resolves with
   * the final page's delta link, or, when the service declines, the rows of
   * the ordinary read and its reason.
   */
  async trackedRead(query: Query, options: { signal?: AbortSignal; limits?: TrackingLimits } = {}): Promise<TrackedBaseline> {
    if (query.relationship || query.compute?.length) throw new Error("a tracked query is one set read without a relationship or $compute");
    const qs = toQueryString(query, this.schema);
    const first = await this.#sequence(qs ? `${query.set}?${qs}` : query.set, query.set, options);
    return first.delta === undefined
      ? { tracked: false, rows: first.rows, refusal: first.refusal ?? { message: "the service returned no delta link" } }
      : { tracked: true, rows: first.rows, deltaLink: first.delta };
  }

  /**
   * Everything that changed since `deltaLink`, from all of its pages. The
   * successor link comes only from the final page, which may be empty. A
   * 410 is a `DeltaExpiredError`; 429 and 503 are `RetryLaterError`s.
   */
  async changes(deltaLink: string, options: { set: string; signal?: AbortSignal; limits?: TrackingLimits }): Promise<TrackedDelta> {
    const sequence = await this.#sequence(deltaLink, options.set, options);
    if (sequence.delta === undefined) throw new TrackingProtocolError("successor", "the final page carried no delta link");
    return { changes: sequence.changes, deltaLink: sequence.delta };
  }

  async #sequence(
    first: string,
    set: string,
    options: { signal?: AbortSignal; limits?: TrackingLimits },
  ): Promise<{ rows: TrackedRowData[]; changes: TrackedChange[]; delta: string | undefined; refusal: TrackingRefusal | undefined }> {
    const type = this.schema.set(set).type;
    const maxPages = options.limits?.maxPages ?? DEFAULT_LIMITS.maxPages;
    const maxBytes = options.limits?.maxBytes ?? DEFAULT_LIMITS.maxBytes;
    let url = this.#resolve(first);
    const seen = new Set([url]);
    const changes: TrackedChange[] = [];
    let refusal: TrackingRefusal | undefined;
    let bytes = 0;
    for (let pages = 1; ; pages++) {
      const res = await this.#raw("GET", url, undefined, { prefer: "odata.track-changes" }, options.signal);
      if (res.status >= 400) throw trackedError(res, this.#resolve);
      bytes += utf8Length(res.body);
      if (bytes > maxBytes) throw new TrackingProtocolError("bytes", `tracked read exceeded ${maxBytes} bytes`);
      let json: unknown;
      try {
        json = JSON.parse(res.body);
      } catch {
        throw new TrackingProtocolError("shape", "response is not JSON");
      }
      if (typeof json !== "object" || json === null || Array.isArray(json)) throw new TrackingProtocolError("shape", "response is not an object");
      const page = parsePage(json as Record<string, unknown>, type, set);
      if (pages === 1) refusal = page.refusal;
      changes.push(...page.changes);
      if (page.next !== undefined) {
        if (page.delta !== undefined) throw new TrackingProtocolError("successor", "a page carried both a next link and a delta link");
        if (pages >= maxPages) throw new TrackingProtocolError("pages", `tracked read exceeded ${maxPages} pages`);
        url = this.#resolve(page.next);
        if (seen.has(url)) throw new TrackingProtocolError("cycle", "a continuation link repeats an earlier page");
        seen.add(url);
        continue;
      }
      const rows = new Map<string, TrackedRowData>();
      for (const c of changes) if (c.kind === "upsert") rows.set(c.row.key, c.row);
      return { rows: [...rows.values()], changes, delta: page.delta === undefined ? undefined : this.#resolve(page.delta), refusal };
    }
  }

  /**
   * One range of a query's results. With `count`, the total too; `exact`
   * asks for an exact one (`Prefer: aster.count=exact`) where the server
   * would otherwise estimate it or leave it out.
   */
  async query(query: Query, range: { skip?: number; top?: number; count?: boolean; exact?: boolean; signal?: AbortSignal } = {}): Promise<Page> {
    const relationship = query.relationship;
    const nav = relationship ? this.schema.set(relationship.set).type.navigation(relationship.navigation) : undefined;
    if (relationship && (!nav || nav.target !== query.set)) throw new Error(`invalid relationship ${relationship.set}/${relationship.navigation} for ${query.set}`);
    const single = nav && !nav.collection;
    if (single && (query.filter || query.orderBy?.length)) throw new Error("filtering or sorting a to-one relationship window is unsupported; use a parent via criterion for membership");
    const compiled = toQueryString(query, this.schema);
    const options = single ? compiled.split("&").filter((option) => (option.startsWith("$select=") || option.startsWith("$compute=") || option.startsWith("$expand="))) : [compiled];
    if (!single) {
      if (range.skip) options.push(`$skip=${range.skip}`);
      if (range.top !== undefined) options.push(`$top=${range.top}`);
      if (range.count) options.push("$count=true");
    }
    const qs = options.filter(Boolean).join("&");
    const headers = !single && range.count && range.exact ? { prefer: "aster.count=exact" } : undefined;
    const path = relationship ? `${this.#entityUrl(relationship.set, relationship.key)}/${encodeURIComponent(relationship.navigation)}` : query.set;
    const answer = await this.#send("GET", qs ? `${path}?${qs}` : path, undefined, headers, range.signal);
    // A to-one navigation with no target is a 204; a `null` body is the same answer, tolerated.
    let body = single && answer.body.trim() === "null" ? {} : this.#parse(answer);
    if (single) {
      const record = toRecord(body, query.select);
      const present = this.schema.set(query.set).type.key.every((field) => record.entity[field] !== undefined && record.entity[field] !== null);
      return { records: present && !range.skip && range.top !== 0 ? [record] : [], count: present ? 1 : 0 };
    }
    const count = control(body, "count");
    const estimated = COUNT_ESTIMATED.some((a) => body[a] === true);
    const records: StoredRecord[] = [];
    for (;;) {
      const value = Array.isArray(body.value) ? (body.value as Record<string, unknown>[]) : [];
      records.push(...value.map(value => toRecord(value, query.select)));
      const next = control(body, "nextLink");
      if (typeof next !== "string" || (range.top !== undefined && records.length >= range.top)) break;
      body = await this.#json("GET", this.#resolve(next), undefined, undefined, range.signal);
    }
    return {
      records: range.top === undefined ? records : records.slice(0, range.top),
      ...(count === undefined ? {} : { count: Number(count), ...(estimated ? { estimated } : {}) }),
    };
  }

  /**
   * Counts and aggregates over a set, grouped by `groupBy` (one row per
   * distinct combination) or over all of it. Rows hold the group values,
   * `count`, and each aggregate's alias.
   */
  async aggregate(
    set: string,
    request: {
      readonly filter?: Criteria;
      readonly compute?: readonly ComputeColumn[];
      readonly groupBy?: readonly string[];
      readonly aggregates?: readonly Aggregate[];
      readonly orderBy?: readonly SortKey[];
      readonly signal?: AbortSignal;
    },
  ): Promise<Record<string, Value>[]> {
    const entitySet = this.schema.set(set);
    const apply = toApply(entitySet.type, request.filter, request.groupBy ?? [], request.aggregates ?? [], entitySet, this.schema, request.compute);
    const order = request.orderBy?.length ? `&$orderby=${encodeURIComponent(request.orderBy.map((k) => `${k.field}${k.descending ? " desc" : ""}`).join(","))}` : "";
    let body = await this.#json("GET", `${set}?$apply=${encodeURIComponent(apply)}${order}`, undefined, undefined, request.signal);
    const values: Record<string, unknown>[] = [];
    for (;;) {
      if (Array.isArray(body.value)) values.push(...body.value as Record<string, unknown>[]);
      const next = control(body, "nextLink");
      if (typeof next !== "string") break;
      body = await this.#json("GET", this.#resolve(next), undefined, undefined, request.signal);
    }
    return values.map((row) => {
      const out: Record<string, Value> = {};
      for (const [k, v] of Object.entries(row)) if (!k.includes("@")) out[k] = v as Value;
      return out;
    });
  }

  /** One record, from its `editLink` when the service gave one (it must lie within the service root), else by key. */
  async get(set: string, key: KeyValues, editLink?: string): Promise<StoredRecord> {
    return toRecord(await this.#json("GET", this.#recordUrl(set, key, editLink)));
  }

  /** Calls a declared POST action and returns its JSON envelope, or undefined for HTTP 204. */
  async action(
    set: string,
    name: string,
    parameters: ActionParameters = {},
    options: { key?: KeyValues; editLink?: string; ifMatch?: string; signal?: AbortSignal } = {},
  ): Promise<ActionResult | undefined> {
    options.signal?.throwIfAborted();
    const type = this.schema.set(set).type;
    const collection = options.key === undefined;
    const matches = this.schema.actions?.filter((action) =>
      (action.bindingType === type.qualifiedName || type.baseTypes?.includes(action.bindingType)) &&
      action.collection === collection &&
      (action.name === name || action.qualifiedName === name || action.aliasQualifiedName === name),
    ) ?? [];
    const qualifiedNames = new Set(matches.map((action) => action.qualifiedName));
    if (qualifiedNames.size !== 1) {
      throw new TypeError(qualifiedNames.size ? `Ambiguous action ${set}/${name}; use its qualified name` : `Unknown action ${set}/${name}`);
    }
    const path = options.key === undefined ? encodeURIComponent(set) : this.#recordUrl(set, options.key, options.editLink);
    const res = await this.#send(
      "POST", `${path}/${encodeURIComponent(matches[0]!.qualifiedName)}`,
      JSON.stringify(parameters), ifMatch(options.ifMatch), options.signal, collection ? undefined : matches[0]!.bindingParameter,
    );
    if (res.status === 204) return undefined;
    if (res.status < 200 || res.status >= 300) throw errorFromResponse(res.status, res.body, res.headers.etag, res.headers["x-aster-operation-id"]);
    return this.#parse(res) as ActionResult;
  }

  async create(set: string, values: NewEntity): Promise<StoredRecord> {
    const res = await this.#send("POST", set, JSON.stringify(values), { prefer: "return=representation" });
    if (res.body.trim() !== "") return toRecord(this.#parse(res));
    // No entity came back (204, or 201 without one): the created record is read from where the service says it is.
    const at = res.headers.location ?? res.headers["odata-entityid"];
    if (at === undefined) throw new Error(`${set}: the create was answered without an entity, a Location or an OData-EntityId`);
    try {
      return toRecord(await this.#json("GET", this.#resolve(at)));
    } catch (cause) {
      throw new UnconfirmedWriteError(cause, res.headers.etag, at);
    }
  }

  /**
   * PATCH with `If-Match`; returns the updated record. `deltas` carries
   * child or reference changes as `<navigation>@delta`, so the record and
   * its relationships change in one request, all or nothing. That payload is
   * OData 4.01, so a service that lists only earlier versions is refused
   * without a request.
   */
  async update(set: string, key: KeyValues, changes: Entity, etag: string | undefined, deltas: Deltas = {}, editLink?: string): Promise<StoredRecord> {
    const type = this.schema.set(set).type;
    const related = Object.keys(deltas).length > 0;
    if (related && predates401(this.schema)) {
      throw new ODataError(501, "DeepUpdateUnsupported", "Nothing was saved. This service can't save changes to related rows in the same request.", [], undefined, undefined, { notApplied: true });
    }
    const body: Record<string, unknown> = { ...changes };
    for (const [nav, entries] of Object.entries(deltas)) {
      const target = type.navigation(nav)?.target;
      if (!target) throw new Error(`${type.name} has no navigation ${nav}`);
      body[`${nav}@delta`] = entries.map((e) => this.#deltaEntry(target, e));
    }
    const url = this.#recordUrl(set, key, editLink);
    const precondition = this.#updatePrecondition(set, etag);
    let res: ODataResponse;
    try {
      res = await this.#send("PATCH", url, JSON.stringify(body), {
        prefer: "return=representation",
        ...(related ? { "odata-version": "4.01" } : {}),
        ...precondition,
      });
    } catch (e) {
      throw e instanceof ODataError && e.status === 428 ? versionRequired(e) : e;
    }
    // A service may ignore `Prefer` and answer 204, or send no entity; the saved state is then read, never re-sent. A failed read leaves the write committed: `UnconfirmedWriteError`.
    if (res.body.trim() !== "") return toRecord(this.#parse(res));
    try {
      return await this.get(set, key, editLink);
    } catch (cause) {
      throw new UnconfirmedWriteError(cause, res.headers.etag, undefined);
    }
  }

  /**
   * Encode a reference change or an owned child's edit in an `@delta`. An
   * entry's `nested` collections are written by its `mode`. `"existing"`: the
   * child exists, so each is `<navigation>@delta` (a plain array there is the
   * full replacement set, which deletes the members it omits and may not carry a
   * removal; OData 4.01 JSON 15.2, Protocol 11.4.3.1). `"new"`: each is the new
   * child's initial set, a plain array (Web Data refuses `@delta` there). With
   * no mode the entry is new only when its values hold no key property and no
   * annotation (an existing child can be addressed by either, e.g. `@id`); with
   * one of them and `nested` it is refused rather than guessed. A mode other
   * than `"new"` or `"existing"` is refused. A removal, link or unlink can't be
   * in an initial set.
   */
  #deltaEntry(set: string, entry: DeltaEntry): unknown {
    if ("removed" in entry) return { "@removed": { reason: "deleted" }, "@id": this.#entityUrl(set, entry.removed) };
    if ("link" in entry) return { "@id": this.#entityUrl(set, entry.link) };
    if ("unlink" in entry) return { "@removed": { reason: "changed" }, "@id": this.#entityUrl(set, entry.unlink) };
    const type = this.schema.set(set).type;
    const out: Record<string, unknown> = { ...entry.values };
    if (entry.mode !== undefined && entry.mode !== "new" && entry.mode !== "existing") {
      throw new Error(`${type.name}: mode must be "new" or "existing", not ${JSON.stringify(entry.mode)}. Nothing was sent.`);
    }
    const nested = Object.entries(entry.nested ?? {});
    const keyed = type.key.some((k) => entry.values[k] != null) || Object.keys(entry.values).some((k) => k.includes("@"));
    if (nested.length && entry.mode === undefined && keyed) {
      throw new Error(`${type.name}: an entry with nested collections and a key property or an annotation (such as @id or @odata.type) needs a mode. Set mode: "existing" (its nested entries are changes) or mode: "new" (they are its initial set). Nothing was sent.`);
    }
    const existing = entry.mode === "existing";
    for (const [nav, children] of nested) {
      const target = type.navigation(nav)?.target;
      if (!target) throw new Error(`${type.name} has no navigation ${nav}`);
      if (!existing && children.some((c) => "removed" in c || "link" in c || "unlink" in c)) {
        throw new Error(`${type.name}.${nav}: a removal, link or unlink can't go in a new child's initial set (a plain array is the full set, and the service would delete the members left out). Set mode: "existing" on the entry if the child already exists. Nothing was sent.`);
      }
      out[existing ? `${nav}@delta` : nav] = children.map((c) => this.#deltaEntry(target, c));
    }
    return out;
  }

  async delete(set: string, key: KeyValues, etag: string | undefined, editLink?: string): Promise<void> {
    await this.#send("DELETE", this.#recordUrl(set, key, editLink), undefined, ifMatch(etag));
  }

  /**
   * An update never creates a record. A tag the caller or the record holds is
   * sent as it is. With none, a set that needs versions is refused without a
   * request, and so is one whose `Core.OptimisticConcurrency` is not a list of
   * properties (the metadata can't say); any other set gets `If-Match: *`, so a
   * record that is gone is a 404 or 412, not an insert.
   */
  #updatePrecondition(set: string, etag: string | undefined): Record<string, string> {
    if (etag !== undefined) return ifMatch(etag);
    const annotation = this.schema.set(set).annotations["Core.OptimisticConcurrency"];
    if (Array.isArray(annotation)) throw versionRequired();
    if (annotation !== undefined) throw new ODataError(0, "AmbiguousConcurrency", `${set} declares Core.OptimisticConcurrency in a form the client can't read, so it can't tell whether a version is needed. Nothing was sent.`);
    return { "if-match": "*" };
  }

  /** The record's edit link resolved within the service root, or the key-convention URL. An edit link outside the root sends nothing and fails as an `ODataError`. */
  #recordUrl(set: string, key: KeyValues, editLink: string | undefined): string {
    if (editLink === undefined) return this.#entityUrl(set, key);
    try {
      return this.#resolve(editLink);
    } catch (cause) {
      const error = new ODataError(0, "InvalidEditLink", "The service named an edit URL outside its service root, so nothing was sent.");
      error.cause = cause;
      throw error;
    }
  }

  #entityUrl(set: string, key: KeyValues): string {
    const type = this.schema.set(set).type;
    if (key.length !== type.key.length) throw new Error(`expected ${type.key.length} key values for ${set}`);
    const literal = (name: string, v: Value) => {
      const field = type.field(name);
      if (!field) throw new Error(`${type.name} has no key property ${name}`);
      return encodeURIComponent(formatKeyLiteral(v, field));
    };
    const parts = type.key.map((name, i) => {
      const v = key[i];
      if (v === undefined || v === null) throw new Error(`missing key value for ${name}`);
      return type.key.length === 1 ? literal(name, v) : `${name}=${literal(name, v)}`;
    });
    return `${set}(${parts.join(",")})`;
  }

  async #json(
    method: Method,
    url: string,
    body?: string,
    headers?: Record<string, string>,
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    return this.#parse(await this.#send(method, url, body, headers, signal));
  }

  /** The JSON body of an answer, with the `ETag` header as `@odata.etag` when the body names none. */
  #parse(res: ODataResponse): Record<string, unknown> {
    let json: unknown = {};
    if (res.body) {
      try {
        json = JSON.parse(res.body);
      } catch (cause) {
        throw invalidResponse(res.status, "the body is cut off or not JSON", cause);
      }
    }
    if (typeof json !== "object" || json === null || Array.isArray(json)) throw invalidResponse(res.status, "the body is not a JSON object");
    const parsed = json as Record<string, unknown>;
    if (res.headers.etag && parsed["@odata.etag"] === undefined) parsed["@odata.etag"] = res.headers.etag;
    return parsed;
  }

  async #send(method: Method, url: string, body?: string, headers?: Record<string, string>, signal?: AbortSignal, binding?: string): Promise<ODataResponse> {
    const res = await this.#raw(method, url, body, headers, signal);
    if (res.status >= 400) throw errorFromResponse(res.status, res.body, res.headers.etag, res.headers["x-aster-operation-id"], binding);
    // Asynchronous processing is never asked for: a 202 is work still pending, never a result.
    if (res.status === 202) throw accepted(res.headers["x-aster-operation-id"]);
    return res;
  }

  async #raw(method: Method, url: string, body?: string, headers?: Record<string, string>, signal?: AbortSignal): Promise<ODataResponse> {
    const request: ODataRequest = {
      method,
      url,
      ...(signal ? { signal } : {}),
      headers: {
        accept: ACCEPT,
        "odata-maxversion": "4.01",
        ...(body === undefined ? {} : { "content-type": "application/json;IEEE754Compatible=true", "odata-version": "4.0" }),
        ...headers,
      },
      ...(body === undefined ? {} : { body }),
    };
    let res: ODataResponse;
    try {
      res = await this.#transport(request);
    } catch (e) {
      if (e instanceof NetworkError) this.#notify("unreachable");
      throw e;
    }
    this.#notify("answered");
    return res;
  }

  /** Tells each observer; one that throws is reported and never changes the request's result. */
  #notify(outcome: "answered" | "unreachable"): void {
    for (const o of [...this.#observers]) {
      try {
        o(outcome);
      } catch (error) {
        reportObserverError(error);
      }
    }
  }
}

/**
 * One change in a deep update: write or delete an owned child, or link or
 * unlink an existing record in a collection. `nested` holds the entry's own
 * children. `mode` says what the entry is: `"new"`, whose `nested` entries
 * are its initial set, or `"existing"`, whose `nested` entries are changes to
 * its collections. Without it an entry with no key property and no annotation
 * is new, and one with either and `nested` is refused.
 */
export type DeltaEntry =
  | { readonly values: Entity; readonly nested?: Readonly<Record<string, readonly DeltaEntry[]>>; readonly mode?: "new" | "existing" }
  | { readonly removed: KeyValues }
  | { readonly link: KeyValues }
  | { readonly unlink: KeyValues };

/** Deep update changes by collection navigation. */
export type Deltas = Readonly<Record<string, readonly DeltaEntry[]>>;

/** `If-Match` whenever an ETag is held, whatever `$metadata` declares. */
function ifMatch(etag: string | undefined): Record<string, string> {
  return etag !== undefined ? { "if-match": etag } : {};
}

/**
 * Whether `Core.ODataVersions` lists versions and all of them are before 4.01.
 * An absent list, or one with any entry that isn't a version, settles nothing.
 */
function predates401({ annotations }: Schema): boolean {
  const listed = annotations?.["Core.ODataVersions"];
  if (typeof listed !== "string") return false;
  return listed.trim().split(/[\s,]+/).every((v) => /^\d+\.\d+$/.test(v) && Number(v) < 4.01);
}

/** The service, or the metadata, needs a version check the client can't make: it holds no version token for the record. */
function versionRequired(cause?: ODataError): ODataError {
  const error = new ODataError(428, "VersionRequired", "This record's version is not known, so the change was not saved. Reload the record and try again.", [], undefined, cause?.etag,
    cause ? { reference: cause.reference, outcome: cause.outcome, externalEffects: cause.externalEffects, databaseRolledBack: cause.databaseRolledBack } : { notApplied: true });
  if (cause) error.cause = cause;
  return error;
}

/** 410 and 429/503 get their own types; the rest are ordinary `ODataError`s. */
function trackedError(res: ODataResponse, resolve: ContinuationResolver): ODataError {
  const base = errorFromResponse(res.status, res.body, res.headers.etag, res.headers["x-aster-operation-id"]);
  switch (res.status) {
    case 410:
      return new DeltaExpiredError(base.code, base.message, within(resolve, res.headers.location));
    case 429:
    case 503:
      return new RetryLaterError(res.status, base.code, base.message, parseRetryAfter(res.headers["retry-after"]));
    default:
      return base;
  }
}

/** A link the service sent, if it passes the source's boundary. */
function within(resolve: ContinuationResolver, link: string | undefined): string | undefined {
  if (link === undefined) return undefined;
  try {
    return resolve(link);
  } catch {
    return undefined;
  }
}

function reportObserverError(error: unknown): void {
  if (typeof globalThis.reportError === "function") globalThis.reportError(error);
  else queueMicrotask(() => { throw error; });
}
