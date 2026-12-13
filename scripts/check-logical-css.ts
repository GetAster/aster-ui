/**
 * Component CSS lays out along the reading direction: physical left/right
 * properties need a `physical:` comment on the same or the previous line
 * saying why (a safe-area inset, a pointer coordinate, a time axis).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOTS = ["packages/elements/src", "packages/elements-preview/src"];
const PHYSICAL = [
  /(?<![\w-])(margin|padding|border|inset|scroll-margin|scroll-padding)-(left|right)(?![\w-])/,
  /(?<![\w-])border-(top|bottom)-(left|right)-radius(?![\w-])/,
  /(?:^|[\s;{])(left|right)\s*:/,
  /(?<![\w-])(text-align|float|clear)\s*:\s*(left|right)\b/,
];

function* cssFiles(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* cssFiles(path);
    else if (name.endsWith(".css")) yield path;
  }
}

const problems: string[] = [];
for (const root of ROOTS) {
  for (const file of cssFiles(root)) {
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      const code = line.replace(/\/\*.*?\*\//g, "");
      if (!PHYSICAL.some((p) => p.test(code))) return;
      if (/physical:/.test(line) || /physical:/.test(lines[i - 1] ?? "")) return;
      problems.push(`${relative(process.cwd(), file)}:${i + 1}: ${line.trim()}`);
    });
  }
}

if (problems.length) {
  console.error(`Physical left/right CSS without a "physical:" reason (${problems.length}). Use logical properties, or say why it must stay physical:\n${problems.join("\n")}`);
  process.exit(1);
}
console.log("component CSS uses logical directions");
