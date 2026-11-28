import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative, sep } from "node:path";

export interface AssetEntry {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
  /** True for a file an application may leave out of its cache. */
  readonly optional?: true;
}

export interface AssetManifest {
  readonly version: string;
  readonly files: readonly AssetEntry[];
}

export const MANIFEST_FILE = "asset-manifest.json";

const LISTED = /\.(?:js|mjs|css|woff2?|ttf|otf)$/;
const OPTIONAL = /\.wasm$/;

/** Declarations and data fixtures are not part of the runtime asset set. */
function shipped(root: string, dir = root): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "types" && dir === root ? [] : shipped(root, path);
    const name = relative(root, path).split(sep).join("/");
    return entry.isFile() && (LISTED.test(name) || OPTIONAL.test(name)) ? [name] : [];
  }).sort();
}

function describe(root: string, path: string): AssetEntry {
  const bytes = readFileSync(join(root, path));
  return {
    path, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"),
    ...(OPTIONAL.test(path) ? { optional: true as const } : {}),
  };
}

export function buildAssetManifest(root: string, version: string): AssetManifest {
  return { version, files: shipped(root).map(path => describe(root, path)) };
}

/** Problems between a manifest and the files beside it; empty when they agree. */
export function checkAssetManifest(root: string, version?: string): string[] {
  const file = join(root, MANIFEST_FILE);
  if (!existsSync(file)) return [`${MANIFEST_FILE} is missing from ${root}`];
  const manifest = JSON.parse(readFileSync(file, "utf8")) as AssetManifest;
  const problems: string[] = [];
  if (version !== undefined && manifest.version !== version) problems.push(`manifest version ${manifest.version} is not the build version ${version}`);
  const listed = new Set<string>();
  for (const entry of manifest.files) {
    listed.add(entry.path);
    if (!existsSync(join(root, entry.path))) { problems.push(`${entry.path} is listed but not shipped`); continue; }
    const actual = describe(root, entry.path);
    if (actual.bytes !== entry.bytes) problems.push(`${entry.path} is ${actual.bytes} bytes, the manifest says ${entry.bytes}`);
    if (actual.sha256 !== entry.sha256) problems.push(`${entry.path} hash differs from the manifest`);
    if ((actual.optional ?? false) !== (entry.optional ?? false)) problems.push(`${entry.path} optional flag differs from the manifest`);
  }
  for (const path of shipped(root)) if (!listed.has(path)) problems.push(`${path} is shipped but not in the manifest`);
  return problems;
}

/** Writes the manifest, then fails the build when it does not describe what shipped. */
export function writeAssetManifest(root: string, version: string): void {
  writeFileSync(join(root, MANIFEST_FILE), JSON.stringify(buildAssetManifest(root, version), null, 2) + "\n");
  const problems = checkAssetManifest(root, version);
  if (problems.length) throw new Error(`The asset manifest does not match the library:\n${problems.join("\n")}`);
}
