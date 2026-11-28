import { afterEach, describe, expect, test } from "bun:test";
import { DataContext, type ReachabilitySource } from "../src/context.ts";
import { ODataSource } from "../src/odata/source.ts";
import { fetchTransport, NetworkError } from "../src/transport.ts";
import { BASE, error, json, order, page, schema, Script } from "./fixtures/tracked-service.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
const stubFetch = (impl: (url: string, init: RequestInit) => Promise<Response>) => {
  globalThis.fetch = ((url: string, init: RequestInit) => impl(url, init)) as typeof fetch;
};
const request = { method: "GET", url: "Orders" } as const;
const untilAborted = (_: string, init: RequestInit) =>
  new Promise<Response>((_resolve, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason)));

describe("fetchTransport failures", () => {
  test("a rejected fetch becomes a NetworkError that keeps the cause", async () => {
    const cause = new TypeError("Failed to fetch");
    stubFetch(async () => {
      throw cause;
    });
    const e = await fetchTransport(BASE)(request).catch((x) => x);
    expect(e).toBeInstanceOf(NetworkError);
    expect(e.reason).toBe("unreachable");
    expect(e.cause).toBe(cause);
    expect(e.name).toBe("NetworkError");
  });

  test("a failure while reading the body is a NetworkError", async () => {
    stubFetch(async () => ({ status: 200, headers: new Headers(), text: () => Promise.reject(new TypeError("terminated")) }) as Response);
    expect(await fetchTransport(BASE)(request).catch((x) => x)).toBeInstanceOf(NetworkError);
  });

  test("an HTTP error response is a response, not a NetworkError", async () => {
    stubFetch(async () => new Response("{}", { status: 500 }));
    expect((await fetchTransport(BASE)(request)).status).toBe(500);
  });

  test("an abort through the request signal stays an abort", async () => {
    stubFetch(untilAborted);
    const controller = new AbortController();
    const pending = fetchTransport(BASE)({ ...request, signal: controller.signal }).catch((x) => x);
    controller.abort();
    const e = await pending;
    expect(e).not.toBeInstanceOf(NetworkError);
    expect(e.name).toBe("AbortError");
  });

  test("an abort through the init signal stays an abort, even with a timeout set", async () => {
    stubFetch(untilAborted);
    const controller = new AbortController();
    const pending = fetchTransport(BASE, { signal: controller.signal }, { timeout: 10_000 })(request).catch((x) => x);
    controller.abort(new Error("stop"));
    const e = await pending;
    expect(e).not.toBeInstanceOf(NetworkError);
    expect(e.message).toBe("stop");
  });

  test("the timeout raises a NetworkError of reason timeout", async () => {
    stubFetch(untilAborted);
    const e = await fetchTransport(BASE, undefined, { timeout: 5 })(request).catch((x) => x);
    expect(e).toBeInstanceOf(NetworkError);
    expect(e.reason).toBe("timeout");
  });

  test("a response inside the timeout is returned", async () => {
    stubFetch(async () => new Response("ok"));
    expect((await fetchTransport(BASE, undefined, { timeout: 1000 })(request)).body).toBe("ok");
  });
});

/** A host's network feed the test drives by hand. */
function feed() {
  const listeners = new Set<(s: "online" | "offline") => void>();
  const source: ReachabilitySource = {
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  return { source, emit: (s: "online" | "offline") => listeners.forEach((l) => l(s)), listeners };
}
const unreachable = (): never => {
  throw new NetworkError("unreachable");
};
const ctxOf = (script: Script, extra: { reachabilitySource?: ReachabilitySource } = {}) =>
  new DataContext(new ODataSource(schema, script.transport, { serviceRoot: BASE }), extra);
const read = (ctx: DataContext) => ctx.source.query({ set: "Orders" }).catch(() => undefined);

describe("DataContext.reachability", () => {
  test("starts unknown", () => {
    expect(ctxOf(new Script()).reachability.value).toBe("unknown");
  });

  test("a NetworkError sets unreachable and the next answer sets reachable", async () => {
    const ctx = ctxOf(new Script().then(unreachable, () => page([order(1, 5)], undefined)));
    await expect(ctx.source.query({ set: "Orders" })).rejects.toBeInstanceOf(NetworkError);
    expect(ctx.reachability.value).toBe("unreachable");
    await read(ctx);
    expect(ctx.reachability.value).toBe("reachable");
  });

  test("HTTP errors, including auth errors, are reachable", async () => {
    for (const status of [401, 403, 404, 500, 503]) {
      const ctx = ctxOf(new Script().then(unreachable, () => error(status, "x")));
      await read(ctx);
      expect(ctx.reachability.value).toBe("unreachable");
      await read(ctx);
      expect(ctx.reachability.value).toBe("reachable");
    }
  });

  test("an abort leaves it alone", async () => {
    const ctx = ctxOf(
      new Script().then(() => {
        throw new DOMException("aborted", "AbortError");
      }),
    );
    await read(ctx);
    expect(ctx.reachability.value).toBe("unknown");
  });

  test("tracked reads report too", async () => {
    const ctx = ctxOf(new Script().then(unreachable));
    await expect(ctx.track({ set: "Orders" }, { retries: 0 })).rejects.toBeInstanceOf(NetworkError);
    expect(ctx.reachability.value).toBe("unreachable");
  });

  test("an injected offline is unreachable and online is unknown until a request answers", async () => {
    const network = feed();
    const ctx = ctxOf(new Script().then(() => page([], undefined)), { reachabilitySource: network.source });
    network.emit("offline");
    expect(ctx.reachability.value).toBe("unreachable");
    network.emit("online");
    expect(ctx.reachability.value).toBe("unknown");
    await read(ctx);
    expect(ctx.reachability.value).toBe("reachable");
  });

  test("dispose unsubscribes from the source and the service", async () => {
    const network = feed();
    const ctx = ctxOf(new Script().then(() => page([], undefined)), { reachabilitySource: network.source });
    ctx.dispose();
    expect(network.listeners.size).toBe(0);
    network.emit("offline");
    expect(ctx.reachability.value).toBe("unknown");
    await read(ctx);
    expect(ctx.reachability.value).toBe("unknown");
  });
});

describe("observers never change a request's result", () => {
  const reported: unknown[] = [];
  const realReport = globalThis.reportError;
  afterEach(() => {
    globalThis.reportError = realReport;
    reported.length = 0;
  });
  const capture = () => {
    globalThis.reportError = (e: unknown) => void reported.push(e);
  };
  const boom = new Error("observer failed");

  test("a throwing observer leaves a successful create resolved, and the others still hear it", async () => {
    capture();
    const source = new ODataSource(schema, new Script().then(() => json({ id: 7, amount: 1 }, 201)).transport, { serviceRoot: BASE });
    const heard: string[] = [];
    source.observe(() => {
      throw boom;
    });
    source.observe((o) => void heard.push(o));
    const created = await source.create("Orders", { id: 7, amount: 1 });
    expect(created.entity.id).toBe(7);
    expect(heard).toEqual(["answered"]);
    expect(reported).toEqual([boom]);
  });

  test("a throwing observer leaves the original NetworkError", async () => {
    capture();
    const source = new ODataSource(schema, new Script().then(unreachable).transport, { serviceRoot: BASE });
    source.observe(() => {
      throw boom;
    });
    await expect(source.query({ set: "Orders" })).rejects.toBeInstanceOf(NetworkError);
    expect(reported).toEqual([boom]);
  });

  test("an effect on reachability that throws does not fail the create", async () => {
    capture();
    const ctx = ctxOf(new Script().then(() => json({ id: 8, amount: 2 }, 201)));
    const { effect } = await import("@preact/signals-core");
    const stop = effect(() => {
      if (ctx.reachability.value === "reachable") throw boom;
    });
    await expect(ctx.source.create("Orders", { id: 8, amount: 2 })).resolves.toBeDefined();
    stop();
  });
});
