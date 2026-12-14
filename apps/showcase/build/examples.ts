import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { join } from "node:path";
import { compileCompositeYaml } from "../../../scripts/composite-yaml.ts";
import { standaloneExamples } from "../src/app/catalogue.ts";
import { exampleAssets, exampleSource } from "./assets.ts";

/** Flat output URLs preserve links while source remains feature-oriented. */
export async function buildShowcaseExamples(root: string, out: string, production: { conditions: string[]; define: Record<string, string> }): Promise<void> {
  const target = join(out, "playground");
  mkdirSync(target, { recursive: true });
  writeFileSync(join(target, "example-navigation.js"), `export const standaloneExamples = ${JSON.stringify(standaloneExamples)};\n`);
  const imports = {
    "@getaster/data": "../lib/aster-ui.js",
    "@getaster/elements": "../lib/aster-ui.js",
    "@getaster/elements-preview": "../lib/aster-ui-preview.js",
    "@getaster/elements-preview/rich-text": "../lib/aster-ui-rich-text.js",
    "@getaster/data-navigator/model": "../lib/aster-data-navigator.js",
    "@getaster/data-navigator": "../lib/aster-data-navigator.js",
    "@getaster/mock": "../lib/aster-ui-mock.js",
    "lit-html": "../lib/aster-ui.js",
    "@preact/signals-core": "../lib/aster-ui.js",
    "@getaster/office/docx": "./office/wordcraft/browser/docx.mjs",
    "@getaster/office/xlsx": "./office/gridcraft/browser/xlsx.mjs",
    "@getaster/office/pptx": "./office/deckcraft/browser/pptx.mjs",
  };
  for (const file of Object.keys(exampleAssets)) {
    if (!existsSync(exampleSource(root, file))) continue;
    if (/\.(pdf|docx|xlsx|pptx|png)$/.test(file)) {
      copyFileSync(exampleSource(root, file), join(target, file));
      continue;
    }
    const source = readFileSync(exampleSource(root, file), "utf8");
    let output = source.replaceAll("../../shared/navigation/", "./").replaceAll("../../app/catalogue.ts", "./example-navigation.js");
    if (file.endsWith(".html")) output = output.replace("<head>", `<head><script type="importmap">${JSON.stringify({ imports })}</script>`);
    writeFileSync(join(target, file), output);
    if (file.endsWith(".yaml")) writeFileSync(join(target, file.replace(/\.yaml$/, ".json")), JSON.stringify(compileCompositeYaml(source, file)));
  }
  const appearance = await Bun.build({
    entrypoints: [join(root, "apps/showcase/src/shared/navigation/appearance.ts")],
    outdir: target, naming: "showcase-appearance.js", external: ["lit-html"],
    target: "browser", minify: true, ...production,
  });
  if (!appearance.success) throw new AggregateError(appearance.logs, "The showcase appearance controls didn't build");
  const vendor = await Bun.build({ entrypoints: [join(root, "apps/showcase/src/examples/charts/vendor/echarts.ts")], outdir: join(target, "vendor"), minify: true, target: "browser", ...production });
  if (!vendor.success) throw new AggregateError(vendor.logs, "The optional chart demo didn't build");
  copyPdfRenderer(root, join(target, "mail-pdfjs"));
  copyOffice(root, join(target, "office"));
}

/** Mail loads PDF.js only when the browser has no PDF viewer or the reader asks for it. */
function copyPdfRenderer(root: string, out: string): void {
  const pdfjs = dirname(createRequire(join(root, "package.json")).resolve("pdfjs-dist/package.json"));
  for (const file of ["legacy/build/pdf.min.mjs", "legacy/build/pdf.worker.min.mjs", "LICENSE"]) {
    mkdirSync(dirname(join(out, file)), { recursive: true });
    copyFileSync(join(pdfjs, file), join(out, file));
  }
  for (const folder of ["cmaps", "standard_fonts", "iccs", "wasm"]) cpSync(join(pdfjs, folder), join(out, folder), { recursive: true });
  copyFileSync(join(root, "apps/showcase/src/examples/mail/pdfjs-notice.txt"), join(out, "NOTICE"));
}

/** Mail imports each Office engine only when its format is previewed; the runtime trees are copied verbatim. */
function copyOffice(root: string, out: string): void {
  const office = dirname(Bun.resolveSync("@getaster/office/package.json", root));
  for (const engine of ["wordcraft", "gridcraft", "deckcraft"]) cpSync(join(office, engine, "browser"), join(out, engine, "browser"), { recursive: true });
  for (const file of ["LICENSE", "NOTICE", "THIRD-PARTY.txt"]) copyFileSync(join(office, file), join(out, file));
  for (const engine of ["wordcraft", "gridcraft", "deckcraft"]) gzipLargeAssets(join(out, engine, "browser"));
}

/** Cloudflare refuses static assets over 25 MiB; site:deploy checks the staged site against the same limit. */
const assetLimit = 25 * 1024 * 1024;
const assetFetch = 'const response = await fetch(new URL(name, assets), { cache: "no-cache" });';

/**
 * Ships engine assets over the limit gzipped and has the worker inflate them,
 * so its digest check still runs on the original bytes.
 */
function gzipLargeAssets(browser: string): void {
  const assets = join(browser, "assets");
  const large = readdirSync(assets, { recursive: true, encoding: "utf8" })
    .filter(name => statSync(join(assets, name)).isFile() && statSync(join(assets, name)).size > assetLimit)
    .map(name => name.replaceAll("\\", "/")).sort();
  if (!large.length) return;
  const worker = join(browser, "worker.mjs");
  const source = readFileSync(worker, "utf8");
  if (source.split(assetFetch).length !== 2) throw new Error(`${worker} no longer fetches its assets the way the showcase build expects`);
  for (const name of large) {
    const gzipped = Bun.gzipSync(readFileSync(join(assets, name)), { level: 9 });
    if (gzipped.byteLength > assetLimit) throw new Error(`${name} is still over the Cloudflare asset limit after gzip`);
    writeFileSync(join(assets, `${name}.gz`), gzipped);
    rmSync(join(assets, name));
  }
  const inflate = `const gzipped = new Set(${JSON.stringify(large)});
// The server may already have removed the gzip encoding; WASM never starts with the gzip magic.
async function fetchAsset(name) {
  const response = await fetch(new URL(gzipped.has(name) ? \`\${name}.gz\` : name, assets), { cache: "no-cache" });
  if (!response.ok || !gzipped.has(name)) return response;
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return new Response(bytes);
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")));
}
`;
  writeFileSync(worker, source.replace(assetFetch, "const response = await fetchAsset(name);").replace("let session;\n", `let session;\n${inflate}`));
  if (!readFileSync(worker, "utf8").includes("async function fetchAsset")) throw new Error(`${worker} has no place for the asset inflater`);
}
