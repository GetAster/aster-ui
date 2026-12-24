#!/usr/bin/env bun
// aster-lint [--theme <file>]… [--error <recommendation>]… [--allowances] [path…]: checks an application's
// templates, HTML and CSS for native controls Aster provides as elements, and
// for CSS that restyles Aster or bypasses its theme tokens. Rules and the
// aster-allow comment that silences one are in docs/guide/aster-lint.md.
// Exits 1 on blocking findings; 2 on a usage error, an explicit file of an
// unsupported type, or a run that found no supported file. Named test, spec and
// declaration files are skipped with a note, and fail the run only if no other
// file was checked. Recommendations are advisory.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { RECOMMENDATIONS, SUPPORTED_EXTENSIONS, excludedByDesign, kindOf, lintSource, type Allowance, type Finding } from "./lint.ts";

const SKIP = new Set(["node_modules", "dist", "build", "coverage", "out"]);

function usage(message: string): never {
  console.error(`${message}\nusage: aster-lint [--theme <file>]… [--error <recommendation>]… [--allowances] [path…]`);
  process.exit(2);
}

const args = process.argv.slice(2);
const themes = new Set<string>();
const errors = new Set<string>();
const paths: string[] = [];
let listAllowances = false;
for (let i = 0; i < args.length; i++) {
  const arg = args[i]!;
  switch (arg) {
    case "--theme": {
      const file = args[++i];
      if (!file) usage("--theme needs a file");
      themes.add(resolve(file));
      break;
    }
    case "--error": {
      const rule = args[++i];
      if (!rule || !RECOMMENDATIONS.has(rule)) usage(`--error names a recommendation: ${[...RECOMMENDATIONS].join(", ")}`);
      errors.add(rule);
      break;
    }
    case "--allowances": listAllowances = true; break;
    case "--help": case "-h": usage("aster-lint checks templates, HTML and CSS against the Aster catalogue.");
    default:
      if (arg.startsWith("-")) usage(`unknown option ${arg}`);
      paths.push(arg);
  }
}
if (paths.length === 0) paths.push(".");

/** Files under a path. A file named on the command line is yielded whatever its type, so an unsupported one is reported. */
function* files(path: string): Generator<string> {
  const stat = statSync(path, { throwIfNoEntry: false });
  if (!stat) usage(`no such file or directory: ${path}`);
  if (stat.isFile()) { yield path; return; }
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || SKIP.has(entry.name)) continue;
    const child = join(path, entry.name);
    if (entry.isDirectory()) yield* files(child);
    else if (kindOf(entry.name)) yield child;
  }
}

const findings: Finding[] = [];
const recommendations: Finding[] = [];
const allowances: Allowance[] = [];
const unsupported: string[] = [];
let skipped = 0;
let checked = 0;
for (const root of paths) for (const file of files(root)) {
  const name = relative(process.cwd(), file) || file;
  if (excludedByDesign(name)) { skipped++; continue; }
  if (!kindOf(name)) { unsupported.push(name); continue; }
  const report = lintSource(name, readFileSync(file, "utf8"), { theme: themes.has(resolve(file)), errors: [...errors] });
  if (!report) continue;
  checked++;
  findings.push(...report.findings);
  recommendations.push(...report.recommendations);
  allowances.push(...report.allowances);
}
for (const f of findings) console.log(`${f.file}:${f.line}:${f.column}  ${f.rule}  ${f.message}`);
for (const f of recommendations) console.log(`${f.file}:${f.line}:${f.column}  recommendation ${f.rule}  ${f.message}`);
if (listAllowances) for (const a of allowances) console.log(`allowed ${a.file}:${a.line}  ${a.rules.join(", ")}: ${a.reason || "(no reason)"}`);
const supported = SUPPORTED_EXTENSIONS.join(" ");
for (const name of unsupported) console.error(`${name}: not checked; aster-lint reads ${supported}`);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
if (checked === 0) {
  if (skipped) console.error(`aster-lint: nothing was checked. The ${plural(skipped, "named file")} ${skipped === 1 ? "is a" : "are"} test or declaration file${skipped === 1 ? "" : "s"} (JavaScript or TypeScript named .test or .spec, or .d.ts), which aster-lint does not check. Name the application's source files or directories.`);
  else {
    const where = paths.map(p => p === "." ? "the current directory" : p).join(", ");
    console.error(`aster-lint: no supported files found in ${where}; nothing was checked. It reads ${supported}. Name the application's source directories or files.`);
  }
  process.exit(2);
}
if (skipped) console.error(`skipped ${plural(skipped, "test or declaration file")}; aster-lint does not check them`);
console.log(`${findings.length ? "✗" : "✓"} ${plural(checked, "file")} checked, ${plural(findings.length, "problem")}, ${plural(recommendations.length, "recommendation")}, ${plural(allowances.length, "allowance")}`);
process.exit(unsupported.length ? 2 : findings.length ? 1 : 0);
