import { PUBLIC_PACKAGES } from "./package-policy.mjs";
import ts from "typescript";
import { combineStyles } from "./combine-styles.ts";
import { buildVersion } from "./version.ts";
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { verifyWasm } from "./verify-wasm.ts";
import { build as buildReference } from "./docs/build.ts";
import { customElementsManifest } from "./docs/custom-elements.ts";

const root = resolve(import.meta.dir, "..");
const versionIndex = process.argv.indexOf("--version");
const version = versionIndex < 0 ? buildVersion(root) : process.argv[versionIndex + 1];
if (!version || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*)?$/.test(version)) {
  throw new Error("Invalid package version");
}
verifyWasm(root);
const includeProprietary = process.argv.includes("--include-proprietary");
const out = join(root, includeProprietary ? "dist-private" : "dist-release");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const run = (args: string[], cwd = root) => {
  const result = Bun.spawnSync(args, { cwd, stdout: "pipe", stderr: "pipe" });
  if (result.exitCode) throw new Error(`${args[0]} failed:\n${result.stdout}\n${result.stderr}`);
  return result.stdout.toString();
};
run(["bunx", "tsc", "-p", "scripts/lib", "--outDir", join(out, "types")]);
const reference = buildReference().entries;
const packages = [...PUBLIC_PACKAGES, ...(includeProprietary ? ["data-navigator"] : [])];
for (const name of packages) {
  const source = join(root, "packages", name);
  const destination = join(out, name);
  const dist = join(destination, "dist");
  mkdirSync(dist, { recursive: true });
  for (const file of new Bun.Glob("**/*.ts").scanSync(join(source, "src"))) {
    if (/\.(?:test|typecheck|d)\.ts$/.test(file)) continue;
    const target = join(dist, file.replace(/\.ts$/, ".js"));
    mkdirSync(resolve(target, ".."), { recursive: true });
    const result = ts.transpileModule(readFileSync(join(source, "src", file), "utf8"), {
      fileName: file,
      compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext, verbatimModuleSyntax: true, rewriteRelativeImportExtensions: true },
    });
    writeFileSync(target, result.outputText);
  }
  cpSync(join(out, "types/packages", name, "src"), dist, { recursive: true });
  cpSync(join(name === "data-navigator" ? source : root, "LICENSE"), join(destination, "LICENSE"));
  for (const file of ["NOTICE", "README.md"]) cpSync(join(source, file), join(destination, file));
  const manifest = JSON.parse(readFileSync(join(source, "package.json"), "utf8"));
  if (name !== "data-navigator") delete manifest.private;
  manifest.version = version;
  manifest.types = "./dist/index.d.ts";
  if (name !== "data-navigator") manifest.publishConfig = { access: "public" };
  manifest.files = ["dist", "LICENSE", "NOTICE", "README.md"];
  manifest.exports = { ".": { types: "./dist/index.d.ts", import: "./dist/index.js", default: "./dist/index.js" } };
  manifest.engines = { node: ">=22" };
  for (const dependency of Object.keys(manifest.dependencies ?? {})) {
    if (dependency.startsWith("@getaster/")) manifest.dependencies[dependency] = version;
  }
  switch (name) {
    case "elements": {
      cpSync(join(source, "src/styles"), join(destination, "styles"), { recursive: true });
      writeFileSync(join(destination, "styles/aster-ui.css"), combineStyles(["base.css", "elements.css"].map(f => join(source, "src/styles", f))));
      cpSync(join(source, "skill"), join(destination, "skill"), { recursive: true });
      writeFileSync(join(destination, "custom-elements.json"), JSON.stringify(customElementsManifest(reference, "elements"), null, 2) + "\n");
      manifest.customElements = "custom-elements.json";
      manifest.files.push("styles", "bin", "skill", "custom-elements.json");
      manifest.exports["./styles/*"] = "./styles/*";
      // One subpath per control, defined by the files in src/entries.
      manifest.exports["./*"] = { types: "./dist/entries/*.d.ts", import: "./dist/entries/*.js", default: "./dist/entries/*.js" };
      manifest.exports["./grid-state"] = { types: "./dist/grid-state.d.ts", import: "./dist/grid-state.js", default: "./dist/grid-state.js" };
      manifest.exports["./format"] = { types: "./dist/format.d.ts", import: "./dist/format.js", default: "./dist/format.js" };
      manifest.exports["./yaml"] = { types: "./dist/yaml.d.ts", import: "./dist/yaml.js", default: "./dist/yaml.js" };
      manifest.sideEffects = ["./dist/index.js", "./dist/**/*.js", "./styles/*.css"];
      for (const tool of ["aster-theme-check", "aster-lint", "aster-skill"]) {
        const cli = await Bun.build({ entrypoints: [join(source, `tools/${tool}.ts`)], target: "node", outdir: join(destination, "bin"), minify: false });
        if (!cli.success) throw new AggregateError(cli.logs, `${tool} build failed`);
        const path = join(destination, `bin/${tool}.js`);
        writeFileSync(path, readFileSync(path, "utf8").replace(/^#![^\n]+/, "#!/usr/bin/env node"), { mode: 0o755 });
      }
      manifest.bin = { "aster-theme-check": "./bin/aster-theme-check.js", "aster-lint": "./bin/aster-lint.js", "aster-skill": "./bin/aster-skill.js" };
      break;
    }
    case "data": {
      manifest.files.push("bin");
      const cli = await Bun.build({ entrypoints: [join(source, "tools/aster-model.ts")], target: "node", outdir: join(destination, "bin"), minify: false });
      if (!cli.success) throw new AggregateError(cli.logs, "aster-model build failed");
      const path = join(destination, "bin/aster-model.js");
      writeFileSync(path, readFileSync(path, "utf8").replace(/^#![^\n]+/, "#!/usr/bin/env node"), { mode: 0o755 });
      manifest.bin = { "aster-model": "./bin/aster-model.js" };
      break;
    }
    case "elements-preview":
      cpSync(join(source, "src/styles"), join(destination, "styles"), { recursive: true });
      manifest.files.push("styles");
      manifest.exports["./styles/*"] = "./styles/*";
      manifest.exports["./conversation"] = { types: "./dist/conversation/session.d.ts", import: "./dist/conversation/session.js" };
      manifest.exports["./rich-text"] = { types: "./dist/rich-text/field.d.ts", import: "./dist/rich-text/field.js" };
      manifest.sideEffects = ["./dist/**/*.js", "./styles/*.css"];
      break;
    case "data-navigator":
      manifest.exports["./model"] = { types: "./dist/model/index.d.ts", import: "./dist/model/index.js", default: "./dist/model/index.js" };
      cpSync(join(source, "src/styles"), join(destination, "styles"), { recursive: true });
      manifest.files.push("styles");
      manifest.exports["./styles/*"] = "./styles/*";
      manifest.sideEffects = ["./dist/**/*.js", "./styles/*.css"];
      break;
    case "mock":
      cpSync(join(source, "wasm"), join(destination, "wasm"), { recursive: true });
      manifest.files.push("wasm");
      manifest.exports["./wasm/odata_mock.wasm"] = "./wasm/odata_mock.wasm";
      break;
    case "react":
      manifest.exports["./data"] = { types: "./dist/data.d.ts", import: "./dist/data.js", default: "./dist/data.js" };
      manifest.peerDependencies["@getaster/elements"] = version;
      delete manifest.scripts;
      break;
  }
  writeFileSync(join(destination, "package.json"), JSON.stringify(manifest, null, 2) + "\n");
  const packed = JSON.parse(run(["npm", "pack", "--json", "--ignore-scripts", "--pack-destination", out], destination))[0];
  for (const file of packed.files as { path: string }[]) {
    if (!/^(?:package\.json|LICENSE|NOTICE|README\.md|custom-elements\.json|dist\/|styles\/|bin\/|skill\/|wasm\/)/.test(file.path) || /\.(?:test|typecheck)\.[jt]s$|\.rs$|Cargo\.(?:toml|lock)$/.test(file.path)) throw new Error(`Unexpected package content: ${file.path}`);
  }
  console.log(`${manifest.name}@${version}: ${packed.files.length} files, ${packed.size} bytes packed`);
}
rmSync(join(out, "types"), { recursive: true });
writeFileSync(join(out, "PACKAGES.json"), JSON.stringify(readdirSync(out).filter(f => f.endsWith(".tgz")).sort(), null, 2) + "\n");
console.log("Local tarballs prepared. No registry publication performed.");
