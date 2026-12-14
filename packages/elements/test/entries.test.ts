import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { brotli, entryNames, registeredTags, renderedTags } from "./support/entries.ts";

const fixture: Record<string, { tags: string[]; budget: number }> =
  JSON.parse(readFileSync(new URL("./fixtures/entries.json", import.meta.url), "utf8"));
const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

function exportNames(path: string): string[] {
  const file = new URL(path, import.meta.url).pathname;
  const program = ts.createProgram([file], {
    module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    allowImportingTsExtensions: true, noEmit: true, skipLibCheck: true,
  });
  const checker = program.getTypeChecker();
  return checker.getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile(file)!)!).map(s => s.getName()).sort();
}

describe("control entries", () => {
  test("every entry is recorded, and none shadows an explicit subpath", () => {
    expect(entryNames()).toEqual(Object.keys(fixture).sort());
    const explicit = Object.keys(manifest.exports).filter(k => k !== "./*" && !k.includes("*")).map(k => k.slice(2));
    expect(entryNames().filter(name => explicit.includes(name))).toEqual([]);
  });

  test("the main entry keeps its exports and is the union of the entries", () => {
    const main = exportNames("../src/index.ts");
    expect(main).toEqual(readFileSync(new URL("./fixtures/main-exports.txt", import.meta.url), "utf8").trim().split("\n"));
    const owners = new Map<string, string>();
    for (const name of entryNames()) {
      for (const symbol of exportNames(`../src/entries/${name}.ts`)) {
        expect(owners.get(symbol), `${symbol} is exported by ${owners.get(symbol)} and ${name}`).toBeUndefined();
        owners.set(symbol, name);
        expect(main).toContain(symbol);
      }
    }
  }, 60_000);

  // The recorded tags come from define calls in Chrome (control-entries browser test).
  // Text matching cannot see every registration, so these checks are one-sided.
  for (const name of entryNames()) {
    test(`${name} renders only tags it registers and stays within budget`, async () => {
      const result = await Bun.build({ entrypoints: [new URL(`../src/entries/${name}.ts`, import.meta.url).pathname], target: "browser", minify: true });
      expect(result.success).toBe(true);
      const js = await result.outputs[0]!.text();
      const recorded = fixture[name]!.tags;
      // A tag rendered without being registered stays an unknown element when the subpath is used alone.
      expect(renderedTags(js).filter(tag => !recorded.includes(tag))).toEqual([]);
      expect(registeredTags(js).filter(tag => !recorded.includes(tag))).toEqual([]);
      expect(brotli(js)).toBeLessThanOrEqual(fixture[name]!.budget);
    });
  }
});

test("the reference lists every subpath with its exports", async () => {
  const { entryRows } = await import("./support/entry-table.ts");
  const doc = readFileSync(new URL("../../../docs/reference/elements.md", import.meta.url), "utf8");
  const rows = doc.split("\n").filter(line => line.startsWith("| `@getaster/elements/"));
  expect(rows).toEqual(entryRows());
}, 60_000);
