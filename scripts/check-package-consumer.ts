import { PUBLIC_PACKAGES } from "./package-policy.mjs";
import { brotliCompressSync, constants } from "node:zlib";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, cpSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

const root = resolve(import.meta.dir, "..");
const fromRegistry = process.argv.includes("--from-registry");
const directory = mkdtempSync(join(tmpdir(), "aster-package-consumer-"));
const run = (args: string[]) => {
  const result = Bun.spawnSync(args, { cwd: directory, stdout: "pipe", stderr: "pipe" });
  if (result.exitCode) throw new Error(`${args[0]} consumer check failed:\n${result.stdout}\n${result.stderr}`);
};
try {
  const files = JSON.parse(readFileSync(join(root, "dist-release/PACKAGES.json"), "utf8")) as string[];
  const dependencies = Object.fromEntries(await Promise.all(files.map(async file => {
    const name = /^getaster-(.+)-\d+\.\d+\.\d+/.exec(file)?.[1];
    if (!name) throw new Error(`Unexpected tarball: ${file}`);
    const version = JSON.parse(readFileSync(join(root, "dist-release", name, "package.json"), "utf8")).version as string;
    const url = fromRegistry ? `https://registry.npmjs.org/@getaster/${name}/-/${name}-${version}.tgz` : `file:${join(root, "dist-release", file)}`;
    return [`@getaster/${name}`, url];
  })));
  const reactManifest = JSON.parse(readFileSync(join(root, "packages/react/package.json"), "utf8"));
  const reactDependencies = Object.fromEntries(["react", "react-dom", "@types/react", "@types/react-dom"]
    .map(name => [name, reactManifest.devDependencies[name]]));
  writeFileSync(join(directory, "package.json"), JSON.stringify({
    private: true, type: "module", dependencies: { ...dependencies, ...reactDependencies },
  }));
  run(["npm", "install", "--ignore-scripts", "--no-audit", "--no-fund"]);
  const readmeExamples: string[] = [];
  for (const name of PUBLIC_PACKAGES) {
    const installed = join(directory, "node_modules/@getaster", name);
    for (const file of ["README.md", "NOTICE"]) {
      if (!fromRegistry && readFileSync(join(installed, file), "utf8") !== readFileSync(join(root, "packages", name, file), "utf8")) {
        throw new Error(`${name}: published ${file} differs from the maintained package file`);
      }
    }
    const readme = readFileSync(join(installed, "README.md"), "utf8");
    for (const [index, match] of [...readme.matchAll(/```ts\n([\s\S]*?)\n```/g)].entries()) {
      const file = `readme-${name}-${index}.ts`;
      writeFileSync(join(directory, file), match[1]!);
      readmeExamples.push(file);
    }
  }
  writeFileSync(join(directory, "consumer.ts"), `import { Lifetime, queryType, type Query } from '@getaster/data';
import { Grid } from '@getaster/elements';
import { ConversationSession } from '@getaster/elements-preview/conversation';
import { createMockService } from '@getaster/mock';
import { Grid as ReactGrid, registerAsterElements } from '@getaster/react';
import { useCollection } from '@getaster/react/data';
const selection = new Lifetime();
void [selection, Grid, ConversationSession, createMockService];
const query: Query = {set:'Lines', compute:[{alias:'LineTotal', expression:'Quantity mul UnitPrice', type:'Edm.Decimal'}]};
void [query, queryType];
const bindings: typeof ReactGrid = ReactGrid;
void [bindings, registerAsterElements, useCollection];
`);
  const bundled = await Bun.build({ entrypoints: [join(directory, "consumer.ts")], target: "browser" });
  if (!bundled.success) throw new AggregateError(bundled.logs, "Packaged browser modules did not bundle");
  const typecheck = [join(root, "node_modules/.bin/tsc"), "--noEmit", "--strict", "--skipLibCheck", "--module", "nodenext", "--target", "es2023"];
  const elements = join(directory, "node_modules/@getaster/elements");
  const manifest = JSON.parse(readFileSync(join(elements, "package.json"), "utf8"));
  // Every control subpath, resolved from the installed tarball: exports, types, registration and size.
  const entries: Record<string, { tags: string[]; budget: number }> =
    JSON.parse(readFileSync(join(root, "packages/elements/tools/entries.json"), "utf8"));
  const pattern = manifest.exports["./*"];
  if (pattern?.types !== "./dist/entries/*.d.ts" || pattern?.import !== "./dist/entries/*.js") throw new Error("Missing control subpath pattern");
  const entryFiles: string[] = [];
  for (const name of Object.keys(entries)) {
    for (const file of [`dist/entries/${name}.js`, `dist/entries/${name}.d.ts`]) {
      if (!existsSync(join(elements, file))) throw new Error(`Missing package entry ${file}`);
    }
    const file = join(directory, `entry-${name}.ts`);
    writeFileSync(file, `export * from "@getaster/elements/${name}";`);
    entryFiles.push(file);
    const build = await Bun.build({ entrypoints: [file], target: "browser", minify: true });
    if (!build.success) throw new AggregateError(build.logs, name);
    const js = await build.outputs[0]!.text();
    const bytes = brotliCompressSync(js, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }).length;
    const tags = [...new Set([...js.matchAll(/[\w$]\("(aster-[a-z-]+)",[\w$]/g)].map(m => m[1]!))].sort();
    if (bytes > entries[name]!.budget) throw new Error(`${name}: ${bytes} bytes Brotli exceeds ${entries[name]!.budget}`);
    // The recorded tags come from define calls in Chrome; text matching sees a subset of them.
    const rendered = [...js.matchAll(/<(aster-[a-z-]+)[\s>/]|createElement\("(aster-[a-z-]+)"\)/g)].map(m => (m[1] ?? m[2])!);
    const unexpected = [...new Set([...tags, ...rendered])].filter(tag => !entries[name]!.tags.includes(tag));
    if (unexpected.length) throw new Error(`${name} uses ${unexpected.join(", ")}, which it is not recorded to register`);
    if (process.argv.includes("--browser")) {
      const defined = await recordDefines(js);
      if (defined.join() !== entries[name]!.tags.join()) throw new Error(`${name} defines ${defined.join(", ") || "nothing"} in Chrome, expected ${entries[name]!.tags.join(", ")}`);
      if (name === "dialog" || name === "toaster") await checkOverlay(name, js);
    }
  }
  console.log(`${entryFiles.length} control subpaths resolved, typed and within budget`);
  run([...typecheck, ...entryFiles]);
  run([...typecheck, "consumer.ts"]);
  if (readmeExamples.length) run([...typecheck, "--typeRoots", join(root, "node_modules/@types"), "--types", "node", ...readmeExamples]);
  // README examples that import a stylesheet must bundle, with every sheet it stands for.
  for (const file of readmeExamples) {
    if (!/^import '.*\.css';$/m.test(readFileSync(join(directory, file), "utf8"))) continue;
    const build = await Bun.build({ entrypoints: [join(directory, file)], target: "browser" });
    if (!build.success) throw new AggregateError(build.logs, `${file} did not bundle`);
  }
  // Browsers ignore an @import after a rule, so the combined sheet must hold its parts' rules itself.
  const combined = readFileSync(join(elements, "styles/aster-ui.css"), "utf8");
  if (/^\s*@import\b/m.test(combined)) throw new Error("styles/aster-ui.css has an @import");
  for (const part of ["base", "field-selection", "app-loading", "elements"]) {
    const rules = readFileSync(join(elements, `styles/${part}.css`), "utf8").replace(/^@import .*\n/gm, "").trim();
    if (!combined.includes(part === "elements" ? rules.slice(rules.indexOf("@layer aster.elements {")) : rules)) throw new Error(`styles/aster-ui.css lacks ${part}.css`);
  }
  const mockExample = join(directory, "readme-mock-0.ts");
  if (!fromRegistry) {
    const code = new Bun.Transpiler({ loader: "ts" }).transformSync(readFileSync(mockExample, "utf8"));
    writeFileSync(join(directory, "readme-mock.mjs"), code + '\nif (projects.items.value[0]?.name !== "First project") throw new Error("README example did not load its seed record");\n');
    run(["node", "readme-mock.mjs"]);
  }
  cpSync(join(root, "fixtures/aster/metadata.json"), join(directory, "metadata.json"));
  for (const file of ["metadata", "data"]) cpSync(join(root, `fixtures/calculations/${file}.json`), join(directory, `calculations-${file}.json`));
  run([join(directory, "node_modules/.bin/aster-model"), "types", "metadata.json", "--out", "model.d.ts"]);
  if (!readFileSync(join(directory, "model.d.ts"), "utf8").includes("export interface Project {")) throw new Error("Packaged aster-model did not write entity interfaces");
  // The packaged declarations type a registered set and reject a misspelt field.
  const typed = (field: string) => `import { DataContext } from '@getaster/data';\ndeclare const ctx: DataContext;\nctx.collection({ set: 'Projects', orderBy: [{ field: '${field}' }] }).items.value[0]?.name;\n`;
  writeFileSync(join(directory, "typed-ok.ts"), typed("name"));
  writeFileSync(join(directory, "typed-typo.ts"), typed("nmae"));
  run([...typecheck, "typed-ok.ts", "model.d.ts"]);
  const typo = Bun.spawnSync([...typecheck, "typed-typo.ts", "model.d.ts"], { cwd: directory, stdout: "pipe", stderr: "pipe" });
  if (!typo.exitCode) throw new Error("Packaged DataContext.collection accepted a misspelt field of a registered set");
  writeFileSync(join(directory, "runtime.mjs"), `import { readFileSync } from 'node:fs';
import { Lifetime, DataContext } from '@getaster/data';
import { createMockService } from '@getaster/mock';
import { useAsterSignal } from '@getaster/react/data';
import { signal } from '@preact/signals-core';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
const readiness = signal('ready');
const Headless = () => createElement('span', null, useAsterSignal(readiness));
if (renderToStaticMarkup(createElement(Headless)) !== '<span>ready</span>') throw new Error('Packaged React data hook failed during server rendering');
const selection = new Lifetime();
if (!selection) throw new Error('Data import failed');
const metadata = JSON.parse(readFileSync(new URL('./metadata.json', import.meta.url)));
const wasm = readFileSync(new URL(import.meta.resolve('@getaster/mock/wasm/odata_mock.wasm')));
const mock = await createMockService({metadata, data: {}, wasm});
const response = await mock.transport({method:'GET', url:'/$metadata'});
if (response.status !== 200) throw new Error('Packaged WASM did not load');
const calculationMetadata = JSON.parse(readFileSync(new URL('./calculations-metadata.json', import.meta.url)));
const calculationData = JSON.parse(readFileSync(new URL('./calculations-data.json', import.meta.url)));
const calculations = await createMockService({metadata:calculationMetadata, data:calculationData, wasm});
const context = await DataContext.connect(calculations.transport);
const lines = context.collection({set:'Lines', filter:{op:'and',args:[{op:'eq',field:'Tenant',value:'A'},{op:'eq',field:'OrderID',value:1}]}, compute:[{alias:'LineTotal',expression:'Quantity mul UnitPrice',type:'Edm.Decimal'}]}, {pageSize:1});
const total = context.summary(lines.query, [{field:'LineTotal',method:'sum',as:'total'}]);
try {
  await lines.ensure(0,1); await total.refresh();
  if (lines.recordAt(0)?.entity.LineTotal !== '25.0000') throw new Error('Packaged computed result differs');
  if (lines.recordAt(0)?.types?.LineTotal !== '#Decimal') throw new Error('Packaged computed type was lost');
  if (context.store.get('Lines','[1]')?.entity.LineTotal !== undefined) throw new Error('Packaged alias leaked into canonical records');
  if (total.values.value?.total !== '162.5000' || total.values.value?.count !== 4) throw new Error('Packaged parent summary differs');
} finally {total.dispose(); lines.dispose();}
console.log('Installed package declarations, data runtime and WASM verified');
`);
  run(["node", "runtime.mjs"]);
  console.log(`Fresh ${fromRegistry ? "registry" : "tarball"} consumer: declarations, module resolution and packaged WASM passed`);
} finally {
  rmSync(directory, { recursive: true, force: true });
}

// Every tag one packed entry registers in a fresh Chrome document, from the platform's own define.
async function recordDefines(js: string): Promise<string[]> {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.connectOverCDP(process.env.ASTER_CDP_URL ?? "http://127.0.0.1:9333", { noDefaults: true });
  const page = await browser.contexts()[0]!.newPage();
  try {
    await page.setContent("<!doctype html><title>Entry</title>");
    return await page.evaluate(async (js) => {
      const defined: string[] = [];
      const native = CustomElementRegistry.prototype.define;
      CustomElementRegistry.prototype.define = function (name, ...rest) { native.call(this, name, ...rest); defined.push(name); };
      const url = URL.createObjectURL(new Blob([js], { type: "text/javascript" }));
      try { await import(url); } finally { URL.revokeObjectURL(url); CustomElementRegistry.prototype.define = native; }
      return defined.sort();
    }, js);
  } finally {
    await page.close();
    await browser.close();
  }
}

// Optional local check against the installed tarballs. Each control gets a fresh registry.
async function checkOverlay(name: "dialog" | "toaster", js: string) {
  const { chromium, expect } = await import("@playwright/test");
  const browser = await chromium.connectOverCDP(process.env.ASTER_CDP_URL ?? "http://127.0.0.1:9333", { noDefaults: true });
  const page = await browser.contexts()[0]!.newPage();
  try {
    await page.setContent('<button id="opener">Open</button>');
    const styles = join(directory, "node_modules/@getaster/elements/styles");
    for (const file of ["base.css", "elements.css", "harbour.css"]) await page.addStyleTag({ path: join(styles, file) });
    await page.evaluate(async ({ name, js }) => {
      const url = URL.createObjectURL(new Blob([js], { type: "text/javascript" }));
      const module = await import(url);
      URL.revokeObjectURL(url);
      if (customElements.get("aster-grid") || customElements.get(name === "dialog" ? "aster-toaster" : "aster-dialog")) {
        throw new Error("An unrelated element was registered");
      }
      const opener = document.querySelector("button")!;
      if (name === "dialog") {
        const dialog = new module.Dialog();
        dialog.title = "Details";
        dialog.showCloseButton = true;
        document.body.append(dialog);
        opener.onclick = () => dialog.show(opener);
      } else {
        const toast = new module.Toaster();
        document.body.append(toast);
        toast.show("Archived", { action: { label: "Undo", run: () => { opener.textContent = "Restored"; } } });
      }
    }, { name, js });
    const opener = page.locator("#opener");
    if (name === "dialog") {
      const dialog = page.getByRole("dialog", { name: "Details" });
      for (const dismiss of [() => page.keyboard.press("Escape"), () => page.mouse.click(4, 4)]) {
        await opener.click();
        await expect(dialog).toBeVisible();
        await dismiss();
        await expect(dialog).toBeHidden();
        await expect(opener).toBeFocused();
      }
    } else {
      await page.getByRole("button", { name: "Undo" }).click({ timeout: 5000 });
      await expect(opener).toHaveText("Restored");
    }
  } finally {
    await page.close();
    await browser.close();
  }
}
