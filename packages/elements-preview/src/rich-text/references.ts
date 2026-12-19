import { compositeTypes as t } from "@getaster/elements";
import { reservedSchemes, type RichTextReferenceKind, type RichTextReferencePolicy } from "./reference-kinds.ts";

export { canDisplayResolved, referenceType, type RichTextReferenceKind, type RichTextReferencePolicy } from "./reference-kinds.ts";


export interface RichTextUploadContext {
  readonly signal: AbortSignal;
  /** Report upload progress from 0 through 100. */
  readonly progress: (percent: number) => void;
}

export interface RichTextResolveContext {
  readonly signal: AbortSignal;
  /** `preview` when a conversation previews an attachment; it may want only `range`. */
  readonly kind: RichTextReferenceKind | "preview";
  /**
   * With `preview`, the part of the file wanted: bytes `start` to `end`
   * inclusive, or the last `suffix` bytes. A resolver may return just that
   * part as a `Blob`, the whole file, a URL, or `undefined` when it can't.
   */
  readonly range?: { readonly start: number; readonly end: number } | { readonly suffix: number };
}

export interface RichTextAttachments extends RichTextReferencePolicy {
  readonly upload?: ((file: File, context: RichTextUploadContext) => Promise<string>) | undefined;
  readonly resolve?: ((reference: string, context: RichTextResolveContext) => string | Blob | undefined | Promise<string | Blob | undefined>) | undefined;
}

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

