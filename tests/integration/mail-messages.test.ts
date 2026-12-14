import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

test("Chinese and Japanese cover the Mail catalog and literal UI messages", async () => {
  const keys = new Set<string>();
  const directory = new URL("../../apps/showcase/src/examples/mail/", import.meta.url);
  const modules = new Bun.Glob("mail*.js");
  for await (const name of modules.scan({ cwd: fileURLToPath(directory), onlyFiles: true })) {
    const content = await Bun.file(new URL(name, directory)).text();
    const source = ts.createSourceFile(name, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    function collectMessage(message: ts.Expression): void {
      if (ts.isStringLiteralLike(message)) keys.add(message.text);
      if (ts.isConditionalExpression(message)) {
        collectMessage(message.whenTrue);
        collectMessage(message.whenFalse);
      }
    }
    function visit(node: ts.Node): void {
      if (ts.isVariableDeclaration(node) && node.name.getText(source) === "strings"
          && node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
        for (const member of node.initializer.properties) {
          if (member.name && ts.isStringLiteral(member.name)) keys.add(member.name.text);
        }
      }
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "text") {
        const message = node.arguments[0];
        if (message) collectMessage(message);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  const moduleUrl = new URL("mail-east-asian-messages.js", directory);
  const { eastAsianMessages: catalog }: { eastAsianMessages: Readonly<Record<string, readonly string[]>> }
    = await import(moduleUrl.href);
  expect([...keys].filter(key => !Object.hasOwn(catalog, key))).toEqual([]);
  const parameters = (value: string) => Array.from(value.matchAll(/\{(\w+)\}/g), match => match[1]).sort();
  for (const [key, values] of Object.entries(catalog)) {
    expect(values).toHaveLength(2);
    for (const translation of values) {
      expect(translation.trim()).not.toBe("");
      expect(parameters(translation)).toEqual(parameters(key));
    }
  }
});
