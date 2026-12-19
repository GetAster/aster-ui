// DOM-free: the preview loader and its tests use these without the element base.
export type RichTextReferenceKind = "image" | "link";

export interface RichTextReferencePolicy {
  readonly referenceSchemes?: readonly string[] | undefined;
  readonly remoteImages?: boolean | undefined;
}

export const reservedSchemes = new Set(["http", "https", "mailto", "javascript", "vbscript", "data", "blob", "file", "about"]);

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
