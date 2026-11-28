import { describe, expect, test } from "bun:test";
import { DataContext } from "../src/context.ts";
import { ODataSource } from "../src/odata/source.ts";
import type { TrackedQueryDefinition, TrackOptions } from "../src/tracked/tracked-query.ts";
import { BASE, TOKEN, delta, deltaLink, error, gate, gone, json, nextLink, order, page, refused as refusedPage, REFUSED_MESSAGE, schema, Script, tick } from "./fixtures/tracked-service.ts";

const definition: TrackedQueryDefinition = {
  set: "Orders",
  filter: { op: "ge", field: "amount", value: 10 },
  select: ["id", "amount"],
  sort: [{ field: "amount", descending: true }],
};
const token = (c: string) => c.repeat(32);

function setup(script: Script) {
  const ctx = new DataContext(new ODataSource(schema, script.transport, { serviceRoot: BASE }));
  const waits: number[] = [];
  const options = (extra: TrackOptions = {}): TrackOptions => ({
    wait: async (ms) => {
      waits.push(ms);
    },
    ...extra,
  });
  return { ctx, waits, options };
}

/** A baseline of orders 1, 2, 7 whose defining URL is `url`; resolves the delta link of `successor`. */
const baseline = (rows: unknown[] = [order(1, 10), order(2, 20), order(7, 70)], successor = token("a")) => (r: { url: string }) =>
  page(rows, { delta: deltaLink(r.url, successor) });
const ids = (t: { records: { value: readonly { entity: Record<string, unknown> }[] } }) => t.records.value.map((r) => r.entity.id);

describe("the first read", () => {
  test("publishes rows in the explicit client sort, whatever order the service sent", async () => {
    const script = new Script().then(baseline([order(1, 10), order(7, 70), order(2, 20)]));
    const { ctx, options } = setup(script);
    const tracked = await ctx.track(definition, options());
    expect(tracked.mode).toBe("tracked");
    expect(tracked.refusal).toBeUndefined();
    expect(tracked.status.value).toBe("current");
    expect(ids(tracked)).toEqual([7, 2, 1]);
    expect(script.requests[0]?.headers?.prefer).toBe("odata.track-changes");
  });

  test("key order is the default, and the key is always read", async () => {
    const script = new Script().then(baseline([order(7, 70), order(1, 10)]));
    const { ctx, options } = setup(script);
    const tracked = await ctx.track({ set: "Orders", select: ["amount"] }, options());
    expect(decodeURIComponent(script.urls[0]!)).toContain("$select=amount,id");
    expect(ids(tracked)).toEqual([1, 7]);
  });

  test("rows keep their projection and visibility metadata, and the store is never written", async () => {
    const hiddenRow = { "@AsterData.Hidden": ["amount"], id: 3, amount: null, "@odata.etag": 'W/"3"' };
    const script = new Script().then(baseline([hiddenRow, order(4, 40)]));
    const { ctx, options } = setup(script);
    const changes: unknown[] = [];
    ctx.store.subscribe((c) => changes.push(c));
    const tracked = await ctx.track(definition, options());
    const [four, three] = tracked.records.value;
    expect(four?.known).toEqual(new Set(["id", "amount"]));
    expect(three?.hidden).toEqual(new Set(["amount"]));
    expect(three?.known).toEqual(new Set(["id"]));
    expect(three?.etag).toBe('W/"3"');
    expect(changes).toEqual([]);
    expect(ctx.store.get("Orders", JSON.stringify([3]))).toBeUndefined();
  });

  test("aborting during the initial load rejects, publishes nothing and leaves nothing owned", async () => {
    const hold = gate<void>();
    const script = new Script().then(async (r) => {
      await hold.promise;
      return baseline()(r);
    });
    const { ctx, options } = setup(script);
    const controller = new AbortController();
    const pending = ctx.track(definition, options({ signal: controller.signal }));
    await tick();
    expect(ctx.liveTracked).toBe(1);
    controller.abort(new Error("stop"));
    hold.resolve();
    await expect(pending).rejects.toThrow("stop");
    expect(ctx.liveTracked).toBe(0);
  });

  test("an already-aborted signal never reaches the service", async () => {
    const script = new Script();
    const { ctx, options } = setup(script);
    const controller = new AbortController();
    controller.abort(new Error("no"));
    await expect(ctx.track(definition, options({ signal: controller.signal }))).rejects.toThrow("no");
    expect(script.requests).toHaveLength(0);
  });

  test("a definition the protocol cannot track is refused before any request", async () => {
    const script = new Script();
    const { ctx, options } = setup(script);
    await expect(ctx.track({ set: "Orders", select: ["id"], sort: [{ field: "amount" }] }, options())).rejects.toThrow(/not selected/);
    await expect(ctx.track({ set: "Orders", select: ["nope"] }, options())).rejects.toThrow(/not a property/);
    await expect(ctx.track({ set: "Orders", filter: { op: "ge", field: "amount", value: { relative: "today" } } }, options())).rejects.toThrow(/relative/);
    expect(script.requests).toHaveLength(0);
  });
});

describe("refresh", () => {
  test("applies upserts and tombstones as one commit and reports reasons", async () => {
    const script = new Script().then(baseline(), (r) =>
      delta(
        [order(1, 15), gone("Orders(2)"), order(9, 90), { "@removed": { reason: "changed" }, "@id": "Orders(7)" }],
        { delta: deltaLink("Orders", token("b")) },
      ),
    );
    const { ctx, options } = setup(script);
    const tracked = await ctx.track(definition, options());
    const seen: (readonly unknown[])[] = [];
    // Observers see only whole states.
    const stop = tracked.records.subscribe((rows) => seen.push(rows.map((r) => r.entity.id)));
    seen.length = 0;
    const result = await tracked.refresh();
    stop();
    expect(script.urls[1]).toBe(`Orders?$filter=amount%20ge%2010&$orderby=amount%20desc%2Cid&$select=id%2Camount&$deltatoken=${token("a")}`);
    expect(ids(tracked)).toEqual([9, 1]);
    expect(seen).toEqual([[9, 1]]);
    expect(result).toMatchObject({ upserted: 2, rebaselined: false });
    expect(result.removed).toEqual([{ key: JSON.stringify(["2"]) }, { key: JSON.stringify(["7"]), reason: "changed" }]);
  });

  test("the checkpoint advances only with the rows: a failed second page changes nothing, and the next try starts from the same link", async () => {
    const script = new Script().then(
      baseline(),
      () => delta([order(1, 99)], { next: nextLink("Orders", 1) }),
      () => error(500, "Boom"),
      (r) => delta([], { delta: deltaLink("Orders", token("c")) }),
    );
    const { ctx, options } = setup(script);
    const tracked = await ctx.track(definition, options());
    await expect(tracked.refresh()).rejects.toMatchObject({ status: 500 });
    expect(tracked.status.value).toBe("error");
    expect(ids(tracked)).toEqual([7, 2, 1]);
    expect(tracked.records.value[2]?.entity.amount).toBe(10);
    await tracked.refresh();
    expect(script.urls[3]).toBe(script.urls[1]);
    expect(tracked.status.value).toBe("current");
    expect(tracked.error.value).toBeUndefined();
  });

  test("overlapping calls share the running refresh", async () => {
    const hold = gate<void>();
    const script = new Script().then(baseline(), async () => {
      await hold.promise;
      return delta([order(5, 50)], { delta: deltaLink("Orders", token("b")) });
    });
    const { ctx, options } = setup(script);
    const tracked = await ctx.track(definition, options());
    const first = tracked.refresh();
    const second = tracked.refresh();
    expect(second).toBe(first);
    expect(tracked.status.value).toBe("refreshing");
    hold.resolve();
    await first;
    expect(script.requests).toHaveLength(2);
    expect(ids(tracked)).toEqual([7, 5, 2, 1]);
    // After it settles a new call starts a new sequence.
    script.then(() => delta([], { delta: deltaLink("Orders", token("c")) }));
    const third = tracked.refresh();
    expect(third).not.toBe(first);
    await third;
  });

  test("429 keeps the checkpoint, waits as long as Retry-After says, and a call during the wait returns the running refresh", async () => {
    const release = gate<void>();
    const script = new Script().then(
      baseline(),
      () => error(429, "ChangeTrackingLimited", { "retry-after": "3" }),
      () => error(503, "ServiceBusy", { "retry-after": "1" }),
      () => delta([order(4, 40)], { delta: deltaLink("Orders", token("b")) }),
    );
    const { ctx } = setup(script);
    const waits: number[] = [];
    const tracked = await ctx.track(definition, {
      wait: async (ms) => {
        waits.push(ms);
        await release.promise;
      },
    });
    const first = tracked.refresh();
    await tick(20);
    expect(waits).toEqual([3000]);
    expect(tracked.refresh()).toBe(first);
    expect(ids(tracked)).toEqual([7, 2, 1]);
    expect(tracked.status.value).toBe("refreshing");
    release.resolve();
    await first;
    expect(waits).toEqual([3000, 1000]);
    // Every retry came from the same checkpoint.
    expect(script.urls[1]).toBe(script.urls[2]);
    expect(script.urls[2]).toBe(script.urls[3]);
    expect(ids(tracked)).toEqual([7, 4, 2, 1]);
    expect(script.requests).toHaveLength(4);
  });

  test("a missing Retry-After waits a default, a huge one is capped, and running out of retries is an error that keeps the rows", async () => {
    const script = new Script().then(
      baseline(),
      () => error(503, "ServiceBusy"),
      () => error(429, "ChangeTrackingLimited", { "retry-after": "86400" }),
      () => error(429, "ChangeTrackingLimited", { "retry-after": "1" }),
      () => delta([], { delta: deltaLink("Orders", token("b")) }),
    );
    const { ctx, waits, options } = setup(script);
    const tracked = await ctx.track(definition, options({ retries: 2 }));
    await expect(tracked.refresh()).rejects.toMatchObject({ status: 429 });
    expect(waits).toEqual([1000, 60_000]);
    expect(tracked.status.value).toBe("error");
    expect(ids(tracked)).toEqual([7, 2, 1]);
    await tracked.refresh();
    expect(tracked.status.value).toBe("current");
    expect(script.urls[4]).toBe(script.urls[1]);
  });

  test("a non-authorisation failure keeps rows and checkpoint", async () => {
    const script = new Script().then(baseline(), () => {
      throw new TypeError("network down");
    }, () => delta([], { delta: deltaLink("Orders", token("b")) }));
    const { ctx, options } = setup(script);
    const tracked = await ctx.track(definition, options());
    await expect(tracked.refresh()).rejects.toThrow("network down");
    expect(tracked.status.value).toBe("error");
    expect(ids(tracked)).toEqual([7, 2, 1]);
    await tracked.refresh();
    expect(tracked.status.value).toBe("current");
  });
});

describe("410 Gone", () => {
  test("stops presenting rows at once and rebaselines from the saved defining query, not from a link", async () => {
    const hold = gate<void>();
    const script = new Script().then(
      baseline(),
      () => error(410, "DeltaTokenInvalidated", { location: `${BASE}/Orders?$filter=evil` }),
      // Even a Location inside the boundary is not the baseline: the saved query is.
      async (r) => {
        await hold.promise;
        return baseline([order(3, 30)], token("d"))(r);
      },
      () => delta([], { delta: deltaLink("Orders", token("e")) }),
    );
    const { ctx, options } = setup(script);
    const tracked = await ctx.track(definition, options());
    const refresh = tracked.refresh();
    await tick(20);
    expect(tracked.records.value).toEqual([]);
    expect(tracked.status.value).toBe("rebaselining");
    hold.resolve();
    const result = await refresh;
    expect(result.rebaselined).toBe(true);
    expect(script.urls[2]).toBe(script.urls[0]);
    expect(ids(tracked)).toEqual([3]);
    expect(tracked.status.value).toBe("current");
    // The new checkpoint is the one from the new baseline.
    await tracked.refresh();
    expect(script.urls[3]).toContain(token("d"));
  });

  test("mid-sequence 410 discards what was staged", async () => {
    const script = new Script().then(
      baseline(),
      () => delta([order(1, 99), gone("Orders(2)")], { next: nextLink("Orders", 1) }),
      () => error(410, "DeltaTokenInvalidated"),
      baseline([order(8, 80)], token("d")),
    );
    const { ctx, options } = setup(script);
    const tracked = await ctx.track(definition, options());
    await tracked.refresh();
    expect(ids(tracked)).toEqual([8]);
    expect(tracked.records.value[0]?.entity.amount).toBe(80);
  });

  test("a 410 on the rebaseline itself is an error with no rows", async () => {
    const script = new Script().then(baseline(), () => error(410, "Gone"), () => error(410, "Gone"));
    const { ctx, options } = setup(script);
    const tracked = await ctx.track(definition, options());
    await expect(tracked.refresh()).rejects.toMatchObject({ status: 410 });
    expect(tracked.records.value).toEqual([]);
    expect(tracked.status.value).toBe("error");
  });
});

describe("authorisation", () => {
  for (const status of [401, 403]) {
    test(`${status} clears rows and checkpoint and shows an error`, async () => {
      const script = new Script().then(baseline(), () => error(status, "Denied"), baseline([order(5, 50)], token("d")));
      const { ctx, options } = setup(script);
      const tracked = await ctx.track(definition, options());
      await expect(tracked.refresh()).rejects.toMatchObject({ status });
      expect(tracked.records.value).toEqual([]);
      expect(tracked.status.value).toBe("error");
      // With no checkpoint, the next refresh is a fresh authorised read.
      await tracked.refresh();
      expect(script.urls[2]).toBe(script.urls[0]);
      expect(ids(tracked)).toEqual([5]);
    });
  }
});

describe("refusal", () => {
  const refused = (rows: unknown[], code?: string) => () => refusedPage(rows, code);

  test("resolves in snapshot mode with the reason, and refresh reads in full again", async () => {
    const script = new Script().then(refused([order(1, 10), order(2, 20)]), refused([order(2, 25)]));
    const { ctx, options } = setup(script);
    const tracked = await ctx.track(definition, options());
    expect(tracked.mode).toBe("snapshot");
    expect(tracked.refusal).toEqual({ message: REFUSED_MESSAGE });
    expect(tracked.status.value).toBe("current");
    expect(ids(tracked)).toEqual([2, 1]);
    const result = await tracked.refresh();
    expect(script.urls[1]).toBe(script.urls[0]);
    expect(ids(tracked)).toEqual([2]);
    expect(result).toMatchObject({ rebaselined: true });
    expect(result.removed).toEqual([{ key: JSON.stringify(["1"]) }]);
  });

  test("the code is exposed beside the sentence, and a code from a newer service passes through", async () => {
    for (const code of ["setNotTracked", "formatNotSupported", "unavailable", "queryNotTrackable", "somethingNew"]) {
      const script = new Script().then(refused([order(1, 10)], code));
      const { ctx, options } = setup(script);
      const tracked = await ctx.track(definition, options());
      expect(tracked.mode).toBe("snapshot");
      expect(tracked.refusal).toEqual({ message: REFUSED_MESSAGE, code });
    }
  });

  test("a snapshot becomes tracked once the service agrees", async () => {
    const script = new Script().then(refused([order(1, 10)]), baseline([order(1, 10)]));
    const { ctx, options } = setup(script);
    const tracked = await ctx.track(definition, options());
    await tracked.refresh();
    expect(tracked.mode).toBe("tracked");
    expect(tracked.refusal).toBeUndefined();
  });

  test("the refusal follows the latest read", async () => {
    const script = new Script().then(refused([order(1, 10)], "unavailable"), refused([order(1, 10)], "queryNotTrackable"));
    const { ctx, options } = setup(script);
    const tracked = await ctx.track(definition, options());
    await tracked.refresh();
    expect(tracked.refusal?.code).toBe("queryNotTrackable");
  });
});

describe("disposal and principals", () => {
  test("dispose cancels the request in flight, clears at once and ignores a late answer", async () => {
    const hold = gate<void>();
    let signal: AbortSignal | undefined;
    const script = new Script().then(baseline(), async (r) => {
      signal = r.signal;
      await hold.promise;
      return delta([order(5, 50)], { delta: deltaLink("Orders", token("b")) });
    });
    const { ctx, options } = setup(script);
    const tracked = await ctx.track(definition, options());
    const refresh = tracked.refresh();
    refresh.catch(() => {});
    await tick();
    tracked.dispose();
    expect(signal?.aborted).toBe(true);
    expect(tracked.records.value).toEqual([]);
    expect(ctx.liveTracked).toBe(0);
    hold.resolve();
    await expect(refresh).rejects.toBeDefined();
    expect(tracked.records.value).toEqual([]);
    await expect(tracked.refresh()).rejects.toThrow(/disposed/);
  });

  test("dispose during a Retry-After wait ends the wait", async () => {
    const script = new Script().then(baseline(), () => error(429, "ChangeTrackingLimited", { "retry-after": "30" }));
    const { ctx } = setup(script);
    let waiting: Promise<void> | undefined;
    const tracked = await ctx.track(definition, {
      wait: (_ms, signal) =>
        (waiting = new Promise<void>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }))),
    });
    const refresh = tracked.refresh();
    refresh.catch(() => {});
    await tick(20);
    expect(waiting).toBeDefined();
    tracked.dispose();
    await expect(refresh).rejects.toBeDefined();
    expect(script.requests).toHaveLength(2);
  });

  test("disposing the context cancels and clears every tracked query, including one still loading", async () => {
    const hold = gate<void>();
    const script = new Script().then(baseline(), baseline([order(9, 90)], token("b")), async (r) => {
      await hold.promise;
      return baseline()(r);
    });
    const { ctx, options } = setup(script);
    const a = await ctx.track(definition, options());
    const b = await ctx.track({ set: "Orders" }, options());
    const loading = ctx.track({ set: "Orders", select: ["id"] }, options());
    loading.catch(() => {});
    await tick();
    expect(ctx.liveTracked).toBe(3);
    ctx.dispose();
    expect(a.records.value).toEqual([]);
    expect(b.records.value).toEqual([]);
    expect(ctx.liveTracked).toBe(0);
    hold.resolve();
    await expect(loading).rejects.toBeDefined();
    await expect(ctx.track(definition, options())).rejects.toThrow(/disposed/);
  });

  test("a refresh superseded by disposal publishes nothing even if the transport ignores the abort", async () => {
    const hold = gate<void>();
    const script = new Script().then(async (r) => {
      await hold.promise;
      return baseline()(r);
    });
    const { ctx, options } = setup(script);
    const pending = ctx.track(definition, options());
    pending.catch(() => {});
    await tick();
    ctx.dispose();
    hold.resolve();
    await expect(pending).rejects.toBeDefined();
    expect(ctx.liveTracked).toBe(0);
  });
});
