import { describe, expect, test } from "bun:test";
import { LinkBoundaryError } from "../src/odata/links.ts";
import { ODataSource } from "../src/odata/source.ts";
import { DeltaExpiredError, RetryLaterError, TrackingProtocolError, parseRetryAfter } from "../src/odata/tracking.ts";
import { BASE, TOKEN, delta, deltaLink, error, gone, goneShort, json, nextLink, order, page, refused, REFUSED_MESSAGE, schema, Script } from "./fixtures/tracked-service.ts";

const DEFINING = "Orders?$filter=amount%20ge%2010&$orderby=id&$select=id%2Camount";
const query = { set: "Orders", filter: { op: "ge", field: "amount", value: 10 }, select: ["id", "amount"] } as const;

const source = (script: Script, options: ConstructorParameters<typeof ODataSource>[2] = { serviceRoot: BASE }) => new ODataSource(schema, script.transport, options);
const keyOf = (...parts: string[]) => JSON.stringify(parts);

describe("tracked baseline", () => {
  test("sends the preference on every page, follows next links and returns the final delta link service-relative", async () => {
    const script = new Script().then(
      () => page([order(1, 10), order(2, 20)], { next: nextLink(DEFINING, 1) }),
      () => page([order(7, 70)], { delta: deltaLink(DEFINING, TOKEN) }),
    );
    const result = await source(script).trackedRead(query);
    expect(result.tracked).toBe(true);
    if (!result.tracked) return;
    expect(result.rows.map((r) => r.key)).toEqual([keyOf("1"), keyOf("2"), keyOf("7")]);
    expect(result.deltaLink).toBe(`${DEFINING}&$deltatoken=${TOKEN}`);
    expect(script.requests.map((r) => r.headers?.prefer)).toEqual(["odata.track-changes", "odata.track-changes"]);
    // Only validated service-relative links reach the transport; tokens are untouched.
    expect(script.urls[1]).toBe(`${script.urls[0]}&$skiptoken=tracking.${TOKEN}.1`);
    expect(script.urls.every((u) => !u.startsWith("http"))).toBe(true);
  });

  test("a short-name service (@nextLink, @deltaLink) reads the same", async () => {
    const script = new Script().then(
      () => page([order(1, 10)], { next: nextLink(DEFINING, 1) }, true),
      () => page([order(2, 20)], { delta: deltaLink(DEFINING, TOKEN) }, true),
    );
    const result = await source(script).trackedRead(query);
    expect(result.tracked && result.rows.length).toBe(2);
  });

  test("rows that omit the key identify themselves by @id, the same as ones that carry it", async () => {
    const script = new Script().then(() =>
      page([{ "@odata.id": `${BASE}/Orders(3)`, amount: 30 }, order(4, 40)], { delta: deltaLink(DEFINING, TOKEN) }),
    );
    const result = await source(script).trackedRead({ set: "Orders" });
    expect(result.rows.map((r) => r.key)).toEqual([keyOf("3"), keyOf("4")]);
  });

  test("a declined read is the ordinary rows and the service's sentence and code", async () => {
    const script = new Script().then(
      () => refused([order(1, 10)], "queryNotTrackable", { "@odata.nextLink": `${BASE}/Orders?$skiptoken=2` }),
      () => json({ value: [order(2, 20)] }),
    );
    const result = await source(script).trackedRead(query);
    expect(result).toMatchObject({ tracked: false, refusal: { message: REFUSED_MESSAGE, code: "queryNotTrackable" } });
    expect(result.rows).toHaveLength(2);
  });

  test("every documented code is kept as sent, and a code this client doesn't know is not an error", async () => {
    for (const code of ["setNotTracked", "formatNotSupported", "unavailable", "queryNotTrackable", "aFutureCode"]) {
      const script = new Script().then(() => refused([order(1, 10)], code));
      expect(await source(script).trackedRead(query)).toMatchObject({ tracked: false, refusal: { code } });
    }
  });

  test("a declined read with no code (a service that sends none, or a plain read) has the sentence only", async () => {
    const script = new Script().then(() => refused([order(1, 10)]));
    const result = await source(script).trackedRead(query);
    expect(result).toMatchObject({ tracked: false, refusal: { message: REFUSED_MESSAGE } });
    expect("code" in (result as { refusal: object }).refusal).toBe(false);
  });

  test("a code without the sentence still has a message", async () => {
    const script = new Script().then(() => json({ "@AsterData.ChangeTrackingRefusedCode": "setNotTracked", value: [order(1, 10)] }));
    expect(await source(script).trackedRead(query)).toMatchObject({ tracked: false, refusal: { code: "setNotTracked", message: REFUSED_MESSAGE } });
  });

  test("a non-string code is ignored; a tracked baseline carries no refusal", async () => {
    const script = new Script().then(
      () => json({ "@AsterData.ChangeTrackingRefused": "x", "@AsterData.ChangeTrackingRefusedCode": 7, value: [] }),
      () => page([order(1, 1)], { delta: deltaLink(DEFINING, TOKEN) }),
    );
    expect(await source(script).trackedRead(query)).toMatchObject({ tracked: false, refusal: { message: "x" } });
    expect(await source(script).trackedRead(query)).not.toHaveProperty("refusal");
  });

  test("a read with neither annotation nor delta link says so", async () => {
    const script = new Script().then(() => json({ value: [order(1, 10)] }));
    expect(await source(script).trackedRead(query)).toMatchObject({ tracked: false, refusal: { message: "the service returned no delta link" } });
  });

  test("a repeated next link is a cycle", async () => {
    const script = new Script().then(
      () => page([order(1, 1)], { next: nextLink(DEFINING, 1) }),
      () => page([order(2, 2)], { next: nextLink(DEFINING, 1) }),
    );
    await expect(source(script).trackedRead(query)).rejects.toMatchObject({ name: "TrackingProtocolError", reason: "cycle" });
  });

  test("page count and bytes are bounded", async () => {
    const endless = () => new Script().then(...Array.from({ length: 10 }, (_, i) => () => page([order(i, i)], { next: nextLink(DEFINING, i + 1) })));
    await expect(source(endless()).trackedRead(query, { limits: { maxPages: 3 } })).rejects.toMatchObject({ reason: "pages" });
    await expect(source(endless()).trackedRead(query, { limits: { maxBytes: 200 } })).rejects.toMatchObject({ reason: "bytes" });
  });

  test("a link outside the boundary is refused before the transport sees it", async () => {
    for (const link of [`https://evil.example/odata/Orders?$skiptoken=x`, "/odata/Orders?$skiptoken=x"]) {
      const script = new Script().then(() => page([order(1, 1)], { next: link }));
      await expect(source(script, {}).trackedRead(query)).rejects.toBeInstanceOf(LinkBoundaryError);
      expect(script.requests).toHaveLength(1);
    }
  });

  test("an explicit continuation resolver replaces the root rule", async () => {
    const seen: string[] = [];
    const script = new Script().then(
      () => page([order(1, 1)], { next: "opaque-1" }),
      () => page([order(2, 2)], { delta: "opaque-2" }),
    );
    const result = await source(script, {
      continuation: (link) => {
        seen.push(link);
        return link.startsWith("opaque") ? `Orders?$skiptoken=${link}` : link;
      },
    }).trackedRead(query);
    expect(seen).toContain("opaque-1");
    expect(script.urls[1]).toBe("Orders?$skiptoken=opaque-1");
    expect(result.tracked && result.deltaLink).toBe("Orders?$skiptoken=opaque-2");
  });
});

describe("changes", () => {
  const link = `${DEFINING}&$deltatoken=${TOKEN}`;
  const options = { set: "Orders" };

  test("parses upserts and long-form tombstones in order, and takes the successor from the final page", async () => {
    const next = "e".repeat(32);
    const script = new Script().then(() =>
      delta([order(1, 11), gone("Orders(2)"), order(5, 50), gone("Orders(7)")], { delta: deltaLink(DEFINING, next) }),
    );
    const result = await source(script).changes(link, options);
    expect(script.requests[0]?.headers?.prefer).toBe("odata.track-changes");
    expect(script.urls[0]).toBe(link);
    expect(result.changes.map((c) => (c.kind === "upsert" ? ["upsert", c.row.key] : ["remove", c.key]))).toEqual([
      ["upsert", keyOf("1")],
      ["remove", keyOf("2")],
      ["upsert", keyOf("5")],
      ["remove", keyOf("7")],
    ]);
    expect(result.deltaLink).toBe(`${DEFINING}&$deltatoken=${next}`);
  });

  test("short control names", async () => {
    const script = new Script().then(() => delta([{ "@id": `${BASE}/Orders(1)`, id: 1, amount: 5 }, goneShort("Orders(2)")], { delta: deltaLink(DEFINING, TOKEN) }, true));
    const result = await source(script).changes(link, options);
    expect(result.changes.map((c) => c.kind)).toEqual(["upsert", "remove"]);
  });

  test("a removal as aster-odata writes it: the id and the key properties; the keys name the row", async () => {
    const script = new Script().then(() =>
      delta([gone("Orders(1)", { id: 1 }), goneShort("Orders(2)", { id: 2 }), { "@odata.removed": {}, "@odata.id": "Orders(3)", id: "3" }], { delta: deltaLink(DEFINING, TOKEN) }),
    );
    const result = await source(script).changes(link, options);
    expect(result.changes).toEqual([1, 2, 3].map((n) => ({ kind: "remove", key: keyOf(String(n)) })));
  });

  test("a removal whose keys and @id name the same composite row, Int64 as digits or as a string, is accepted", async () => {
    const ledgerLink = `Ledgers?$deltatoken=${TOKEN}`;
    const script = new Script().then(() =>
      delta(
        [
          gone("Ledgers(Account=1,Number=9007199254740993)", { Account: 1, Number: "9007199254740993" }),
          gone("Ledgers(Account=1,Number=9007199254740994)", { Account: 1, Number: 9007199254740994n.toString() }),
          gone("Ledgers(Account=2,Number=5)", { Account: 2, Number: 5 }),
        ],
        { delta: `${BASE}/Ledgers?$deltatoken=${"c".repeat(32)}` },
      ),
    );
    const result = await source(script).changes(ledgerLink, { set: "Ledgers" });
    expect(result.changes).toEqual([
      { kind: "remove", key: keyOf("1", "9007199254740993") },
      { kind: "remove", key: keyOf("1", "9007199254740994") },
      { kind: "remove", key: keyOf("2", "5") },
    ]);
  });

  test("a removal with key properties but no @id, and one with an @id but no keys, both work", async () => {
    const ledgerLink = `Ledgers?$deltatoken=${TOKEN}`;
    const script = new Script().then(() =>
      delta(
        [{ "@removed": {}, Account: 1, Number: "7" }, { "@removed": {}, "@id": `${BASE}/Ledgers(Account=1,Number=8)` }, { "@removed": {}, "@id": `${BASE}/Ledgers(Account=1,Number=9)`, Account: 1 }],
        { delta: `${BASE}/Ledgers?$deltatoken=${"c".repeat(32)}` },
      ),
    );
    const result = await source(script).changes(ledgerLink, { set: "Ledgers" });
    expect(result.changes.map((c) => c.kind === "remove" && c.key)).toEqual([keyOf("1", "7"), keyOf("1", "8"), keyOf("1", "9")]);
  });

  test("a removal whose key properties and @id name different rows is a protocol error, not a guess", async () => {
    const ledgerLink = `Ledgers?$deltatoken=${TOKEN}`;
    for (const entry of [
      gone("Ledgers(Account=1,Number=5)", { Account: 1, Number: "6" }),
      gone("Orders(1)", { id: 2 }),
    ]) {
      const set = JSON.stringify(entry).includes("Ledgers(") ? "Ledgers" : "Orders";
      const script = new Script().then(() => delta([entry], { delta: `${BASE}/${set}?$deltatoken=${"c".repeat(32)}` }));
      const e = await source(script).changes(set === "Ledgers" ? ledgerLink : link, { set }).catch((x: unknown) => x);
      expect(e).toBeInstanceOf(TrackingProtocolError);
      expect(e).toMatchObject({ reason: "identity" });
    }
  });

  test("the OData 4.0 deleted-entity form, with and without key properties", async () => {
    const script = new Script().then(() =>
      delta(
        [
          { "@odata.context": "#Orders/$deletedEntity", id: "Orders(9)", amount: 1 },
          { "@odata.context": "#Orders/$deletedEntity", id: "Orders(10)" },
        ],
        { delta: deltaLink(DEFINING, TOKEN) },
      ),
    );
    const result = await source(script).changes(link, options);
    expect(result.changes).toEqual([
      { kind: "remove", key: keyOf("9") },
      { kind: "remove", key: keyOf("10") },
    ]);
    const composite = new Script().then(() =>
      delta([{ "@odata.context": "#Ledgers/$deletedEntity", id: "Ledgers(Account=1,Number=4)", Account: 1, Number: "4" }], { delta: `${BASE}/Ledgers?$deltatoken=${"c".repeat(32)}` }),
    );
    expect((await source(composite).changes(`Ledgers?$deltatoken=${TOKEN}`, { set: "Ledgers" })).changes).toEqual([{ kind: "remove", key: keyOf("1", "4") }]);
  });

  test("the OData 4.0 deleted-entity form (id only)", async () => {
    const script = new Script().then(() => delta([{ "@odata.context": "#Orders/$deletedEntity", id: "Orders(9)" }], { delta: deltaLink(DEFINING, TOKEN) }));
    const result = await source(script).changes(link, options);
    expect(result.changes).toEqual([{ kind: "remove", key: keyOf("9") }]);
  });

  test("reasons on tombstones are kept when a service sends them; an empty @removed has none", async () => {
    const script = new Script().then(() =>
      delta(
        [
          { "@removed": { reason: "deleted" }, "@id": "Orders(1)" },
          { "@odata.removed": { reason: "changed" }, "@odata.id": "Orders(2)" },
          { "@removed": { reason: "other" }, "@id": "Orders(3)" },
          gone("Orders(4)"),
        ],
        { delta: deltaLink(DEFINING, TOKEN) },
      ),
    );
    const result = await source(script).changes(link, options);
    expect(result.changes).toEqual([
      { kind: "remove", key: keyOf("1"), reason: "deleted" },
      { kind: "remove", key: keyOf("2"), reason: "changed" },
      { kind: "remove", key: keyOf("3") },
      { kind: "remove", key: keyOf("4") },
    ]);
  });

  test("a tombstone may carry key properties instead of an @id", async () => {
    const script = new Script().then(() => delta([{ id: 6, "@removed": { reason: "deleted" } }], { delta: deltaLink(DEFINING, TOKEN) }));
    expect((await source(script).changes(link, options)).changes).toEqual([{ kind: "remove", key: keyOf("6"), reason: "deleted" }]);
  });

  test("canonical composite ids with Int64 keys match the row's projected keys", async () => {
    const ledgerLink = `Ledgers?$deltatoken=${TOKEN}`;
    const script = new Script().then(() =>
      delta(
        [
          { Account: 1, Number: "9007199254740993", Name: "x" },
          { "@removed": {}, "@id": `${BASE}/Ledgers(Account=1,Number=9007199254740993)` },
          { "@removed": {}, "@id": `${BASE}/Ledgers(Number='a''b',Account=2)` },
        ],
        { delta: `${BASE}/Ledgers?$deltatoken=${"c".repeat(32)}` },
      ),
    );
    const result = await source(script).changes(ledgerLink, { set: "Ledgers" });
    const [up, down] = result.changes;
    expect(up?.kind === "upsert" && up.row.key).toBe(keyOf("1", "9007199254740993"));
    expect(down).toEqual({ kind: "remove", key: keyOf("1", "9007199254740993") });
    expect(result.changes[2]).toEqual({ kind: "remove", key: keyOf("2", "a'b") });
  });

  test("an empty final page still carries the successor", async () => {
    const script = new Script().then(() => delta([], { delta: deltaLink(DEFINING, "f".repeat(32)) }));
    expect((await source(script).changes(link, options)).changes).toEqual([]);
  });

  test("follows next links and refuses a successor that is not on the final page", async () => {
    const ok = new Script().then(
      () => delta([order(1, 1)], { next: nextLink(DEFINING, 1) }),
      () => delta([gone("Orders(1)")], { delta: deltaLink(DEFINING, "a".repeat(32)) }),
    );
    expect((await source(ok).changes(link, options)).changes).toHaveLength(2);

    const both = new Script().then(() => json({ value: [], "@odata.nextLink": nextLink(DEFINING, 1), "@odata.deltaLink": deltaLink(DEFINING, TOKEN) }));
    await expect(source(both).changes(link, options)).rejects.toMatchObject({ reason: "successor" });

    const missing = new Script().then(() => json({ value: [] }));
    await expect(source(missing).changes(link, options)).rejects.toMatchObject({ reason: "successor" });
  });

  test("an entry with no identity at all is a protocol error", async () => {
    const script = new Script().then(() => delta([{ amount: 3 }], { delta: deltaLink(DEFINING, TOKEN) }));
    await expect(source(script).changes(link, options)).rejects.toBeInstanceOf(TrackingProtocolError);
  });

  test("410 is a DeltaExpiredError that remembers where the full read lives, service-relative", async () => {
    const script = new Script().then(() => error(410, "DeltaTokenInvalidated", { location: `${BASE}/${DEFINING}` }));
    const e = await source(script).changes(link, options).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(DeltaExpiredError);
    expect(e).toMatchObject({ status: 410, code: "DeltaTokenInvalidated", location: DEFINING });
  });

  test("a 410 without Location has none, as the service sends it when it doesn't know the original query", async () => {
    const script = new Script().then(() => error(410, "DeltaTokenInvalidated"));
    const e = await source(script).changes(link, options).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(DeltaExpiredError);
    expect((e as DeltaExpiredError).location).toBeUndefined();
  });

  test("a Location outside the service boundary is dropped, still a DeltaExpiredError", async () => {
    for (const location of ["https://evil.example/odata/Orders", "//evil.example/Orders", "/other/Orders", `${BASE}/../secret`, "http://example.com:81/odata/Orders"]) {
      const script = new Script().then(() => error(410, "DeltaTokenInvalidated", { location }));
      const e = await source(script).changes(link, options).catch((x: unknown) => x);
      expect(e).toBeInstanceOf(DeltaExpiredError);
      expect((e as DeltaExpiredError).location).toBeUndefined();
    }
  });

  test("429 and 503 carry Retry-After", async () => {
    const throttled = new Script().then(() => error(429, "ChangeTrackingLimited", { "retry-after": "1" }));
    const e = await source(throttled).changes(link, options).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(RetryLaterError);
    expect(e).toMatchObject({ status: 429, retryAfterMs: 1000 });

    const busy = new Script().then(() => error(503, "ServiceBusy", { "retry-after": "7" }));
    expect(await source(busy).changes(link, options).catch((x: unknown) => x)).toMatchObject({ status: 503, retryAfterMs: 7000 });

    const bare = new Script().then(() => error(503, "ServiceBusy"));
    expect(await source(bare).changes(link, options).catch((x: unknown) => x)).toMatchObject({ retryAfterMs: undefined });
  });

  test("other statuses stay ordinary ODataErrors", async () => {
    const script = new Script().then(() => error(403, "Forbidden"));
    expect(await source(script).changes(link, options).catch((x: unknown) => x)).toMatchObject({ name: "ODataError", status: 403 });
  });

  test("the delta link given must itself pass the boundary", async () => {
    const script = new Script();
    await expect(source(script).changes("https://evil.example/odata/Orders?$deltatoken=x", options)).rejects.toBeInstanceOf(LinkBoundaryError);
    expect(script.requests).toHaveLength(0);
  });
});

test("Retry-After accepts seconds and HTTP dates", () => {
  expect(parseRetryAfter("2")).toBe(2000);
  expect(parseRetryAfter("Wed, 21 Oct 2015 07:28:05 GMT", Date.parse("Wed, 21 Oct 2015 07:28:00 GMT"))).toBe(5000);
  expect(parseRetryAfter("Wed, 21 Oct 2015 07:28:05 GMT", Date.parse("Thu, 22 Oct 2015 07:28:00 GMT"))).toBe(0);
  expect(parseRetryAfter("soon")).toBeUndefined();
  expect(parseRetryAfter(undefined)).toBeUndefined();
});
