#!/usr/bin/env bun
// aster-model pull <url> [--out <file>] [--header "Name: value"]… [--watch] [--interval <ms>] [--force]
//
// pull: saves the service's `$metadata` as JSON (default src/metadata.json) for
// the mock and for `aster-model types`. A failed request or a response that is
// not metadata leaves the existing file alone and exits 1; --force exits 0
// instead, so a dev start can carry on offline. --watch polls and rewrites the
// file only when the metadata changed.
//
// aster-model types <metadata.json|url> [--out <file>] [--header "Name: value"]…
//
// types: writes TypeScript declarations (default src/aster-model.d.ts) from
// that metadata: one interface per entity type, and the `AsterEntitySets`
// augmentation that types `DataContext.collection`. The file is left alone
// when the output would not change.
// Exits 2 on a usage error.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { parseCsdl } from "../src/schema/csdl.ts";
import { PullError, fetchMetadata, parseHeaders, pullOnce, watchMetadata, writeIfChanged, type Source } from "./model/pull.ts";
import { generateTypes } from "./model/types.ts";

const USAGE = `usage:
  aster-model pull <url> [--out src/metadata.json] [--header "Name: value"]… [--watch] [--interval 2000] [--force]
  aster-model types <metadata.json|url> [--out src/aster-model.d.ts] [--header "Name: value"]…`;

function usage(message?: string): never {
  console.error(message ? `${message}\n${USAGE}` : USAGE);
  process.exit(message ? 2 : 0);
}

const [command, ...rest] = process.argv.slice(2);
if (!command || command === "--help" || command === "-h") usage();

let parsed: ReturnType<typeof parseArgs>;
try {
  parsed = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      out: { type: "string" },
      header: { type: "string", multiple: true },
      watch: { type: "boolean" },
      interval: { type: "string" },
      force: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
} catch (error) {
  usage(error instanceof Error ? error.message : String(error));
}
if (parsed.values.help) usage();

switch (command) {
  case "pull":
    await pull(parsed);
    break;
  case "types":
    await types(parsed);
    break;
  default:
    usage(`unknown command ${command}`);
}

function headersOf(values: typeof parsed.values): Source["headers"] {
  try {
    return parseHeaders((values.header as string[] | undefined) ?? []);
  } catch (error) {
    usage(error instanceof Error ? error.message : String(error));
  }
}

async function types({ values, positionals }: typeof parsed): Promise<void> {
  const [from, ...extra] = positionals;
  if (!from || extra.length) usage("types takes one metadata file or service URL");
  const out = (values.out as string | undefined) ?? "src/aster-model.d.ts";
  let json: unknown;
  try {
    if (/^https?:\/\//i.test(from)) json = JSON.parse((await fetchMetadata({ url: from, headers: headersOf(values) }))!.text);
    else json = JSON.parse(readFileSync(from, "utf8"));
    const text = generateTypes(parseCsdl(json));
    console.log(writeIfChanged(out, text) ? `aster-model: wrote ${out}` : `aster-model: ${out} is current`);
  } catch (error) {
    console.error(`aster-model: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

async function pull({ values, positionals }: typeof parsed): Promise<void> {
  const [url, ...extra] = positionals;
  if (!url || extra.length) usage("pull takes one service URL");
  const out = (values.out as string | undefined) ?? "src/metadata.json";
  const interval = Number(values.interval ?? 2000);
  if (!Number.isFinite(interval) || interval < 10) usage("--interval is a number of milliseconds, at least 10");
  const force = values.force === true;
  const source: Source = { url, headers: headersOf(values) };
  let etag: string | undefined;
  try {
    const pulled = await pullOnce(source, out);
    etag = pulled.etag;
    console.log(pulled.changed ? `aster-model: wrote ${out}` : `aster-model: ${out} is current`);
  } catch (error) {
    if (!(error instanceof PullError)) throw error;
    console.error(`aster-model: ${error.message}\naster-model: kept ${out} as it was`);
    if (!force) process.exit(1);
  }
  if (!values.watch) return;
  watchMetadata(
    source,
    out,
    interval,
    {
      changed: () => console.log(`aster-model: metadata changed, wrote ${out}`),
      failed: (error) => console.error(`aster-model: ${error.message}`),
    },
    etag,
  );
  console.log(`aster-model: watching ${source.url} every ${interval} ms`);
}
