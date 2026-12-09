import { describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { parseCsdl } from "../src/schema/csdl.ts";
import { generateTypes } from "../tools/model/types.ts";

const metadata = await Bun.file(new URL("./golden/model-types.metadata.json", import.meta.url)).json();
const goldenPath = new URL("./golden/model-types.golden.txt", import.meta.url);
const output = generateTypes(parseCsdl(metadata));

/** The text of one interface's body. */
function body(name: string): string {
  const match = new RegExp(`export interface ${name} \\{\\n([\\s\\S]*?)\\n\\}\\n`).exec(output);
  if (!match) throw new Error(`no interface ${name}`);
  return match[1]!;
}

describe("aster-model types", () => {
  test("matches the golden file", async () => {
    if (process.env.UPDATE_GOLDEN) writeFileSync(goldenPath, output);
    expect(output).toBe(await Bun.file(goldenPath).text());
  });

  test("is identical on a second run, and on metadata parsed from re-serialised JSON", () => {
    expect(generateTypes(parseCsdl(metadata))).toBe(output);
    expect(generateTypes(parseCsdl(JSON.parse(JSON.stringify(metadata))))).toBe(output);
  });

  test("does not depend on the order types are declared in", () => {
    const shuffled = structuredClone(metadata) as { Shop: Record<string, unknown> };
    const entries = Object.entries(shuffled.Shop).reverse();
    shuffled.Shop = Object.fromEntries(entries);
    expect(generateTypes(parseCsdl(shuffled))).toBe(output);
  });

  test("maps every Edm type to what the data core holds", () => {
    const scalars = body("Scalars");
    for (const line of [
      "readonly id: number;", "text: string;", "flag: boolean;", "byteValue: number;", "sbyteValue: number;",
      "shortValue: number;", "intValue: number;", "longValue: string;", "singleValue: number;", "doubleValue: number;",
      "money: string;", "day: string;", "clock: string;", "stamp: string;", "elapsed: string;", "guid: string;", "blob: string;",
    ]) expect(scalars).toContain(`  ${line}\n`.replace(/\n$/, ""));
  });

  test("nullable fields are T | null", () => {
    const nullables = body("Nullables");
    expect(nullables).toContain("  id: number;");
    for (const line of ["text: string | null;", "count: number | null;", "total: string | null;", "price: string | null;", "flag: boolean | null;"]) {
      expect(nullables).toContain(`  ${line}`);
    }
  });

  test("computed and immutable fields are readonly, others are not", () => {
    const flags = body("Flags");
    expect(flags).toContain("  readonly id: number;");
    expect(flags).toContain("  readonly created: string | null;");
    expect(flags).toContain("  readonly code: string;");
    expect(flags).toContain("  plain: string;");
  });

  test("allowed values become literal unions of the field's own kind", () => {
    const choices = body("Choices");
    expect(choices).toContain(`  state: "active" | "paused" | "it's \\"quoted\\"";`);
    expect(choices).toContain("  rank: 1 | 2 | 3 | null;");
    expect(choices).toContain(`  tier: "10" | "20";`);
  });

  test("navigations are optional, typed by their target, and owned collections are arrays", () => {
    const order = body("Order");
    expect(order).toContain("  readonly customer?: Shop_Customer | null;");
    expect(order).toContain("  readonly lines?: readonly Line[];");
  });

  test("keys are documented, composite included", () => {
    expect(output).toContain(" * Key: `tenant`, `number`.");
    expect(output).toContain("/** Key: `id`. */");
  });

  test("names that are not identifiers or are reserved are escaped", () => {
    expect(output).toContain("export interface class_ {");
    expect(output).toContain("export interface string_ {");
    const reserved = body("class_");
    expect(reserved).toContain("  default: string;");
    expect(reserved).toContain(`  "a-b": string;`);
    expect(reserved).toContain(`  "0day": number;`);
    expect(reserved).toContain(`  "with space": string | null;`);
    expect(reserved).toContain(`  "quote\\"d": string;`);
    expect(output).toContain(`    "order-archive": Order;`);
    expect(output).toContain("    Classes: class_;");
  });

  test("two namespaces sharing a type name are qualified", () => {
    expect(output).toContain("export interface Other_Customer {");
    expect(output).toContain("export interface Shop_Customer {");
    expect(output).toContain("    Customers: Shop_Customer;");
  });

  test("titles and long descriptions become TSDoc, and cannot close the comment early", () => {
    expect(output).toContain("/**\n * One property of every Edm type\n *\n * Key: `id`.\n */");
    expect(output).toContain("   * Text\n   *\n   * Free text.\n   * Second line, with a *\\/ in it.\n   */");
    expect(output).toContain("/** Who ordered */");
  });

  test("the set map augments AsterEntitySets, sorted by set name", () => {
    const map = /declare module "@getaster\/data" \{\n  interface AsterEntitySets \{\n([\s\S]*)  \}\n\}\n$/.exec(output)![1]!;
    const names = [...map.matchAll(/^ {4}("?[^:"]+"?|"[^"]+"): /gm)].map((m) => m[1]!.replace(/"/g, ""));
    expect(names).toEqual([...names].sort());
    expect(names).toContain("Scalars");
  });

  test("a schema with no sets still produces a valid augmentation", () => {
    const empty = { $Version: "4.01", $EntityContainer: "E.Container", E: { Container: { $Kind: "EntityContainer" } } };
    expect(generateTypes(parseCsdl(empty))).toContain("interface AsterEntitySets {\n  }");
  });
});
