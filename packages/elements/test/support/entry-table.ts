import ts from "typescript";
import { entryNames } from "./entries.ts";

/** The reference table's rows: each subpath and the runtime values it exports. */
export function entryRows(): string[] {
  const files = entryNames().map(name => new URL(`../../src/entries/${name}.ts`, import.meta.url).pathname);
  const program = ts.createProgram(files, {
    module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    allowImportingTsExtensions: true, noEmit: true, skipLibCheck: true,
  });
  const checker = program.getTypeChecker();
  return entryNames().map((name, i) => {
    const module = checker.getSymbolAtLocation(program.getSourceFile(files[i]!)!)!;
    const values = checker.getExportsOfModule(module)
      .filter(s => { const t = s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s; return (t.flags & ts.SymbolFlags.Value) !== 0; })
      .map(s => `\`${s.getName()}\``).sort();
    return `| \`@getaster/elements/${name}\` | ${values.join(", ")} |`;
  });
}

if (import.meta.main) console.log(entryRows().join("\n"));
