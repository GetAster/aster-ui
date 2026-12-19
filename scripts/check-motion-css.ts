/**
 * Every Aster CSS duration obeys the motion switch: each transition or
 * animation item that names a time multiplies it by both factors,
 * `var(--aster-motion) * var(--aster-motion-page)`. An item that cannot
 * needs a `motion: exempt` comment on the same or the previous line saying why.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOTS = ["packages/elements/src", "packages/elements-preview/src"];
const DECLARATION = /(?<![\w-])(transition|transition-duration|animation|animation-duration)\s*:\s*([^;}]*)/g;
const TIME = /(?<![\w-])\d*\.?\d+m?s\b|var\(--aster-t-[\w-]+\)/;
const FACTORS = "* var(--aster-motion) * var(--aster-motion-page)";

function* cssFiles(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* cssFiles(path);
    else if (name.endsWith(".css")) yield path;
  }
}

/** Splits on commas outside parentheses. */
function items(value: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === "," && depth === 0) { out.push(value.slice(start, i)); start = i + 1; }
  }
  out.push(value.slice(start));
  return out;
}

const problems: string[] = [];
for (const root of ROOTS) {
  for (const file of cssFiles(root)) {
    const text = readFileSync(file, "utf8");
    const lines = text.split("\n");
    // Blank comments in place so offsets still map to lines.
    const code = text.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
    for (const match of code.matchAll(DECLARATION)) {
      const line = code.slice(0, match.index).split("\n").length;
      if (/motion: exempt/.test(lines[line - 1] ?? "") || /motion: exempt/.test(lines[line - 2] ?? "")) continue;
      const bad = items(match[2]!).filter((item) => TIME.test(item) && !item.replace(/\s+/g, " ").includes(FACTORS));
      if (bad.length) problems.push(`${relative(process.cwd(), file)}:${line}: ${match[1]}: ${bad.map((item) => item.trim()).join(", ")}`);
    }
  }
}

if (problems.length) {
  console.error(`Aster durations that ignore the motion switch (${problems.length}). Multiply each by "${FACTORS.slice(2)}", or add a "motion: exempt" reason:\n${problems.join("\n")}`);
  process.exit(1);
}
console.log("every Aster duration follows the motion switch");
