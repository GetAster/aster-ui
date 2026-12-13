import { PUBLIC_PACKAGES } from "./package-policy.mjs";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, cpSync } from "node:fs";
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
  run([...typecheck, "consumer.ts"]);
  if (readmeExamples.length) run([...typecheck, "--typeRoots", join(root, "node_modules/@types"), "--types", "node", ...readmeExamples]);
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
