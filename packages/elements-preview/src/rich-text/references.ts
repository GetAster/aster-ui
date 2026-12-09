import { compositeTypes as t } from "@getaster/elements";

export type RichTextReferenceKind = "image" | "link";

export interface RichTextReferencePolicy {
  readonly referenceSchemes?: readonly string[] | undefined;
  readonly remoteImages?: boolean | undefined;
}

export interface RichTextUploadContext {
  readonly signal: AbortSignal;
  /** Report upload progress from 0 through 100. */
  readonly progress: (percent: number) => void;
}

export interface RichTextResolveContext {
  readonly signal: AbortSignal;
  readonly kind: RichTextReferenceKind;
}

export interface RichTextAttachments extends RichTextReferencePolicy {
  readonly upload?: ((file: File, context: RichTextUploadContext) => Promise<string>) | undefined;
  readonly resolve?: ((reference: string, context: RichTextResolveContext) => string | Blob | undefined | Promise<string | Blob | undefined>) | undefined;
}

const reservedSchemes = new Set(["http", "https", "mailto", "javascript", "vbscript", "data", "blob", "file", "about"]);
const schemeName = t.refine(t.string, "application reference scheme", value =>
  /^[a-z][a-z0-9+.-]*$/iu.test(value) && !reservedSchemes.has(value.toLowerCase()), { pattern: "^[a-zA-Z][a-zA-Z0-9+.-]*$" });
export const attachmentConfig = t.object({
  referenceSchemes: t.optional(t.array(schemeName)),
  remoteImages: t.optional(t.boolean),
  upload: t.optional(t.custom<NonNullable<RichTextAttachments["upload"]>>("upload callback",
    (value): value is NonNullable<RichTextAttachments["upload"]> => typeof value === "function")),
  resolve: t.optional(t.custom<NonNullable<RichTextAttachments["resolve"]>>("reference resolver",
    (value): value is NonNullable<RichTextAttachments["resolve"]> => typeof value === "function")),
});

const raster = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"]);
export const isRaster = (value: Blob): boolean => raster.has(value.type.toLowerCase());

export function referenceType(value: string, kind: RichTextReferenceKind, policy?: RichTextReferencePolicy): "public" | "application" | undefined {
  if (/[\u0000-\u0020\u007f<>\\]/u.test(value)) return;
  const prefix = /^([a-z][a-z0-9+.-]*):(.+)$/iu.exec(value);
  const scheme = prefix?.[1]?.toLowerCase();
  if (!scheme) return;
  if (scheme === "http" || scheme === "https") {
    return /^https?:\/\//iu.test(value) && URL.canParse(value) ? "public" : undefined;
  }
  if (scheme === "mailto") return kind === "link" ? "public" : undefined;
  if (!reservedSchemes.has(scheme) && policy?.referenceSchemes?.some(allowed => allowed.toLowerCase() === scheme)) return "application";
}

export function canDisplayResolved(url: string, kind: RichTextReferenceKind): boolean {
  if (/^blob:/iu.test(url)) return URL.canParse(url);
  // Authenticated inline images use a raster Blob. Other URLs can be downloaded as links.
  return kind === "link" && referenceType(url, kind) === "public" && !/^mailto:/iu.test(url);
}
