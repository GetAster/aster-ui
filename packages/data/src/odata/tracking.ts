import type { EntityType } from "../schema/model.ts";
import type { StoredRecord } from "../store/store.ts";
import { ODataError } from "./errors.ts";
import { toRecord } from "./records.ts";

/** The row identity a tracked read uses: the key's text forms, as one string. */
export type TrackedKey = string;

export interface TrackedRowData {
  readonly key: TrackedKey;
  readonly record: StoredRecord;
  /** The entity id the service sent (`@odata.id`), opaque; a later removal may name the row by it alone. */
  readonly id?: string;
}

/** What the service said about a removal. Aster does not disclose one; other services may. */
export type RemovedReason = "deleted" | "changed";

export type TrackedChange =
  | { readonly kind: "upsert"; readonly row: TrackedRowData }
  | { readonly kind: "remove"; readonly key: TrackedKey; readonly id?: undefined; readonly reason?: RemovedReason }
  /** A removal that names the row only by an entity id that is no key predicate; the caller matches it to a row it holds by that id. */
  | { readonly kind: "remove"; readonly id: string; readonly key?: undefined; readonly reason?: RemovedReason };

/** Bounds on one request sequence. */
export interface TrackingLimits {
  /** Pages followed before giving up; 1000 by default. */
  readonly maxPages?: number;
  /** Response body bytes read before giving up; 64 MiB by default. */
  readonly maxBytes?: number;
}

export const DEFAULT_LIMITS = { maxPages: 1000, maxBytes: 64 * 1024 * 1024 } as const;

/** Why aster-odata declined tracking; a service may send a code this client doesn't know. */
export type TrackingRefusalCode = "setNotTracked" | "formatNotSupported" | "unavailable" | "queryNotTrackable" | (string & {});

/** A declined tracking request: the sentence for people and, when sent, the code to switch on. */
export interface TrackingRefusal {
  readonly message: string;
  readonly code?: TrackingRefusalCode;
}

export type TrackedBaseline =
  | { readonly tracked: true; readonly rows: readonly TrackedRowData[]; readonly deltaLink: string }
  /** The service answered the read but declined to track it. */
  | { readonly tracked: false; readonly rows: readonly TrackedRowData[]; readonly refusal: TrackingRefusal };

export interface TrackedDelta {
  /** In the order the service sent them. */
  readonly changes: readonly TrackedChange[];
  /** Service-relative; valid only because the sequence completed. */
  readonly deltaLink: string;
}

/** The history behind a delta link is gone (410): read the query again in full. */
export class DeltaExpiredError extends ODataError {
  /** The defining query the service pointed at, service-relative; `undefined` when absent or outside the source's boundary. */
  readonly location: string | undefined;
  constructor(code: string, message: string, location?: string) {
    super(410, code, message);
    this.name = "DeltaExpiredError";
    this.location = location;
  }
}

/** The service asked the client to come back later (429 or 503). */
export class RetryLaterError extends ODataError {
  /** Milliseconds from `Retry-After`; `undefined` when the header was absent or unreadable. */
  readonly retryAfterMs: number | undefined;
  constructor(status: number, code: string, message: string, retryAfterMs: number | undefined) {
    super(status, code, message);
    this.name = "RetryLaterError";
    this.retryAfterMs = retryAfterMs;
  }
}

export type TrackingProtocolReason = "cycle" | "pages" | "bytes" | "shape" | "successor" | "identity";

/** The service's answer broke the delta protocol, or exceeded the client's bounds. */
export class TrackingProtocolError extends Error {
  readonly reason: TrackingProtocolReason;
  constructor(reason: TrackingProtocolReason, message: string) {
    super(message);
    this.name = "TrackingProtocolError";
    this.reason = reason;
  }
}

/** `Retry-After`: delta-seconds or an HTTP date. */
export function parseRetryAfter(value: string | undefined, now: number = Date.now()): number | undefined {
  if (value === undefined) return undefined;
  const text = value.trim();
  if (/^\d+$/.test(text)) return Number(text) * 1000;
  const at = Date.parse(text);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

const NEXT = ["@odata.nextLink", "@nextLink"];
const DELTA = ["@odata.deltaLink", "@deltaLink"];
const ID = ["@odata.id", "@id"];
const REMOVED = ["@odata.removed", "@removed"];
const CONTEXT = ["@odata.context", "@context"];
const REFUSED = "@AsterData.ChangeTrackingRefused";
const REFUSED_CODE = "@AsterData.ChangeTrackingRefusedCode";

export const DEFAULT_REFUSAL = "Change tracking is unavailable for this query";

export interface ParsedPage {
  readonly changes: TrackedChange[];
  readonly next: string | undefined;
  readonly delta: string | undefined;
  readonly refusal: TrackingRefusal | undefined;
}

function link(json: Record<string, unknown>, names: readonly string[]): string | undefined {
  for (const name of names) {
    const v = json[name];
    if (v === undefined) continue;
    if (typeof v !== "string" || v === "") throw new TrackingProtocolError("shape", `${name} is not a link`);
    return v;
  }
  return undefined;
}

/**
 * One page of a tracked read. A removal is any entry with `@removed` or
 * `@odata.removed` (an OData 4.0 `$deletedEntity` context too); an entry
 * identifies itself by its key properties or else by `@id`, which may be
 * opaque (the row it names is then matched by the caller). Link objects
 * (`$link`, `$deletedLink`) concern expanded navigations, which a tracked
 * read never asks for; they change no row and are skipped.
 */
export function parsePage(json: Record<string, unknown>, type: EntityType, set: string): ParsedPage {
  const value = json.value;
  if (value !== undefined && !Array.isArray(value)) throw new TrackingProtocolError("shape", "value is not an array");
  const changes: TrackedChange[] = [];
  for (const entry of (value ?? []) as unknown[]) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) throw new TrackingProtocolError("shape", "entry is not an object");
    const row = entry as Record<string, unknown>;
    const removed = REMOVED.map((name) => row[name]).find((v) => v !== undefined);
    const context = CONTEXT.map((name) => row[name]).find((v) => typeof v === "string") as string | undefined;
    if (context !== undefined && /\$(link|deletedLink)$/.test(context)) continue;
    const deleted4 = context !== undefined && context.endsWith("$deletedEntity");
    if (removed !== undefined || deleted4) {
      const reason = typeof removed === "object" && removed !== null ? (removed as Record<string, unknown>).reason : undefined;
      const id = deleted4 && typeof row.id === "string" ? row.id : ID.map((name) => row[name]).find((v) => typeof v === "string");
      // In the 4.0 form `id` is the entity id; a key property of that name is read only when `id` is no id.
      const named = deleted4 && typeof row.id === "string" && row.id.includes(`${set}(`) ? { ...row, id: undefined } : row;
      const why: { reason?: RemovedReason } = reason === "deleted" || reason === "changed" ? { reason } : {};
      if (typeof id === "string" && !hasKey(type, named) && keyPredicate(type, set, id) === undefined) changes.push({ kind: "remove", id, ...why });
      else changes.push({ kind: "remove", key: identify(type, set, named, id as string | undefined, true), ...why });
      continue;
    }
    const id = ID.map((name) => row[name]).find((v) => typeof v === "string") as string | undefined;
    changes.push({ kind: "upsert", row: { key: identify(type, set, row, id), record: toRecord(row), ...(id === undefined ? {} : { id }) } });
  }
  const refused = json[REFUSED];
  const code = json[REFUSED_CODE];
  return {
    changes,
    next: link(json, NEXT),
    delta: link(json, DELTA),
    refusal: typeof refused === "string" || typeof code === "string" ? { message: typeof refused === "string" ? refused : DEFAULT_REFUSAL, ...(typeof code === "string" && code !== "" ? { code } : {}) } : undefined,
  };
}

const hasKey = (type: EntityType, row: Record<string, unknown>) => type.key.every((name) => row[name] !== undefined && row[name] !== null);

function text(value: unknown): string {
  return typeof value === "string" ? value : String(value);
}

/** Key types whose text is the same in a JSON value and in an `@id` predicate. */
const COMPARABLE = new Set(["Edm.String", "Edm.Guid", "Edm.Byte", "Edm.SByte", "Edm.Int16", "Edm.Int32", "Edm.Int64"]);

/**
 * The row's identity: its key properties when the entry carries them all,
 * else the key predicate of its `@id` (what a projection without keys relies
 * on). A removal that carries both must agree with itself: a service that
 * names one row in `@id` and another in its keys is a protocol error, since
 * guessing would delete the wrong row.
 */
export function identify(type: EntityType, set: string, row: Record<string, unknown>, id: string | undefined, checked = false): TrackedKey {
  const parts = id === undefined ? undefined : keyPredicate(type, set, id);
  if (type.key.every((name) => row[name] !== undefined && row[name] !== null)) {
    const own = type.key.map((name) => text(row[name]));
    if (checked && parts && type.key.some((name, i) => COMPARABLE.has(type.field(name)?.type ?? "") && parts[i] !== own[i])) {
      throw new TrackingProtocolError("identity", `a removal in ${set} names different rows in its key properties and its @id`);
    }
    return JSON.stringify(own);
  }
  if (parts) return JSON.stringify(parts);
  throw new TrackingProtocolError("identity", `an entry of ${set} has neither its key properties nor a usable @id`);
}

/** The key values (as text) of an entity id such as `https://h/odata/Orders(Account=1,Number='x')`. */
export function keyPredicate(type: EntityType, set: string, id: string): string[] | undefined {
  const bare = id.split("#")[0]!.split("?")[0]!;
  const marker = `${set}(`;
  for (let at = bare.indexOf(marker); at >= 0; at = bare.indexOf(marker, at + 1)) {
    if (at > 0 && bare[at - 1] !== "/") continue;
    const parsed = parseKeys(type, bare.slice(at + marker.length));
    if (parsed) return parsed;
  }
  return undefined;
}

/** `1)`, `'a''b')`, `A=1,B='x')`; must end the string. */
function parseKeys(type: EntityType, rest: string): string[] | undefined {
  const named = new Map<string, string>();
  const positional: string[] = [];
  let i = 0;
  for (;;) {
    let name: string | undefined;
    const eq = /^([A-Za-z_][A-Za-z0-9_]*)=/.exec(rest.slice(i));
    if (eq) {
      name = eq[1]!;
      i += eq[0].length;
    }
    let literal: string;
    const prefixed = /^[A-Za-z]*'/.exec(rest.slice(i));
    if (prefixed) {
      let j = i + prefixed[0].length;
      let out = "";
      for (;;) {
        if (j >= rest.length) return undefined;
        if (rest[j] === "'") {
          if (rest[j + 1] === "'") {
            out += "'";
            j += 2;
            continue;
          }
          j++;
          break;
        }
        out += rest[j++];
      }
      literal = decode(out);
      i = j;
    } else {
      const end = /[,)]/.exec(rest.slice(i));
      if (!end) return undefined;
      literal = decode(rest.slice(i, i + end.index));
      i += end.index;
    }
    if (name === undefined) positional.push(literal);
    else named.set(name, literal);
    if (rest[i] === ",") {
      i++;
      continue;
    }
    break;
  }
  if (rest[i] !== ")" || i + 1 !== rest.length) return undefined;
  if (named.size === 0) return positional.length === type.key.length ? positional : undefined;
  if (positional.length) return undefined;
  const ordered = type.key.map((name) => named.get(name));
  return ordered.every((v) => v !== undefined) && named.size === type.key.length ? (ordered as string[]) : undefined;
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export function utf8Length(text: string): number {
  return new TextEncoder().encode(text).length;
}
