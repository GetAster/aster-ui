import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** Join stylesheets into one, with their relative imports in place: an `@import` after a rule is invalid. */
export function combineStyles(files: readonly string[]): string {
  const read = (file: string): string => readFileSync(file, "utf8")
    .replace(/^@import "(\.\/[^"]+)";$/gm, (_, path: string) => read(join(dirname(file), path)));
  return files.map(read).join("\n");
}
