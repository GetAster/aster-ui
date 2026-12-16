import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** `0.6 713`: major.minor and a commit-count offset. Releases before the 0.7 line. */
export interface OffsetLine { readonly kind: "offset"; readonly major: string; readonly minor: string; readonly offset: bigint }
/** `0.7 baseline/v0.7.0`: major.minor and the annotated tag that is patch zero. */
export interface BaselineLine { readonly kind: "baseline"; readonly major: string; readonly minor: string; readonly tag: string }
export type VersionLine = OffsetLine | BaselineLine;

export function parseVersion(text: string): VersionLine {
  const lines = text.split("\n").filter(line => line.trim() && !line.trim().startsWith("#"));
  if (lines.length !== 1) throw new Error("VERSION must contain one major.minor and a baseline tag or offset");
  const line = lines[0]!.trim();
  const baseline = /^((?:0|[1-9]\d*))\.((?:0|[1-9]\d*))\s+(baseline\/v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.0)$/.exec(line);
  if (baseline) {
    if (baseline[3] !== `baseline/v${baseline[1]}.${baseline[2]}.0`) throw new Error(`Baseline tag ${baseline[3]} does not match release line ${baseline[1]}.${baseline[2]}`);
    return { kind: "baseline", major: baseline[1]!, minor: baseline[2]!, tag: baseline[3]! };
  }
  const offset = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\s+(0|[1-9]\d*)$/.exec(line);
  if (!offset) throw new Error("Invalid VERSION base, baseline tag or offset");
  return { kind: "offset", major: offset[1]!, minor: offset[2]!, offset: BigInt(offset[3]!) };
}

const git = (root: string, ...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 28 }).trim();
const gitOk = (root: string, ...args: string[]) => { try { git(root, ...args); return true; } catch { return false; } };

function assertFullHistory(root: string, what: string): void {
  if (git(root, "rev-parse", "--is-shallow-repository") === "true") throw new Error(`${what} needs full Git history or a recorded build number`);
}

export interface BaselinePatchOptions {
  /** The version commit. Defaults to HEAD. */
  readonly commit?: string;
  /** The ref whose first-parent chain must contain both endpoints. Defaults to the version commit's own chain. */
  readonly mainRef?: string | undefined;
}

/** First-parent steps from the annotated baseline tag to the version commit. */
export function baselinePatch(root: string, line: BaselineLine, options: BaselinePatchOptions = {}): { patch: number; baseline: string; commit: string } {
  assertFullHistory(root, "Baseline version");
  const tagRef = `refs/tags/${line.tag}`;
  if (!gitOk(root, "rev-parse", "--verify", "--quiet", tagRef)) throw new Error(`Baseline tag ${line.tag} is missing`);
  if (git(root, "cat-file", "-t", tagRef) !== "tag") throw new Error(`Baseline ${line.tag} must be an annotated tag`);
  const baseline = git(root, "rev-parse", "--verify", `${tagRef}^{commit}`);
  const commit = git(root, "rev-parse", "--verify", "--end-of-options", `${options.commit ?? "HEAD"}^{commit}`);
  const mainRef = options.mainRef ?? commit;
  const chain = git(root, "rev-list", "--first-parent", "--end-of-options", mainRef).split("\n");
  const commitIndex = chain.indexOf(commit);
  const baselineIndex = chain.indexOf(baseline);
  if (commitIndex < 0) throw new Error(`Version commit ${commit} is not on the first-parent chain of ${mainRef}`);
  if (baselineIndex < 0) throw new Error(`Baseline ${line.tag} (${baseline}) is not on the first-parent chain of ${mainRef}`);
  if (baselineIndex < commitIndex) throw new Error(`Baseline ${line.tag} is newer than the version commit`);
  return { patch: baselineIndex - commitIndex, baseline, commit };
}

export interface BuildVersionOptions extends BaselinePatchOptions {}

/**
 * Public snapshots have no history: they carry the number the exporter recorded in BUILD_NUMBER
 * (the patch for a baseline line, the originating commit count for an offset line).
 */
export function buildVersion(root: string, environment: Record<string, string | undefined> = process.env, options: BuildVersionOptions = {}): string {
  const line = parseVersion(readFileSync(resolve(root, "VERSION"), "utf8"));
  let recorded = environment.ASTER_BUILD_NUMBER;
  if (recorded === undefined && existsSync(resolve(root, "BUILD_NUMBER"))) recorded = readFileSync(resolve(root, "BUILD_NUMBER"), "utf8").trim();
  if (recorded !== undefined && !/^(0|[1-9]\d*)$/.test(recorded)) throw new Error("Invalid build number");
  const prefix = `${line.major}.${line.minor}`;
  if (line.kind === "baseline") {
    if (recorded !== undefined) return `${prefix}.${recorded}`;
    const commit = options.commit ?? "HEAD";
    const declared = (() => { try { return parseVersion(git(root, "show", `${commit}:VERSION`)); } catch { throw new Error(`VERSION cannot be read at ${commit}`); } })();
    if (declared.kind !== "baseline" || declared.tag !== line.tag) throw new Error(`VERSION at ${commit} does not declare ${line.tag}`);
    return `${prefix}.${baselinePatch(root, line, options).patch}`;
  }
  let count = recorded;
  if (count === undefined) {
    assertFullHistory(root, "Version");
    count = git(root, "rev-list", "--count", "HEAD");
  }
  const patch = BigInt(count) - line.offset;
  if (patch < 0n) throw new Error("Build number is below VERSION offset");
  return `${prefix}.${patch}`;
}

export function releaseVersion(base: string, channel: string, build?: string): string {
  switch (channel) {
    case "stable": return base;
    case "preview":
      if (!build || !/^(0|[1-9]\d*)$/.test(build)) throw new Error("Preview version needs a numeric build number");
      return `${base}-preview.${build}`;
    default: throw new Error("Release channel must be preview or stable");
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const args = process.argv.slice(2);
  const option = (name: string) => args.includes(name) ? args[args.indexOf(name) + 1] : undefined;
  const base = buildVersion(root, process.env, { mainRef: option("--main-ref") });
  console.log(args.includes("--channel") || args.includes("--build") ? releaseVersion(base, option("--channel") ?? "preview", option("--build")) : base);
}
