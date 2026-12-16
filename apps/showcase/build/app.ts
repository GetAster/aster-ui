import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { keepDirSelectors, restoreDirSelectors } from "../../../packages/docs/src/build/direction-selectors.ts";
import compositeYamlPlugin from "../../../scripts/composite-yaml-plugin.ts";

export async function buildShowcaseApp(ROOT: string, OUT: string, production: { conditions: string[]; define: Record<string, string> }): Promise<void> {
  const WASM = join(ROOT, "packages/mock/wasm/odata_mock.wasm");
  // Bun otherwise embeds both fonts in every download of the stylesheet.
  const fonts = join(OUT, "aster/fonts");
  mkdirSync(fonts, { recursive: true });
  for (const notice of ["OFL-bricolage-grotesque.txt", "OFL-fraunces.txt"]) {
    copyFileSync(join(ROOT, "packages/elements/src/styles/fonts", notice), join(fonts, notice));
  }
  const externalFonts: Bun.BunPlugin = {
    name: "showcase-fonts",
    setup(build) {
      build.onResolve({ filter: /\.woff2$/ }, ({ path, resolveDir }) => {
        const bytes = readFileSync(resolve(resolveDir, path));
        const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
        const file = `${basename(path, ".woff2")}-${hash}.woff2`;
        writeFileSync(join(fonts, file), bytes);
        return { path: `./fonts/${file}`, external: true };
      });
    },
  };
  const built = await Bun.build({
    entrypoints: [join(ROOT, "apps/showcase/index.html")],
    outdir: join(OUT, "aster"),
    minify: true,
    splitting: true,
    plugins: [compositeYamlPlugin, externalFonts, keepDirSelectors],
    ...production,
  });
  if (!built.success) throw new AggregateError(built.logs, "The demo didn't build");
  restoreDirSelectors(built.outputs);
  for (const asset of built.outputs) {
    if (asset.path.endsWith(".css") && /data:(?:font\/|[^,]*;base64,d09GMg)/i.test(await asset.text())) {
      throw new Error("The showcase stylesheet must reference separate font files");
    }
  }
  const worker = await Bun.build({
    entrypoints: [join(ROOT, "apps/showcase/src/workspace/mock-worker.ts")],
    outdir: join(OUT, "aster"),
    naming: "mock-worker.js",
    minify: true,
    target: "browser",
    ...production,
  });
  if (!worker.success) throw new AggregateError(worker.logs, "The mock worker didn't build");
  copyFileSync(WASM, join(OUT, "aster/odata_mock.wasm"));

}
