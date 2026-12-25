import { signal, type ReadonlySignal } from "@preact/signals-core";
import type { RichTextAttachments } from "../rich-text/references.ts";
import { canDisplayResolved, referenceType } from "../rich-text/reference-kinds.ts";

/** What the preview can show. Everything else downloads. Office kinds need `office` loaders. */
export type PreviewKind = "image" | "text" | "json" | "pdf" | OfficePreviewKind;
export type OfficePreviewKind = "document" | "sheet" | "slides";
export const PREVIEW_KINDS: readonly PreviewKind[] = ["image", "text", "json", "pdf"];
const OFFICE_KINDS: readonly OfficePreviewKind[] = ["document", "sheet", "slides"];
const ALL_KINDS: readonly PreviewKind[] = [...PREVIEW_KINDS, ...OFFICE_KINDS];

/** A rendered page or slide, and a text description of it. */
export interface OfficeRenderedPage { readonly image: ImageData; readonly description: string }
/** Bytes of an engine downloaded so far. `total` is missing when the engine cannot tell. */
export interface OfficeDownloadProgress { readonly loaded: number; readonly total?: number | undefined }
/** What the preview passes when it opens a file. An engine that reports no download progress ignores `onProgress`. */
export interface OfficeOpenOptions {
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: OfficeDownloadProgress) => void;
}
/** What the preview uses of `@getaster/office/docx`. */
export interface OfficeDocumentModule {
  openDocument(blob: Blob, options?: OfficeOpenOptions): Promise<{
    readonly pages: number; render(index: number, width?: number): Promise<OfficeRenderedPage>; close(): void }>;
}
/** What the preview uses of `@getaster/office/pptx`. */
export interface OfficePresentationModule {
  openPresentation(blob: Blob, options?: OfficeOpenOptions): Promise<{
    readonly slides: number; readonly titles: readonly string[]; render(index: number): Promise<OfficeRenderedPage>; close(): void }>;
}
/** The values of one sheet, clipped to what a preview shows. */
export interface OfficeCellStyle {
  readonly font: string; readonly points: number;
  readonly bold: boolean; readonly italic: boolean; readonly strike: boolean; readonly underline: boolean; readonly wrap: boolean;
  readonly color: string | null; readonly fill: string | null;
  /** Top, right, bottom and left: width in pixels and colour. */
  readonly borders: readonly (readonly [number, string | null] | null)[];
  readonly vertical?: "top" | "middle" | "bottom";
}
/** Pixels from the sheet's top left corner (top right in a right-to-left sheet). */
export type OfficeFrame = readonly [x: number, y: number, width: number, height: number];
export interface OfficePicture { readonly image: Blob; readonly alt: string; readonly frame: OfficeFrame }
export interface OfficeShape {
  readonly kind: "rectangle" | "rounded" | "ellipse" | "triangle" | "line" | "arrow" | "ink"; readonly frame: OfficeFrame;
  readonly fill: string | null; readonly line: string | null;
  readonly points: readonly (readonly [number, number])[]; readonly width: number;
  readonly text: string; readonly font: string | null; readonly size: number; readonly bold: boolean; readonly italic: boolean;
  readonly rightToLeft: boolean; readonly color: string | null;
  readonly align: "left" | "center" | "right"; readonly vertical: "top" | "middle" | "bottom";
}
/** What conditional formatting adds to a cell besides its style. */
export interface OfficeCellLook {
  /** Where it starts and ends across the cell, from 0 to 1, its colour, and whether it fades. It ends before its start for a value below zero. */
  readonly bar: readonly [start: number, end: number, color: string, gradient: boolean] | null;
  /** Excel's icon set name, the step from 0 (lowest) and the number of icons. */
  readonly icon: readonly [set: string, step: number, count: number] | null;
}
/** A chart as the engine lays it out, with the values behind it. */
export interface OfficeChart {
  /** Its place in the sheet; without one it follows the cells. */
  readonly frame?: OfficeFrame;
  readonly title: string | null; readonly width: number; readonly height: number;
  readonly categories: readonly string[];
  readonly series: readonly { readonly name: string | null; readonly values: readonly (number | null)[] }[];
  readonly primitives: readonly unknown[];
}
export interface OfficeSheetValues {
  readonly rows: readonly (readonly string[])[];
  readonly columns: number;
  readonly clipped: boolean;
  readonly rightToLeft: boolean;
  readonly merges?: readonly (readonly [top: number, left: number, bottom: number, right: number])[];
  /** Sizes in pixels; 0 is a hidden column or row. */
  readonly columnWidths?: readonly number[];
  readonly rowHeights?: readonly number[];
  readonly styles?: Readonly<Record<string, OfficeCellStyle>>;
  readonly presentation?: readonly (readonly [row: number, column: number, style: number, alignment: string])[];
  readonly looks?: readonly (readonly [row: number, column: number, look: OfficeCellLook])[];
  /** Default true. */
  readonly gridlines?: boolean;
  readonly pictures?: readonly OfficePicture[];
  readonly shapes?: readonly OfficeShape[];
  /** Charts drawn inside a cell. */
  readonly sparklines?: readonly { readonly frame: OfficeFrame; readonly primitives: readonly unknown[] }[];
  /** Cells left blank because their formula, or one it depends on, has no saved result and can't be calculated. */
  readonly formulasOmitted?: number;
  /** Objects on this sheet, or in the workbook, that are left out or drawn in a simpler form. */
  readonly objectsOmitted?: number;
  readonly workbookIncomplete?: boolean;
  readonly charts?: readonly OfficeChart[];
  readonly chartsOmitted?: number;
}
/** What the preview uses of `@getaster/office/xlsx`. */
export interface OfficeWorkbookModule {
  openWorkbook(blob: Blob, options?: OfficeOpenOptions): Promise<{
    readonly sheets: readonly string[]; values(index: number): Promise<OfficeSheetValues>; close(): void }>;
}
/**
 * Loaders for the Aster Office engines, typically a dynamic import of the matching `@getaster/office` entry.
 * Each is called only when a file of its kind is first previewed.
 */
export interface OfficePreviewLoaders {
  readonly document?: () => Promise<OfficeDocumentModule>;
  readonly workbook?: () => Promise<OfficeWorkbookModule>;
  readonly presentation?: () => Promise<OfficePresentationModule>;
}

/** `ConversationPane.attachmentPreview` in its structured form. */
export interface AttachmentPreviewOptions {
  /** The kinds to preview. Default: the four built in, plus each Office kind with a loader. */
  readonly kinds?: readonly PreviewKind[];
  /** The largest image, PDF and Office file to preview, in bytes. Default 20 MB each. */
  readonly maxBytes?: { readonly image?: number; readonly pdf?: number; readonly office?: number };
  /** How much text loads at a time, in bytes. Default 256 KB. */
  readonly textChunk?: number;
  /** Word, Excel and PowerPoint previews (DOCX, XLSX, PPTX) through Aster Office. Off without it. */
  readonly office?: OfficePreviewLoaders;
}

export interface PreviewSettings {
  readonly kinds: readonly PreviewKind[];
  readonly maxImage: number;
  readonly maxPdf: number;
  readonly maxOffice: number;
  readonly chunk: number;
  readonly office: OfficePreviewLoaders;
}

const OFFICE_LOADER = { document: "document", sheet: "workbook", slides: "presentation" } as const;

export function previewSettings(value: boolean | AttachmentPreviewOptions | undefined): PreviewSettings | undefined {
  if (value === false) return undefined;
  const options = value === true || value === undefined ? {} : value;
  if (typeof options !== "object" || options === null) throw new TypeError("attachmentPreview must be a boolean or an object");
  const office = options.office ?? {};
  if (typeof office !== "object" || office === null) throw new TypeError("attachmentPreview.office must be an object of loaders");
  for (const [name, loader] of Object.entries(office)) {
    if (!Object.values(OFFICE_LOADER).includes(name as never)) throw new TypeError(`attachmentPreview.office has no ${name}; use document, workbook or presentation`);
    if (loader !== undefined && typeof loader !== "function") throw new TypeError(`attachmentPreview.office.${name} must be a function that loads the engine`);
  }
  const loaded = OFFICE_KINDS.filter(kind => office[OFFICE_LOADER[kind]]);
  const kinds = options.kinds ?? [...PREVIEW_KINDS, ...loaded];
  if (!Array.isArray(kinds) || kinds.some(k => !ALL_KINDS.includes(k))) throw new TypeError(`attachmentPreview.kinds must list ${ALL_KINDS.join(", ")}`);
  const missing = kinds.find(k => OFFICE_KINDS.includes(k as OfficePreviewKind) && !loaded.includes(k as OfficePreviewKind));
  if (missing) throw new TypeError(`attachmentPreview.kinds lists ${missing} without attachmentPreview.office.${OFFICE_LOADER[missing as OfficePreviewKind]}`);
  const bytes = (v: unknown, what: string, fallback: number) => {
    if (v === undefined) return fallback;
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) throw new TypeError(`attachmentPreview.${what} must be a positive number of bytes`);
    return v;
  };
  return Object.freeze({
    kinds: Object.freeze([...kinds]),
    maxImage: bytes(options.maxBytes?.image, "maxBytes.image", 20e6),
    maxPdf: bytes(options.maxBytes?.pdf, "maxBytes.pdf", 20e6),
    maxOffice: bytes(options.maxBytes?.office, "maxBytes.office", 20e6),
    chunk: Math.round(bytes(options.textChunk, "textChunk", 256 * 1024)),
    office: Object.freeze({ ...office }),
  });
}

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"]);
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif)$/iu;
const TEXT_EXT = /\.(log|txt|text|csv|tsv|md|markdown|ya?ml|ini|conf|cfg|out|err|trace)$/iu;
const OFFICE_TYPES: Readonly<Record<string, OfficePreviewKind>> = {
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "slides",
};
const OFFICE_EXT: Readonly<Record<string, OfficePreviewKind>> = { docx: "document", xlsx: "sheet", pptx: "slides" };

/** The preview kind for a file, from its type and then its name; SVG and anything unknown download. */
export function previewKind(file: { readonly name: string; readonly type?: string | undefined }, kinds: readonly PreviewKind[]): PreviewKind | undefined {
  const type = (file.type ?? "").toLowerCase().split(";")[0]!.trim();
  const name = file.name.toLowerCase();
  const kind: PreviewKind | undefined =
    type === "image/svg+xml" || name.endsWith(".svg") ? undefined
    : IMAGE_TYPES.has(type) || (!type && IMAGE_EXT.test(name)) ? "image"
    : type === "application/pdf" || (!type && name.endsWith(".pdf")) || (type === "application/octet-stream" && name.endsWith(".pdf")) ? "pdf"
    : OFFICE_TYPES[type] ?? ((!type || type === "application/octet-stream" || type === "application/zip") ? OFFICE_EXT[/\.([a-z]+)$/u.exec(name)?.[1] ?? ""] : undefined)
    ?? (type === "application/json" || type.endsWith("+json") || name.endsWith(".json") ? "json"
    : type.startsWith("text/") || TEXT_EXT.test(name) ? "text"
    : undefined);
  return kind && kinds.includes(kind) ? kind : undefined;
}

const TYPE_KEYS = { image: "typeImage", pdf: "typePdf", text: "typeText", json: "typeJson", document: "typeDocument", sheet: "typeSheet", slides: "typeSlides" } as const;

/** What to call a file's type, as a message key. Undefined for a type without a plain name: a media type is never shown. */
export function fileType(file: { readonly name: string; readonly type?: string | undefined }): { readonly key: (typeof TYPE_KEYS)[PreviewKind]; readonly format: string } | undefined {
  const type = (file.type ?? "").toLowerCase().split(";")[0]!.trim();
  // Image formats the preview can't show, such as TIFF or SVG, still have a name.
  const image = /^image\/(?:x-)?([a-z0-9]+)(?:\+xml)?$/u.exec(type)?.[1];
  const kind = image ? "image" : previewKind(file, ALL_KINDS);
  if (!kind) return undefined;
  const format = image ?? /\.([a-z0-9]+)$/iu.exec(file.name)?.[1] ?? "";
  return { key: TYPE_KEYS[kind], format: format.toUpperCase().replace(/^JPG$/u, "JPEG") };
}

const starts = (b: Uint8Array, sig: readonly number[], at = 0) => sig.every((v, i) => b[at + i] === v);
const ascii = (s: string) => [...s].map(c => c.charCodeAt(0));

/** The image type the bytes are, by signature, or undefined. */
export function imageType(b: Uint8Array): string | undefined {
  if (starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts(b, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts(b, ascii("GIF87a")) || starts(b, ascii("GIF89a"))) return "image/gif";
  if (starts(b, ascii("RIFF")) && starts(b, ascii("WEBP"), 8)) return "image/webp";
  if (starts(b, ascii("ftyp"), 4) && (starts(b, ascii("avif"), 8) || starts(b, ascii("avis"), 8))) return "image/avif";
  return undefined;
}

export const isPdf = (b: Uint8Array): boolean => starts(b, ascii("%PDF-"));
/** DOCX, XLSX and PPTX are ZIP packages. */
export const isZip = (b: Uint8Array): boolean => starts(b, [0x50, 0x4b, 0x03, 0x04]);

/** Whether `sig` is in `b` at or after `from`. */
function includes(b: Uint8Array, sig: readonly number[], from = 0): boolean {
  for (let at = b.indexOf(sig[0]!, Math.max(0, from)); at >= 0; at = b.indexOf(sig[0]!, at + 1)) if (starts(b, sig, at)) return true;
  return false;
}

/** Why a file's own bytes can't be shown. Loading it again gives the same answer. */
export type UnreadableReason = "protected" | "old-format" | "damaged";

/** What stops an Office file from opening, read from its bytes before any engine loads; undefined when nothing does. */
export function officeProblem(b: Uint8Array): UnreadableReason | undefined {
  // The older binary formats and password-protected files are both compound files; a protected one holds its package in a stream of this name.
  if (starts(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return includes(b, ascii("EncryptedPackage").flatMap(c => [c, 0])) ? "protected" : "old-format";
  // A ZIP package ends with its directory record, followed by a comment of at most 65,535 bytes. A file cut short has none.
  return isZip(b) && includes(b, [0x50, 0x4b, 0x05, 0x06], b.length - 65_557) ? undefined : "damaged";
}

/**
 * Decodes a chunk of a UTF-8 file. A chunk may cut a character at either end;
 * those partial bytes are dropped. Undefined when it isn't text: a NUL byte or
 * an invalid sequence inside.
 */
export function decodeText(b: Uint8Array, fromStart: boolean, toEnd: boolean): { readonly text: string; readonly start: number; readonly end: number } | undefined {
  let start = 0, end = b.length;
  if (!fromStart) while (start < end && start < 4 && (b[start]! & 0xc0) === 0x80) start++;
  if (!toEnd) {
    // Back up over an unfinished sequence at the end.
    let i = end - 1, back = 0;
    while (i >= start && back < 4 && (b[i]! & 0xc0) === 0x80) { i--; back++; }
    if (i >= start) {
      const lead = b[i]!;
      const need = lead >= 0xf0 ? 4 : lead >= 0xe0 ? 3 : lead >= 0xc0 ? 2 : 1;
      if (need > back + 1) end = i;
    }
  }
  const part = b.subarray(start, end);
  if (part.includes(0)) return undefined;
  try { return { text: new TextDecoder("utf-8", { fatal: true, ignoreBOM: !fromStart }).decode(part), start, end }; } catch { return undefined; }
}

/** Where a file's bytes come from: a local file, or a reference the page's resolver serves. */
export type PreviewSource =
  | { readonly kind: "blob"; readonly blob: Blob }
  | { readonly kind: "reference"; readonly reference: string; readonly policy: RichTextAttachments | undefined };

export interface PreviewFile {
  readonly name: string;
  readonly size?: number | undefined;
  readonly type?: string | undefined;
  readonly source: PreviewSource;
}

/** A part of a file, and what the source can do. */
export interface PreviewPart {
  readonly bytes: Uint8Array;
  readonly start: number;
  /** The file's size, when known. */
  readonly total?: number | undefined;
  /** Whether other parts can be fetched without reading the whole file. */
  readonly partial: boolean;
}

/** The width a document page renders at, in pixels; the sheet scales it to fit. */
const PAGE_WIDTH = 1600;

/** A rendered page as a PNG object URL, for an `<img>` that fits it to the sheet. */
async function imageUrl(image: ImageData): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = image.width; canvas.height = image.height;
  canvas.getContext("2d")!.putImageData(image, 0, 0);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new PreviewUnavailable("page not drawn");
  return URL.createObjectURL(blob);
}

/** As long as a download may take to start. */
const TIMEOUT = 30_000;

export class PreviewTooLarge extends Error {
  constructor(readonly size: number | undefined, readonly limit: number) { super("too large"); }
}
export class PreviewUnavailable extends Error {}
/** The file arrived and can't be shown as it is. */
export class PreviewUnreadable extends Error {
  constructor(readonly reason: UnreadableReason) { super(reason); }
}

type Range = { readonly start: number; readonly end: number } | { readonly suffix: number };

async function readCapped(response: Response, cap: number, signal: AbortSignal): Promise<{ bytes: Uint8Array; truncated: boolean }> {
  const reader = response.body?.getReader();
  if (!reader) {
    const all = new Uint8Array(await response.arrayBuffer());
    return { bytes: all.subarray(0, cap), truncated: all.length > cap };
  }
  const chunks: Uint8Array[] = [];
  let length = 0, truncated = false;
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", abort, { once: true });
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); length += value.length;
      if (length > cap) { truncated = true; await reader.cancel().catch(() => {}); break; }
    }
  } finally { signal.removeEventListener("abort", abort); }
  const bytes = new Uint8Array(Math.min(length, cap));
  let at = 0;
  for (const chunk of chunks) { const take = Math.min(chunk.length, bytes.length - at); if (take <= 0) break; bytes.set(chunk.subarray(0, take), at); at += take; }
  return { bytes, truncated };
}

/** Resolves an application reference to a URL or Blob, refusing anything the page's policy doesn't allow. */
async function resolveSource(file: PreviewFile, range: Range | undefined, signal: AbortSignal): Promise<string | Blob> {
  if (file.source.kind === "blob") return file.source.blob;
  const { reference, policy } = file.source;
  const kind = referenceType(reference, "link", policy);
  if (kind === "public") return reference;
  if (kind !== "application" || !policy?.resolve) throw new PreviewUnavailable("unresolvable");
  const resolved = await policy.resolve(reference, { signal, kind: "preview", ...(range ? { range } : {}) });
  if (resolved instanceof Blob) return resolved;
  if (typeof resolved === "string" && canDisplayResolved(resolved, "link")) return resolved;
  if (typeof resolved === "string" && /^blob:/iu.test(resolved)) return resolved;
  throw new PreviewUnavailable("unresolved");
}

/**
 * Fetches a part of a text file. From a `Blob`, any part. From a URL, a
 * `Range` request: a `206` with `Content-Range` means other parts can be
 * fetched; anything else is read only up to the chunk and cancelled, and no
 * other part is offered, so a large file is never downloaded for a preview.
 */
export async function fetchPart(file: PreviewFile, range: Range, signal: AbortSignal): Promise<PreviewPart> {
  const source = await resolveSource(file, range, signal);
  if (source instanceof Blob) {
    // A resolver may answer the range with just that part; then its size says nothing about the file's.
    const whole = file.source.kind === "blob" || file.size === undefined || source.size >= file.size;
    if (!whole) {
      const start = "suffix" in range ? Math.max(0, (file.size ?? source.size) - source.size) : range.start;
      return { bytes: new Uint8Array(await source.arrayBuffer()), start, total: file.size, partial: true };
    }
    const total = source.size;
    const start = "suffix" in range ? Math.max(0, total - range.suffix) : Math.min(range.start, total);
    const end = "suffix" in range ? total : Math.min(range.end + 1, total);
    return { bytes: new Uint8Array(await source.slice(start, end).arrayBuffer()), start, total, partial: true };
  }
  const header = "suffix" in range ? `bytes=-${range.suffix}` : `bytes=${range.start}-${range.end}`;
  const response = await fetch(source, { headers: { Range: header }, signal, credentials: "same-origin", referrerPolicy: "no-referrer" });
  if (response.status === 206) {
    const match = /^bytes (\d+)-(\d+)\/(\d+|\*)$/u.exec(response.headers.get("content-range") ?? "");
    if (match) {
      const cap = "suffix" in range ? range.suffix : range.end - range.start + 1;
      const { bytes } = await readCapped(response, cap, signal);
      return { bytes, start: Number(match[1]), total: match[3] === "*" ? file.size : Number(match[3]), partial: true };
    }
  }
  if (!response.ok) throw new PreviewUnavailable(`status ${response.status}`);
  // The range was ignored, or can't be read here: take the start only.
  const cap = "suffix" in range ? range.suffix : range.end - range.start + 1;
  const { bytes, truncated } = await readCapped(response, cap, signal);
  const length = Number(response.headers.get("content-length"));
  return { bytes, start: 0, total: Number.isFinite(length) && length > 0 ? length : truncated ? file.size : bytes.length, partial: false };
}

/** Fetches a whole image or PDF, up to `limit` bytes; past it, `PreviewTooLarge`. */
export async function fetchWhole(file: PreviewFile, limit: number, signal: AbortSignal): Promise<Uint8Array> {
  if (file.size !== undefined && file.size > limit) throw new PreviewTooLarge(file.size, limit);
  const source = await resolveSource(file, undefined, signal);
  if (source instanceof Blob) {
    if (source.size > limit) throw new PreviewTooLarge(source.size, limit);
    return new Uint8Array(await source.arrayBuffer());
  }
  const response = await fetch(source, { signal, credentials: "same-origin", referrerPolicy: "no-referrer" });
  if (!response.ok) throw new PreviewUnavailable(`status ${response.status}`);
  const length = Number(response.headers.get("content-length"));
  if (Number.isFinite(length) && length > limit) { void response.body?.cancel().catch(() => {}); throw new PreviewTooLarge(length, limit); }
  const { bytes, truncated } = await readCapped(response, limit, signal);
  if (truncated) throw new PreviewTooLarge(file.size, limit);
  return bytes;
}

/** What the sheet shows for the current file. */
export type PreviewState =
  /** `progress` is the engine's download from 0 to 1, when it is known; `opening` follows the download. */
  | { readonly status: "loading"; readonly progress?: number; readonly opening?: boolean }
  | { readonly status: "image"; readonly url: string; readonly actual: boolean }
  | { readonly status: "pdf"; readonly url: string }
  | { readonly status: "text"; readonly text: string; readonly from: number; readonly to: number; readonly total: number | undefined; readonly partial: boolean; readonly end: boolean }
  | { readonly status: "json"; readonly value: unknown }
  | { readonly status: "pages"; readonly kind: "document" | "slides"; readonly page: number; readonly count: number; readonly titles: readonly string[]; readonly url: string | undefined; readonly description: string; readonly failed: boolean; readonly actual: boolean }
  | { readonly status: "sheet"; readonly sheets: readonly string[]; readonly sheet: number; readonly values: OfficeSheetValues | undefined; readonly failed: boolean }
  | { readonly status: "fonts" }
  | { readonly status: "no-viewer" }
  | { readonly status: "too-large"; readonly size: number | undefined; readonly limit: number }
  | { readonly status: "unreadable"; readonly reason: UnreadableReason }
  | { readonly status: "failed" };

/**
 * Loads one file at a time into a state for the sheet. Moving to another
 * file or closing aborts the fetch and revokes the object URL.
 */
export class PreviewLoader {
  readonly #state = signal<PreviewState>({ status: "loading" });
  readonly state: ReadonlySignal<PreviewState> = this.#state;
  #abort: AbortController | undefined;
  #url: string | undefined;
  #file: PreviewFile | undefined;
  #kind: PreviewKind | undefined;
  #text: { text: string; from: number; to: number; total: number | undefined; partial: boolean; end: boolean } | undefined;
  #office: { close(): void } | undefined;
  #render: ((index: number) => Promise<OfficeRenderedPage>) | undefined;
  #values: ((index: number) => Promise<OfficeSheetValues>) | undefined;
  /** Counts page and sheet changes, so a slow render never replaces a later one. */
  #turn = 0;

  constructor(readonly settings: PreviewSettings) {}

  load(file: PreviewFile, kind: PreviewKind): void {
    this.#reset();
    this.#file = file; this.#kind = kind;
    const abort = this.#abort = new AbortController();
    // An Office engine may take longer than a download to arrive, so only the download is timed.
    const office = (OFFICE_KINDS as readonly PreviewKind[]).includes(kind);
    void this.#load(file, kind, office ? abort.signal : AbortSignal.any([abort.signal, AbortSignal.timeout(TIMEOUT)])).catch(error => {
      if (abort.signal.aborted) return;
      this.#state.value = error instanceof PreviewTooLarge ? { status: "too-large", size: error.size, limit: error.limit }
        : error instanceof PreviewUnreadable ? { status: "unreadable", reason: error.reason }
        : (error as { code?: unknown } | null)?.code === "fonts-unavailable" ? { status: "fonts" }
        : { status: "failed" };
    });
  }

  retry(): void { if (this.#file && this.#kind) this.load(this.#file, this.#kind); }

  /** Images and slides: fit to the sheet or show actual size. */
  toggleActual(): void {
    const s = this.#state.peek();
    if (s.status === "image" || (s.status === "pages" && s.kind === "slides")) this.#state.value = { ...s, actual: !s.actual };
  }

  /** Text only, when parts can be fetched: the last chunk. */
  showEnd(): void { void this.#more({ suffix: this.settings.chunk }, true); }

  /** Text only: the next chunk after what is shown. */
  loadMore(): void {
    const t = this.#text;
    if (!t) return;
    void this.#more({ start: t.to, end: t.to + this.settings.chunk - 1 }, false);
  }

  /** Documents and slides: show another page, from 0. */
  page(index: number): void {
    const s = this.#state.peek(), render = this.#render;
    if (s.status !== "pages" || !render || index < 0 || index >= s.count) return;
    void this.#showPage(s, render, index);
  }

  /** Workbooks: show another sheet, from 0. */
  sheet(index: number): void {
    const s = this.#state.peek(), values = this.#values;
    if (s.status !== "sheet" || !values || index < 0 || index >= s.sheets.length) return;
    void this.#showSheet(s, values, index);
  }

  close(): void { this.#reset(); this.#file = undefined; }

  #reset(): void {
    this.#abort?.abort();
    this.#abort = undefined;
    this.#turn++;
    this.#office?.close();
    this.#office = this.#render = this.#values = undefined;
    if (this.#url) URL.revokeObjectURL(this.#url);
    this.#url = undefined;
    this.#text = undefined;
    this.#state.value = { status: "loading" };
  }

  async #load(file: PreviewFile, kind: PreviewKind, signal: AbortSignal): Promise<void> {
    switch (kind) {
      case "image": {
        const bytes = await fetchWhole(file, this.settings.maxImage, signal);
        const type = imageType(bytes);
        if (!type) throw new PreviewUnreadable("damaged");
        if (signal.aborted) return;
        this.#url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
        this.#state.value = { status: "image", url: this.#url, actual: false };
        return;
      }
      case "pdf": {
        if (typeof navigator !== "undefined" && (navigator as Navigator & { pdfViewerEnabled?: boolean }).pdfViewerEnabled === false) {
          this.#state.value = { status: "no-viewer" };
          return;
        }
        const bytes = await fetchWhole(file, this.settings.maxPdf, signal);
        if (!isPdf(bytes)) throw new PreviewUnreadable("damaged");
        if (signal.aborted) return;
        this.#url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
        this.#state.value = { status: "pdf", url: this.#url };
        return;
      }
      case "document":
      case "slides":
      case "sheet": {
        const loader = this.settings.office[OFFICE_LOADER[kind]];
        if (!loader) throw new PreviewUnavailable("no engine");
        const bytes = await fetchWhole(file, this.settings.maxOffice, AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]));
        // Checked before the engine loads, so a file it could not open never fetches one.
        const problem = officeProblem(bytes);
        if (problem) throw new PreviewUnreadable(problem);
        signal.throwIfAborted();
        const blob = new Blob([bytes as BlobPart], { type: file.type ?? "" });
        const onProgress = ({ loaded, total }: OfficeDownloadProgress) => {
          if (signal.aborted || this.#state.peek().status !== "loading" || !total || !(loaded >= 0)) return;
          this.#state.value = loaded >= total ? { status: "loading", opening: true } : { status: "loading", progress: loaded / total };
        };
        const open = async <T extends { close(): void }>(opening: Promise<T>): Promise<T> => {
          const session = await opening;
          if (signal.aborted) { session.close(); signal.throwIfAborted(); }
          this.#office = session;
          return session;
        };
        switch (kind) {
          case "sheet": {
            const engine = await (loader as () => Promise<OfficeWorkbookModule>)();
            signal.throwIfAborted();
            const workbook = await open(engine.openWorkbook(blob, { signal, onProgress }));
            this.#values = index => workbook.values(index);
            await this.#showSheet({ status: "sheet", sheets: workbook.sheets, sheet: 0, values: undefined, failed: false }, this.#values, 0, true);
            return;
          }
          case "slides": {
            const engine = await (loader as () => Promise<OfficePresentationModule>)();
            signal.throwIfAborted();
            const deck = await open(engine.openPresentation(blob, { signal, onProgress }));
            this.#render = index => deck.render(index);
            await this.#showPage({ status: "pages", kind, page: 0, count: deck.slides, titles: deck.titles, url: undefined, description: "", failed: false, actual: false }, this.#render, 0, true);
            return;
          }
          case "document": {
            const engine = await (loader as () => Promise<OfficeDocumentModule>)();
            signal.throwIfAborted();
            const doc = await open(engine.openDocument(blob, { signal, onProgress }));
            this.#render = index => doc.render(index, PAGE_WIDTH);
            await this.#showPage({ status: "pages", kind, page: 0, count: doc.pages, titles: [], url: undefined, description: "", failed: false, actual: false }, this.#render, 0, true);
            return;
          }
        }
        return;
      }
      case "json":
      case "text": {
        const part = await fetchPart(file, { start: 0, end: this.settings.chunk - 1 }, signal);
        const whole = part.total !== undefined && part.bytes.length >= part.total;
        const decoded = decodeText(part.bytes, true, whole);
        if (decoded === undefined) throw new PreviewUnreadable("damaged");
        if (signal.aborted) return;
        if (kind === "json" && whole) {
          try { this.#state.value = { status: "json", value: JSON.parse(decoded.text) }; return; } catch { /* shown as text */ }
        }
        this.#text = { text: decoded.text, from: 0, to: decoded.end, total: part.total, partial: part.partial, end: whole };
        this.#state.value = { status: "text", ...this.#text };
      }
    }
  }

  /** Renders a page to an image URL. The first page's failure fails the preview; a later one is shown on that page. */
  async #showPage(from: Extract<PreviewState, { status: "pages" }>, render: (index: number) => Promise<OfficeRenderedPage>, index: number, first = false): Promise<void> {
    const turn = ++this.#turn;
    if (!first) this.#state.value = { ...from, page: index, failed: false };
    try {
      const { image, description } = await render(index);
      const url = await imageUrl(image);
      if (turn !== this.#turn) { URL.revokeObjectURL(url); return; }
      if (this.#url) URL.revokeObjectURL(this.#url);
      this.#url = url;
      const now = this.#state.peek();
      this.#state.value = { ...from, page: index, url, description, failed: false, actual: now.status === "pages" ? now.actual : from.actual };
    } catch (error) {
      if (first) throw error;
      if (turn === this.#turn) this.#state.value = { ...from, page: index, url: undefined, description: "", failed: true };
    }
  }

  async #showSheet(from: Extract<PreviewState, { status: "sheet" }>, read: (index: number) => Promise<OfficeSheetValues>, index: number, first = false): Promise<void> {
    const turn = ++this.#turn;
    if (!first) this.#state.value = { ...from, sheet: index, values: undefined, failed: false };
    try {
      const values = await read(index);
      if (turn === this.#turn) this.#state.value = { ...from, sheet: index, values, failed: false };
    } catch (error) {
      if (first) throw error;
      if (turn === this.#turn) this.#state.value = { ...from, sheet: index, values: undefined, failed: true };
    }
  }

  async #more(range: Range, end: boolean): Promise<void> {
    const file = this.#file, current = this.#text;
    if (!file || !current?.partial) return;
    this.#abort?.abort();
    const abort = this.#abort = new AbortController();
    try {
      const part = await fetchPart(file, range, AbortSignal.any([abort.signal, AbortSignal.timeout(TIMEOUT)]));
      const total = part.total ?? current.total;
      const reachesEnd = total !== undefined && part.start + part.bytes.length >= total;
      // Continuing where the shown text ends starts on a character boundary.
      const continues = !end && part.start === current.to;
      const decoded = decodeText(part.bytes, part.start === 0 || continues, reachesEnd);
      if (decoded === undefined || abort.signal.aborted) throw new PreviewUnavailable("not text");
      let text = decoded.text, from = part.start + decoded.start;
      const to = part.start + decoded.end;
      if (!continues && from > 0) {
        // A part from the middle starts at the next whole line.
        const cut = text.indexOf("\n");
        if (cut >= 0 && cut < text.length - 1) { from += new TextEncoder().encode(text.slice(0, cut + 1)).length; text = text.slice(cut + 1); }
      }
      this.#text = continues
        ? { text: current.text + text, from: current.from, to, total, partial: part.partial, end: reachesEnd }
        : { text, from, to, total, partial: part.partial, end: reachesEnd };
      this.#state.value = { status: "text", ...this.#text };
    } catch {
      if (!abort.signal.aborted) this.#state.value = { status: "failed" };
    }
  }
}
