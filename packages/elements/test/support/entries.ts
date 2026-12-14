import { readdirSync } from "node:fs";
import { brotliCompressSync, constants } from "node:zlib";

export const ENTRIES_DIR = new URL("../../src/entries/", import.meta.url);

/** The subpaths, one per file in src/entries. */
export const entryNames = (): string[] =>
  readdirSync(ENTRIES_DIR).filter(f => f.endsWith(".ts")).map(f => f.slice(0, -3)).sort();

export const brotli = (js: string): number => brotliCompressSync(js, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }).length;

/** Tags a bundle registers with a literal name. Elements that compute their tag are missed. */
export const registeredTags = (js: string): string[] =>
  [...new Set([...js.matchAll(/[\w$]\("(aster-[a-z-]+)",[\w$]/g)].map(m => m[1]!))].sort();

/** Tags a bundle's templates render. Each must be registered by the same bundle. */
export const renderedTags = (js: string): string[] =>
  [...new Set([...js.matchAll(/<(aster-[a-z-]+)[\s>/]|createElement\("(aster-[a-z-]+)"\)/g)].map(m => (m[1] ?? m[2])!))].sort();
