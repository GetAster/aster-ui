import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";

// New calls at module scope need review even when hidden in a declaration.
function reviewInitializer(node: ts.Node, file: ts.SourceFile): boolean {
  if (ts.isFunctionLike(node)) return false;
  if (ts.isCallExpression(node) && !["Object.freeze", "Symbol", "isDevelopment"].includes(node.expression.getText(file))) return true;
  if (ts.isNewExpression(node) && !["Set", "Map", "WeakMap"].includes(node.expression.getText(file))) return true;
  return ts.forEachChild(node, child => reviewInitializer(child, file)) ?? false;
}

// Check the source before a bundler can discard a module using package.json.
test("data modules contain only declarations and explicit imports and exports", () => {
  const root = resolve(import.meta.dir, "../src");
  const effects: string[] = [];
  for (const path of new Bun.Glob("**/*.ts").scanSync({ cwd: root })) {
    const file = ts.createSourceFile(path, readFileSync(resolve(root, path), "utf8"), ts.ScriptTarget.Latest);
    for (const node of file.statements) {
      if (ts.isVariableStatement(node) && !reviewInitializer(node, file)) continue;
      if ((ts.isImportDeclaration(node) && node.importClause) || ts.isExportDeclaration(node) ||
          ts.isFunctionDeclaration(node) || ts.isInterfaceDeclaration(node) ||
          ts.isTypeAliasDeclaration(node) || ts.isModuleDeclaration(node)) continue;
      if (ts.isClassDeclaration(node) && !node.members.some(ts.isClassStaticBlockDeclaration)) continue;
      effects.push(`${path}: ${node.getText(file).slice(0, 80)}`);
    }
  }
  expect(effects).toEqual([]);
});
