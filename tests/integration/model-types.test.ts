import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DataContext, parseCsdl } from "@getaster/data";
import { createMockService } from "@getaster/mock";
import { generateTypes } from "../../packages/data/tools/model/types.ts";

const tool = resolve(import.meta.dir, "../../packages/data/tools/aster-model.ts");
const golden = resolve(import.meta.dir, "../../packages/data/test/golden/model-types.metadata.json");
const wasm = await Bun.file(new URL("../../packages/mock/wasm/odata_mock.wasm", import.meta.url)).bytes();

const dirs: string[] = [];
const servers: ReturnType<typeof Bun.serve>[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  for (const server of servers.splice(0)) server.stop(true);
});
const scratch = () => {
  const dir = mkdtempSync(join(tmpdir(), "aster-model-types-"));
  dirs.push(dir);
  return dir;
};
async function cli(...args: string[]) {
  const child = Bun.spawn(["bun", tool, ...args], { stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, exitCode] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  return { stdout, stderr, exitCode };
}

/** One value of each Edm type in the JSON form the service sends (`IEEE754Compatible=true`). */
const samples: Record<string, unknown> = {
  "Edm.String": "text",
  "Edm.Boolean": true,
  "Edm.Byte": 200,
  "Edm.SByte": -5,
  "Edm.Int16": 1200,
  "Edm.Int32": 70000,
  "Edm.Int64": "9007199254740993",
  "Edm.Single": 1.5,
  "Edm.Double": 2.25,
  "Edm.Decimal": "12.50",
  "Edm.Date": "2026-12-03",
  "Edm.TimeOfDay": "10:30:00",
  "Edm.DateTimeOffset": "2026-12-03T10:30:00Z",
  "Edm.Duration": "PT1H",
  "Edm.Guid": "123e4567-e89b-12d3-a456-426614174000",
};

describe("generated types follow the data core's runtime values", () => {
  test("every Edm type is declared as the primitive a DataContext actually hands out", async () => {
    const properties = Object.fromEntries(Object.keys(samples).map((type, i) => [`p${i}`, { $Type: type }]));
    const metadata = {
      $Version: "4.01",
      $EntityContainer: "T.Container",
      T: {
        Row: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, ...properties },
        Container: { $Kind: "EntityContainer", Rows: { $Collection: true, $Type: "T.Row" } },
      },
    };
    const row = { id: 1, ...Object.fromEntries(Object.values(samples).map((value, i) => [`p${i}`, value])) };
    const mock = await createMockService({ metadata, data: { Rows: [row] }, wasm });
    const ctx = await DataContext.connect(mock.transport);
    const rows = ctx.collection({ set: "Rows" }, { pageSize: 5 });
    await rows.ensure(0, 1);
    const entity = rows.recordAt(0)!.entity;
    const declared = generateTypes(parseCsdl(metadata));
    const types = Object.keys(samples);
    for (const [i, type] of types.entries()) {
      const actual = typeof entity[`p${i}`];
      expect(declared, `${type} as ${actual}`).toContain(`  p${i}: ${actual};`);
    }
    // The mock engine has no Edm.Binary property; the data core's table gives it as base64url text.
    expect(generateTypes(parseCsdl({ ...metadata, T: { ...metadata.T, Row: { ...metadata.T.Row, blob: { $Type: "Edm.Binary" } } } }))).toContain("  blob: string;");
    ctx.release(rows);
  });
});

describe("aster-model types", () => {
  test("writes the declarations from a file, and leaves them alone when nothing changed", async () => {
    const out = join(scratch(), "nested", "model.d.ts");
    const first = await cli("types", golden, "--out", out);
    expect(first.exitCode).toBe(0);
    const text = readFileSync(out, "utf8");
    expect(text).toBe(generateTypes(parseCsdl(JSON.parse(readFileSync(golden, "utf8")))));
    const before = statSync(out).mtimeMs;
    await Bun.sleep(15);
    const second = await cli("types", golden, "--out", out);
    expect(second.exitCode).toBe(0);
    expect(second.stdout).toContain("is current");
    expect(statSync(out).mtimeMs).toBe(before);
  });

  test("reads a service URL, with its headers", async () => {
    let authorization = null as string | null;
    const server = Bun.serve({
      port: 0,
      fetch(request) {
        authorization = request.headers.get("authorization");
        return new Response(readFileSync(golden), { headers: { "content-type": "application/json" } });
      },
    });
    servers.push(server);
    const out = join(scratch(), "model.d.ts");
    const result = await cli("types", `http://127.0.0.1:${server.port}/shop`, "--out", out, "--header", "Authorization: Bearer t");
    expect(result.exitCode).toBe(0);
    expect(authorization).toBe("Bearer t");
    expect(readFileSync(out, "utf8")).toContain("export interface Scalars {");
  });

  test("a missing or malformed metadata file exits 1 and writes nothing", async () => {
    const dir = scratch();
    const out = join(dir, "model.d.ts");
    expect((await cli("types", join(dir, "absent.json"), "--out", out)).exitCode).toBe(1);
    const bad = join(dir, "bad.json");
    writeFileSync(bad, JSON.stringify({ $Version: "4.01" }));
    const result = await cli("types", bad, "--out", out);
    expect(result.exitCode).toBe(1);
    expect(statSync(out, { throwIfNoEntry: false })).toBeUndefined();
    expect((await cli("types")).exitCode).toBe(2);
  });
});
