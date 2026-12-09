import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseCsdl } from "@getaster/data";
import { createMockService, type MockService } from "@getaster/mock";
import { PullError, fetchMetadata, metadataUrl, parseHeaders, pullOnce, reindent, watchMetadata } from "../../packages/data/tools/model/pull.ts";

const tool = resolve(import.meta.dir, "../../packages/data/tools/aster-model.ts");
const fixture = (await Bun.file(new URL("../../fixtures/aster/metadata.json", import.meta.url)).json()) as { AsterDemo: Record<string, unknown> };
const wasm = await Bun.file(new URL("../../packages/mock/wasm/odata_mock.wasm", import.meta.url)).bytes();

/** The demo model with `revision` more entity sets, so each revision is a real model change. */
function model(revision: number): object {
  const copy = structuredClone(fixture) as { AsterDemo: Record<string, any> };
  for (let i = 0; i < revision; i++) {
    copy.AsterDemo[`Extra${i}`] = { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" } };
    copy.AsterDemo.Container[`Extras${i}`] = { $Collection: true, $Type: `AsterDemo.Extra${i}` };
  }
  return copy;
}

const servers: ReturnType<typeof Bun.serve>[] = [];
const dirs: string[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true);
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const scratch = () => {
  const dir = mkdtempSync(join(tmpdir(), "aster-model-pull-"));
  dirs.push(dir);
  return dir;
};

/** The mock's own `$metadata` answer, served over HTTP under `/shop`. */
async function serve(options: { revision?: () => number; etag?: boolean; fail?: () => Response | undefined } = {}) {
  const services = new Map<number, MockService>();
  const seen: { headers: Headers }[] = [];
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      seen.push({ headers: request.headers });
      const failure = options.fail?.();
      if (failure) return failure;
      const revision = options.revision?.() ?? 0;
      let mock = services.get(revision);
      if (!mock) services.set(revision, (mock = await createMockService({ metadata: model(revision), data: {}, wasm })));
      const answer = await mock.transport({ method: "GET", url: "/$metadata", headers: { Accept: request.headers.get("accept") ?? "" } });
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (options.etag) {
        const tag = `"rev-${revision}"`;
        if (request.headers.get("if-none-match") === tag) return new Response(null, { status: 304, headers: { etag: tag } });
        headers.etag = tag;
      }
      return new Response(answer.body, { status: answer.status, headers });
    },
  });
  servers.push(server);
  return { url: `http://127.0.0.1:${server.port}/shop`, seen };
}

/** Async: the test's own server must keep answering while the tool runs. */
async function cli(...args: string[]) {
  const child = Bun.spawn(["bun", tool, ...args], { stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, exitCode] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  return { stdout, stderr, exitCode };
}

describe("aster-model pull", () => {
  test("writes the mock service's metadata as JSON the data core parses, in the order sent", async () => {
    const { url, seen } = await serve();
    const out = join(scratch(), "nested", "metadata.json");
    const result = await cli("pull", url, "--out", out, "--header", "Authorization: Bearer token");
    expect(result.exitCode).toBe(0);
    const written = readFileSync(out, "utf8");
    expect(written.endsWith("\n")).toBe(true);
    expect(parseCsdl(JSON.parse(written)).sets.has("Projects")).toBe(true);
    // Field order is the declaration order the grid shows; pulling must not sort it.
    const fields = (o: unknown) => Object.keys(o as object).filter((k) => !k.startsWith("$"));
    expect(fields(JSON.parse(written).AsterDemo.Project)).toEqual(fields(fixture.AsterDemo.Project));
    expect(seen[0]!.headers.get("accept")).toBe("application/json");
    expect(seen[0]!.headers.get("authorization")).toBe("Bearer token");
    // A second pull of an unchanged model leaves the file alone.
    const before = statSync(out).mtimeMs;
    await Bun.sleep(15);
    expect((await cli("pull", url, "--out", out)).exitCode).toBe(0);
    expect(statSync(out).mtimeMs).toBe(before);
  });

  test("an HTTP error keeps the old file and exits non-zero, with the status and body shown", async () => {
    const { url } = await serve({ fail: () => new Response("model is down", { status: 503 }) });
    const out = join(scratch(), "metadata.json");
    writeFileSync(out, "old\n");
    const result = await cli("pull", url, "--out", out);
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("503");
    expect(result.stderr).toContain("model is down");
    expect(readFileSync(out, "utf8")).toBe("old\n");
  });

  test("a response that is not metadata is a failure, not a replacement", async () => {
    const { url } = await serve({ fail: () => new Response("<html>login</html>", { status: 200 }) });
    const out = join(scratch(), "metadata.json");
    writeFileSync(out, "old\n");
    expect((await cli("pull", url, "--out", out)).exitCode).toBe(1);
    expect(readFileSync(out, "utf8")).toBe("old\n");
  });

  test("an unreachable service keeps the file; --force exits zero", async () => {
    const out = join(scratch(), "metadata.json");
    writeFileSync(out, "old\n");
    const url = "http://127.0.0.1:1/shop";
    expect((await cli("pull", url, "--out", out)).exitCode).toBe(1);
    expect((await cli("pull", url, "--out", out, "--force")).exitCode).toBe(0);
    expect(readFileSync(out, "utf8")).toBe("old\n");
  });

  test("usage errors exit 2", async () => {
    expect((await cli("pull")).exitCode).toBe(2);
    expect((await cli("pull", "http://x", "--header", "nocolon")).exitCode).toBe(2);
    expect((await cli("pull", "http://x", "--interval", "1")).exitCode).toBe(2);
    expect((await cli("frobnicate")).exitCode).toBe(2);
  });

  for (const etag of [false, true]) {
    test(`--watch rewrites once per change${etag ? " (ETag)" : ""}`, async () => {
      let revision = 0;
      const { url, seen } = await serve({ revision: () => revision, etag });
      const out = join(scratch(), "metadata.json");
      const source = { url, headers: {} };
      const first = await pullOnce(source, out);
      expect(first.changed).toBe(true);
      let changes = 0;
      const failures: PullError[] = [];
      const watch = watchMetadata(source, out, 15, { changed: () => changes++, failed: (e) => failures.push(e) }, first.etag);
      try {
        await Bun.sleep(120);
        expect(changes).toBe(0);
        expect(seen.length).toBeGreaterThan(3);
        if (etag) expect(seen.at(-1)!.headers.get("if-none-match")).toBe('"rev-0"');
        for (const next of [1, 2]) {
          revision = next;
          const deadline = Date.now() + 2000;
          while (changes < next && Date.now() < deadline) await Bun.sleep(10);
          await Bun.sleep(100);
          expect(changes).toBe(next);
          expect(parseCsdl(JSON.parse(readFileSync(out, "utf8"))).sets.has(`Extras${next - 1}`)).toBe(true);
        }
        expect(failures).toEqual([]);
      } finally {
        watch.stop();
      }
    });
  }

  test("--watch reports a failed poll once, keeps the file and recovers", async () => {
    let down = false;
    const { url } = await serve({ fail: () => (down ? new Response("down", { status: 502 }) : undefined) });
    const out = join(scratch(), "metadata.json");
    const source = { url, headers: {} };
    await pullOnce(source, out);
    const good = readFileSync(out, "utf8");
    const failures: PullError[] = [];
    let changes = 0;
    const watch = watchMetadata(source, out, 15, { changed: () => changes++, failed: (e) => failures.push(e) });
    try {
      down = true;
      await Bun.sleep(150);
      expect(failures).toHaveLength(1);
      expect(readFileSync(out, "utf8")).toBe(good);
      down = false;
      await Bun.sleep(80);
      expect(changes).toBe(0);
    } finally {
      watch.stop();
    }
  });

  test("the CLI in --watch mode picks up a model change", async () => {
    let revision = 0;
    const { url } = await serve({ revision: () => revision, etag: true });
    const out = join(scratch(), "metadata.json");
    const child = Bun.spawn(["bun", tool, "pull", url, "--out", out, "--watch", "--interval", "20"], { stdout: "pipe", stderr: "pipe" });
    try {
      const wait = async (done: () => boolean) => {
        const deadline = Date.now() + 5000;
        while (!done() && Date.now() < deadline) await Bun.sleep(20);
        expect(done()).toBe(true);
      };
      const sets = () => {
        try {
          return parseCsdl(JSON.parse(readFileSync(out, "utf8"))).sets;
        } catch {
          return new Map();
        }
      };
      await wait(() => sets().has("Projects"));
      revision = 1;
      await wait(() => sets().has("Extras0"));
    } finally {
      child.kill();
      await child.exited;
    }
  });
});

describe("pull helpers", () => {
  test("metadataUrl accepts the root or the document", () => {
    expect(metadataUrl("http://h/shop/")).toBe("http://h/shop/$metadata");
    expect(metadataUrl("http://h/shop/$metadata")).toBe("http://h/shop/$metadata");
  });
  test("metadataUrl keeps a query string out of the path", () => {
    expect(metadataUrl("http://h/odata?tenant=main")).toBe("http://h/odata/$metadata?tenant=main");
    expect(metadataUrl("http://h/odata/$metadata?tenant=main")).toBe("http://h/odata/$metadata?tenant=main");
    expect(() => metadataUrl("not a url")).toThrow(PullError);
  });
  test("fetchMetadata keeps numbers exactly as the service sent them", async () => {
    const metadata = `{"$Version":"4.01","$EntityContainer":"N.C","N":{"T":{"$Kind":"EntityType","$Key":["id"],"id":{"$Type":"Edm.Int64","$DefaultValue":9007199254740993},"x":{"$Type":"Edm.Decimal","$Scale":2,"$DefaultValue":1.10}},"C":{"$Kind":"EntityContainer","Ts":{"$Collection":true,"$Type":"N.T"}}}}`;
    const server = Bun.serve({ port: 0, fetch: () => new Response(metadata, { headers: { "content-type": "application/json" } }) });
    servers.push(server);
    const fetched = await fetchMetadata({ url: `http://127.0.0.1:${server.port}/`, headers: {} });
    expect(fetched!.text).toContain("9007199254740993");
    expect(fetched!.text).toContain("1.10");
    expect(JSON.parse(fetched!.text)).toEqual(JSON.parse(metadata));
    expect(fetched!.text).toBe(`${JSON.stringify(JSON.parse(metadata), null, 2).replace("9007199254740992", "9007199254740993").replace('"$DefaultValue": 1.1', '"$DefaultValue": 1.10')}\n`);
  });
  test("reindent lays JSON out as JSON.stringify does, whatever the input spacing", () => {
    const value = { a: [], b: {}, c: [1, { d: "x, y: {z}", e: "q\"\\ end" }], f: null };
    expect(reindent(JSON.stringify(value))).toBe(JSON.stringify(value, null, 2));
    expect(reindent(JSON.stringify(value, null, "\t"))).toBe(JSON.stringify(value, null, 2));
    expect(reindent(JSON.stringify(fixture))).toBe(JSON.stringify(fixture, null, 2));
  });
  test("parseHeaders splits at the first colon", () => {
    expect(parseHeaders(["X-A: b: c", "Y:z"])).toEqual({ "X-A": "b: c", Y: "z" });
    expect(() => parseHeaders(["nope"])).toThrow(PullError);
  });
  test("fetchMetadata reports a network failure as a PullError", async () => {
    await expect(fetchMetadata({ url: "http://127.0.0.1:1", headers: {} })).rejects.toBeInstanceOf(PullError);
  });
});
