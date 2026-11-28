// Payloads in the shapes aster-odata emits for tracked reads (its change_tracking
// HTTP tests and the JSON writer's unit tests): a baseline page with a
// `$skiptoken=tracking.<token>.<n>` next link, a final page with a
// `$deltatoken` delta link, tombstones that carry `@id` and the key properties
// beside an empty `@removed`, and the refusal annotations on an ordinary read.
import { parseCsdl } from "../../src/schema/csdl.ts";
import type { ODataRequest, ODataResponse } from "../../src/transport.ts";

export const BASE = "http://example.com/odata";
export const TOKEN = "0123456789abcdef0123456789abcdef";

export const schema = parseCsdl({
  $Version: "4.01",
  $EntityContainer: "ChangeTest.Container",
  ChangeTest: {
    Order: {
      $Kind: "EntityType",
      $Key: ["id"],
      id: { $Type: "Edm.Int32" },
      owner: { $Nullable: true },
      amount: { $Type: "Edm.Int32", $Nullable: true },
    },
    Ledger: {
      $Kind: "EntityType",
      $Key: ["Account", "Number"],
      Account: { $Type: "Edm.Int32" },
      Number: { $Type: "Edm.Int64" },
      Name: { $Nullable: true },
    },
    Container: {
      $Kind: "EntityContainer",
      Orders: { $Collection: true, $Type: "ChangeTest.Order" },
      Ledgers: { $Collection: true, $Type: "ChangeTest.Ledger" },
    },
  },
});

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}): ODataResponse => ({
  status,
  headers: { "content-type": "application/json;odata.metadata=minimal", ...headers },
  body: JSON.stringify(body),
});

export const error = (status: number, code: string, headers: Record<string, string> = {}): ODataResponse =>
  json({ error: { code, message: code } }, status, headers);

const CONTEXT = `${BASE}/$metadata#Orders(id,amount)`;

/** A baseline page: rows, then a next link or (on the last page) the delta link. */
export function page(rows: unknown[], link: { next: string } | { delta: string } | undefined, short = false): ODataResponse {
  const prefix = short ? "@" : "@odata.";
  return json(
    { [`${prefix}context`]: CONTEXT, value: rows, ...(link && "next" in link ? { [`${prefix}nextLink`]: link.next } : {}), ...(link && "delta" in link ? { [`${prefix}deltaLink`]: link.delta } : {}) },
    200,
    { "preference-applied": "odata.track-changes" },
  );
}

/** A delta page: upserts and tombstones, then a next link or the successor. */
export function delta(rows: unknown[], link: { next: string } | { delta: string }, short = false): ODataResponse {
  const prefix = short ? "@" : "@odata.";
  return json({ [`${prefix}context`]: `${CONTEXT}/$delta`, value: rows, ...("next" in link ? { [`${prefix}nextLink`]: link.next } : { [`${prefix}deltaLink`]: link.delta }) });
}

/** The service's link to the n-th page of a sequence whose defining target is `url`. */
export const nextLink = (url: string, n: number, token = TOKEN) => `${BASE}/${url}${url.includes("?") ? "&" : "?"}$skiptoken=tracking.${token}.${n}`;
export const deltaLink = (url: string, token: string) => `${BASE}/${url}${url.includes("?") ? "&" : "?"}$deltatoken=${token}`;

/** A removal as the 4.01 long-name form writes it: the absolute canonical id, then the key properties as a read writes them. */
export const gone = (id: string, keys: Record<string, unknown> = {}) => ({ "@odata.removed": {}, "@odata.id": `${BASE}/${id}`, ...keys });
export const goneShort = (id: string, keys: Record<string, unknown> = {}) => ({ "@removed": {}, "@id": `${BASE}/${id}`, ...keys });

/** An ordinary read that declines tracking, as aster-odata annotates it. */
export const REFUSED_MESSAGE = "Change tracking is unavailable for this query";
export const refused = (rows: unknown[], code?: string, extra: Record<string, unknown> = {}) =>
  json({
    "@odata.context": CONTEXT,
    "@AsterData.ChangeTrackingRefused": REFUSED_MESSAGE,
    ...(code === undefined ? {} : { "@AsterData.ChangeTrackingRefusedCode": code }),
    value: rows,
    ...extra,
  });

export const order = (id: number, amount: number, extra: Record<string, unknown> = {}) => ({ id, amount, ...extra });

/** A scripted service: each request takes the next handler; every request is kept. */
export class Script {
  readonly requests: ODataRequest[] = [];
  readonly #handlers: ((r: ODataRequest) => ODataResponse | Promise<ODataResponse>)[] = [];

  then(...handlers: ((r: ODataRequest) => ODataResponse | Promise<ODataResponse>)[]): this {
    this.#handlers.push(...handlers);
    return this;
  }

  readonly transport = async (r: ODataRequest): Promise<ODataResponse> => {
    this.requests.push(r);
    const next = this.#handlers.shift();
    if (!next) throw new Error(`unscripted request ${r.method} ${r.url}`);
    return next(r);
  };

  get urls(): string[] {
    return this.requests.map((r) => r.url);
  }
}

export interface Gate<T> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
  reject(reason: unknown): void;
}

export function gate<T>(): Gate<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}

export const tick = async (n = 5) => {
  for (let i = 0; i < n; i++) await Promise.resolve();
};
