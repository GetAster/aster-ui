import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseCsdl } from "../../src/schema/csdl.ts";

/** The service could not give usable metadata; the message says why. */
export class PullError extends Error {}

export interface Source {
  /** The service root, or the `$metadata` URL itself. */
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
}

export interface Fetched {
  readonly text: string;
  readonly etag: string | undefined;
}

/** `https://host/shop` and `https://host/shop/$metadata` both name the same document; a query string stays a query string. */
export function metadataUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new PullError(`"${url}" is not an absolute URL`);
  }
  const path = parsed.pathname.replace(/\/+$/, "");
  parsed.pathname = /\/\$metadata$/.test(path) ? path : `${path}/$metadata`;
  return parsed.href;
}

/**
 * JSON text re-indented by two spaces, with every token kept as written. Unlike
 * a parse and `JSON.stringify`, it never rounds a number: an Int64 or Decimal
 * default stays exact.
 */
export function reindent(text: string): string {
  let out = "";
  let depth = 0;
  const line = () => `\n${"  ".repeat(depth)}`;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    switch (c) {
      case "\"": {
        let j = i + 1;
        while (text[j] !== "\"") j += text[j] === "\\" ? 2 : 1;
        out += text.slice(i, j + 1);
        i = j;
        break;
      }
      case "{":
      case "[": {
        let j = i + 1;
        while (/\s/.test(text[j] ?? "")) j++;
        if (text[j] === (c === "{" ? "}" : "]")) {
          out += c + text[j];
          i = j;
        } else {
          depth++;
          out += c + line();
        }
        break;
      }
      case "}":
      case "]":
        depth--;
        out += line() + c;
        break;
      case ",":
        out += `,${line()}`;
        break;
      case ":":
        out += ": ";
        break;
      case " ":
      case "\t":
      case "\n":
      case "\r":
        break;
      default:
        out += c;
    }
  }
  return out;
}

/** `Name: value` lines to a header map. */
export function parseHeaders(lines: readonly string[]): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const line of lines) {
    const colon = line.indexOf(":");
    if (colon <= 0) throw new PullError(`header "${line}" is not "Name: value"`);
    headers[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
  }
  return headers;
}

/**
 * One GET of the metadata, as canonical text. `undefined` when the service
 * answers 304 to `etag`. Anything that is not valid CSDL JSON is a failure,
 * so a proxy's error page never replaces a good file.
 *
 * Member order is kept as the service sent it: field order is the declaration
 * order the data core hands to grids and forms.
 */
export async function fetchMetadata(source: Source, etag?: string, signal?: AbortSignal): Promise<Fetched | undefined> {
  const url = metadataUrl(source.url);
  const headers: Record<string, string> = { ...source.headers, Accept: "application/json" };
  if (etag) headers["If-None-Match"] = etag;
  let response: Response;
  try {
    response = await fetch(url, { headers, ...(signal ? { signal } : {}) });
  } catch (cause) {
    throw new PullError(`GET ${url} failed: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
  if (response.status === 304 && etag) return undefined;
  const body = await response.text();
  if (!response.ok) throw new PullError(`GET ${url} answered ${response.status} ${response.statusText}\n${body.slice(0, 500)}`);
  try {
    parseCsdl(JSON.parse(body));
  } catch (cause) {
    throw new PullError(`GET ${url} did not return CSDL JSON metadata: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
  return { text: `${reindent(body)}\n`, etag: response.headers.get("etag") ?? undefined };
}

function current(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

/** Writes `text` to `path` through a rename, so a reader never sees half a file. Returns false when it already held `text`. */
export function writeIfChanged(path: string, text: string): boolean {
  if (current(path) === text) return false;
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, text);
  renameSync(temporary, path);
  return true;
}

export interface Pulled {
  readonly changed: boolean;
  readonly etag: string | undefined;
}

/** One pull. Throws `PullError` and leaves `out` as it was when the service does not give usable metadata. */
export async function pullOnce(source: Source, out: string, etag?: string, signal?: AbortSignal): Promise<Pulled> {
  const fetched = await fetchMetadata(source, etag, signal);
  if (!fetched) return { changed: false, etag };
  return { changed: writeIfChanged(out, fetched.text), etag: fetched.etag };
}

export interface Watch {
  stop(): void;
}

/**
 * Polls every `intervalMs` and rewrites `out` only when the metadata changed.
 * A failed poll is reported and the file kept; polling carries on.
 */
export function watchMetadata(
  source: Source,
  out: string,
  intervalMs: number,
  report: { changed(): void; failed(error: PullError): void },
  etag?: string,
): Watch {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let tag = etag;
  let lastFailure: string | undefined;
  const poll = async () => {
    try {
      const pulled = await pullOnce(source, out, tag, controller.signal);
      tag = pulled.etag;
      lastFailure = undefined;
      if (pulled.changed) report.changed();
    } catch (error) {
      if (controller.signal.aborted) return;
      if (!(error instanceof PullError)) throw error;
      if (error.message !== lastFailure) report.failed(error);
      lastFailure = error.message;
    }
    if (!controller.signal.aborted) timer = setTimeout(() => void poll(), intervalMs);
  };
  timer = setTimeout(() => void poll(), intervalMs);
  return {
    stop() {
      controller.abort();
      clearTimeout(timer);
    },
  };
}
