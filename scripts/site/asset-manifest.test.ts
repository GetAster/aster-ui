import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildAssetManifest, checkAssetManifest, MANIFEST_FILE, writeAssetManifest } from "./asset-manifest.ts";

const roots: string[] = [];
function library(): string {
  const root = mkdtempSync(join(tmpdir(), "aster-manifest-"));
  roots.push(root);
  for (const dir of ["themes", "types", "demo"]) mkdirSync(join(root, dir));
  writeFileSync(join(root, "aster-ui.js"), "export const a = 1;");
  writeFileSync(join(root, "aster-ui.css"), "a{}");
  writeFileSync(join(root, "themes/lamplight.css"), "b{}");
  writeFileSync(join(root, "odata_mock.wasm"), new Uint8Array([0, 97, 115, 109]));
  writeFileSync(join(root, "types/index.d.ts"), "export {};");
  writeFileSync(join(root, "demo/data.json"), "{}");
  return root;
}
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

test("lists scripts, styles and the optional WASM with size and SHA-256", () => {
  const manifest = buildAssetManifest(library(), "1.2.3");
  expect(manifest.version).toBe("1.2.3");
  expect(manifest.files.map(file => file.path)).toEqual(["aster-ui.css", "aster-ui.js", "odata_mock.wasm", "themes/lamplight.css"]);
  const script = manifest.files.find(file => file.path === "aster-ui.js")!;
  expect(script.bytes).toBe(19);
  expect(script.sha256).toBe(new Bun.CryptoHasher("sha256").update("export const a = 1;").digest("hex"));
  expect(manifest.files.filter(file => file.optional).map(file => file.path)).toEqual(["odata_mock.wasm"]);
});

test("a freshly written manifest passes the check", () => {
  const root = library();
  writeAssetManifest(root, "1.2.3");
  expect(checkAssetManifest(root, "1.2.3")).toEqual([]);
  expect(JSON.parse(readFileSync(join(root, MANIFEST_FILE), "utf8")).files).toHaveLength(4);
});

test("the check names a changed hash, a changed size, a missing file, an unlisted file and a wrong version", () => {
  const root = library();
  writeAssetManifest(root, "1.2.3");
  writeFileSync(join(root, "aster-ui.js"), "export const a = 2;");
  expect(checkAssetManifest(root, "1.2.3")).toEqual(["aster-ui.js hash differs from the manifest"]);
  writeFileSync(join(root, "aster-ui.js"), "export const a = 22;");
  expect(checkAssetManifest(root, "1.2.3").join("\n")).toContain("aster-ui.js is 20 bytes, the manifest says 19");
  rmSync(join(root, "aster-ui.css"));
  expect(checkAssetManifest(root, "1.2.3").join("\n")).toContain("aster-ui.css is listed but not shipped");
  writeFileSync(join(root, "extra.js"), "");
  writeFileSync(join(root, "themes/extra.woff2"), "");
  const problems = checkAssetManifest(root, "9.9.9").join("\n");
  expect(problems).toContain("extra.js is shipped but not in the manifest");
  expect(problems).toContain("themes/extra.woff2 is shipped but not in the manifest");
  expect(problems).toContain("manifest version 1.2.3 is not the build version 9.9.9");
});

test("a library without a manifest fails the check", () => {
  expect(checkAssetManifest(library())[0]).toContain("asset-manifest.json is missing");
});
