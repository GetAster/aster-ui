import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (path: string) => readFileSync(join(import.meta.dir, path), "utf8");

test("the asterComponents reference names every registered component", () => {
  // The registry is read as source: importing it would define the elements, which needs a DOM.
  const source = read("../src/composition/builtins.ts");
  const body = source.slice(source.indexOf("export const asterComponents"));
  const registered = [...body.matchAll(/^ {2}([A-Z]\w+): /gm)].map(m => m[1]!).sort();
  const reference = read("../../../docs/reference/composition.md");
  const section = reference.slice(reference.indexOf("## constant:asterComponents"), reference.indexOf("\n## ", reference.indexOf("## constant:asterComponents") + 1));
  const listed = section.slice(section.indexOf("It includes:"), section.indexOf("\n\n", section.indexOf("It includes:") + 14));
  const named = [...listed.matchAll(/\b([A-Z][A-Za-z]+)\b/g)].map(m => m[1]!).filter(name => name !== "It" && name !== "Fields" && name !== "Values" && name !== "Collections" && name !== "Layout" && name !== "Actions");
  expect(registered.length).toBeGreaterThan(40);
  expect([...new Set(named)].sort()).toEqual(registered);
});
