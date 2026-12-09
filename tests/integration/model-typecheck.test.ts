import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseCsdl } from "@getaster/data";
import { generateTypes } from "../../packages/data/tools/model/types.ts";

const root = resolve(import.meta.dir, "../..");
const metadata = await Bun.file(join(root, "packages/data/test/golden/model-types.metadata.json")).json();
const generated = generateTypes(parseCsdl(metadata));

const directory = mkdtempSync(join(tmpdir(), "aster-model-typecheck-"));
afterAll(() => rmSync(directory, { recursive: true, force: true }));

/** A project with the data core mapped to its source, as an application sees the package. */
function project(name: string, files: Record<string, string>): string {
  const dir = join(directory, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        target: "ES2023", module: "ESNext", moduleResolution: "Bundler", lib: ["ES2023", "DOM", "DOM.Iterable"],
        strict: true, noUncheckedIndexedAccess: true, exactOptionalPropertyTypes: true, verbatimModuleSyntax: true,
        skipLibCheck: true, allowImportingTsExtensions: true, noEmit: true, types: [],
        baseUrl: ".", paths: { "@getaster/data": [join(root, "packages/data/src/index.ts")] },
      },
      include: ["*.ts"],
    }),
  );
  for (const [file, text] of Object.entries(files)) writeFileSync(join(dir, file), text);
  return dir;
}

/** Errors by file, from one `tsc` run. */
function compile(dir: string): Map<string, string[]> {
  const result = Bun.spawnSync([join(root, "node_modules/.bin/tsc"), "-p", dir], { stdout: "pipe", stderr: "pipe" });
  const errors = new Map<string, string[]>();
  for (const line of result.stdout.toString().split("\n")) {
    const match = /^(?:.*\/)?([\w.-]+\.ts)\((\d+),\d+\): error (TS\d+)/.exec(line);
    if (match) errors.set(match[1]!, [...(errors.get(match[1]!) ?? []), line]);
    else if (/error TS/.test(line)) errors.set("(project)", [...(errors.get("(project)") ?? []), line]);
  }
  return errors;
}

const header = `import { DataContext, type Collection } from "@getaster/data";\ndeclare const ctx: DataContext;\ndeclare const dynamic: string;\n`;

const valid = `${header}
const orders = ctx.collection({
  set: "Orders",
  orderBy: [{ field: "number", descending: true }],
  select: ["tenant", "number", "customer/id"],
  filter: { op: "and", args: [
    { op: "eq", field: "tenant", value: "north" },
    { op: "in", field: "customerId", values: [1, 2] },
    { op: "any", field: "lines", where: { op: "gt", field: "quantity", value: 1 } },
    { op: "via", field: "customer", where: { op: "eq", field: "id", value: 3 } },
  ] },
}, { pageSize: 10 });
const tenant: string | undefined = orders.items.value[0]?.tenant;
const number: number | undefined = orders.recordAt(0)?.entity.number;
const customerId: number | null | undefined = orders.items.value[0]?.customerId;
// Fields are typed but none is promised: a selection, now or later, decides what loads.
const picked = ctx.collection({ set: "Orders", select: ["number", "customer/id"] });
const pickedNumber: number | undefined = picked.items.value[0]?.number;
const omitted: number | null | undefined = picked.items.value[0]?.customerId;
void [pickedNumber, omitted];
orders.setQuery({ set: "Orders", select: ["number"] });
// A typed collection is still a Collection for everything that takes one.
const plain: Collection = orders;
// Int64 is exact text, a Decimal too, and allowed values are literals.
const scalars = ctx.collection({ set: "Scalars" });
const big: string | undefined = scalars.items.value[0]?.longValue;
const choices = ctx.collection({ set: "Choices" });
const state: "active" | "paused" | "it's \\"quoted\\"" | undefined = choices.items.value[0]?.state;
// A sort key may follow a to-one navigation, as the data core allows.
ctx.collection({ set: "Orders", orderBy: [{ field: "customer/id" }] });
// Escaped names are addressed by their set name.
ctx.collection({ set: "order-archive", orderBy: [{ field: "tenant" }] });
// Unknown sets, computed queries and signals keep the untyped signature.
ctx.collection({ set: "NoSuchSet", orderBy: [{ field: "whatever" }] });
ctx.collection({ set: dynamic, orderBy: [{ field: "whatever" }] });
ctx.collection({ set: "Orders", compute: [{ alias: "total", expression: "1", type: "Edm.Int32" }], orderBy: [{ field: "total" }] });
void [tenant, number, customerId, plain, big, state];
`;

const mistakes: Record<string, string> = {
  "order-by-typo.ts": `${header}\nctx.collection({ set: "Orders", orderBy: [{ field: "numbr" }] });\n`,
  "filter-typo.ts": `${header}\nctx.collection({ set: "Orders", filter: { op: "eq", field: "tenent", value: "x" } });\n`,
  "nested-filter-typo.ts": `${header}\nctx.collection({ set: "Orders", filter: { op: "or", args: [{ op: "not", arg: { op: "contains", field: "tennant", value: "x" } }] } });\n`,
  "select-typo.ts": `${header}\nctx.collection({ set: "Orders", select: ["tenant", "numbr"] });\n`,
  "navigation-typo.ts": `${header}\nctx.collection({ set: "Orders", filter: { op: "any", field: "line", where: { op: "eq", field: "x", value: 1 } } });\n`,
  "navigation-as-field.ts": `${header}\nctx.collection({ set: "Orders", orderBy: [{ field: "customer" }] });\n`,
  "row-typo.ts": `${header}\nconst o = ctx.collection({ set: "Orders" });\nconst x = o.items.value[0]?.tenent;\nvoid x;\n`,
  "record-typo.ts": `${header}\nconst o = ctx.collection({ set: "Orders" });\nconst x = o.recordAt(0)?.entity.numbr;\nvoid x;\n`,
  "projected-row.ts": `${header}\nconst o = ctx.collection({ set: "Orders", select: ["number"] });\nconst x: number | null = o.items.value[0]!.customerId;\nvoid x;\n`,
  "projected-record.ts": `${header}\nconst o = ctx.collection({ set: "Orders", select: ["number"] });\nconst x: number | null = o.recordAt(0)!.entity.customerId;\nvoid x;\n`,
  "to-many-sort-path.ts": `${header}\nctx.collection({ set: "Orders", orderBy: [{ field: "lines/quantity" }] });\n`,
  "sort-path-typo.ts": `${header}\nctx.collection({ set: "Orders", orderBy: [{ field: "customer/nmae" }] });\n`,
  "select-path-typo.ts": `${header}\nctx.collection({ set: "Orders", select: ["customer/nmae"] });\n`,
  "via-to-many.ts": `${header}\nctx.collection({ set: "Orders", filter: { op: "via", field: "lines", where: { op: "eq", field: "x", value: 1 } } });\n`,
  "projected-variable.ts": `${header}\nconst selected: ("number" | "customerId")[] = ["number"];\nconst o = ctx.collection({ set: "Orders", select: selected });\nconst x: number | null = o.items.value[0]!.customerId;\nvoid x;\n`,
  "unselected-row.ts": `${header}\nconst o = ctx.collection({ set: "Orders" });\nconst x: number | null = o.items.value[0]!.customerId;\nvoid x;\n`,
  "selection-union.ts": `${header}\ndeclare const flag: boolean;\nconst selected = flag ? (["number"] as const) : (["customerId"] as const);\nconst o = ctx.collection({ set: "Orders", select: selected });\nconst x: number | null = o.items.value[0]!.customerId;\nvoid x;\n`,
  "row-type.ts": `${header}\nconst o = ctx.collection({ set: "Orders" });\nconst x: string | undefined = o.items.value[0]?.number;\nvoid x;\n`,
};

describe("typed DataContext.collection over a generated model", () => {
  const dir = project("augmented", { "model.ts": generated.replace(/^\/\/.*\n/gm, ""), "valid.ts": valid, ...mistakes });
  const errors = compile(dir);

  test("the generated file and a correct use compile", () => {
    expect(errors.get("model.ts") ?? []).toEqual([]);
    expect(errors.get("valid.ts") ?? []).toEqual([]);
    expect(errors.get("(project)") ?? []).toEqual([]);
    // Nothing outside the deliberate mistakes fails, the data core's own sources included.
    expect([...errors].filter(([file]) => !(file in mistakes))).toEqual([]);
  });

  for (const file of Object.keys(mistakes)) {
    test(`${file.replace(/\.ts$/, "").replaceAll("-", " ")} fails to compile`, () => {
      expect(errors.get(file)?.length ?? 0).toBeGreaterThan(0);
    });
  }
});

describe("a project without a generated model", () => {
  test("compiles as before, with any set name and field name", () => {
    const dir = project("plain", {
      "use.ts": `${header}
const c = ctx.collection({ set: "Orders", orderBy: [{ field: "anything" }], select: ["a", "b/c"], filter: { op: "eq", field: "x", value: 1 } });
const e: Readonly<Record<string, string | number | boolean | null>> | undefined = c.items.value[0];
const same: Collection = c;
const named = ctx.collection({ set: dynamic });
void [e, same, named];
`,
    });
    expect([...compile(dir).entries()]).toEqual([]);
  });
});
