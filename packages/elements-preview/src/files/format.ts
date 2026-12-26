import { html } from "lit-html";

/** A name too wide for its place loses its middle and keeps its extension. */
export function fileName(name: string, hidden = "ac-sr") {
  const dot = name.lastIndexOf("."), extension = dot > 0 && name.length - dot <= 8 ? name.length - dot : 0;
  const cut = name.length - extension - 4;
  if (cut < 4) return name;
  // The parts are laid out as boxes, which assistive technology reads with a gap between them.
  return html`<span class=${hidden}>${name}</span><span aria-hidden="true">${name.slice(0, cut)}</span><span aria-hidden="true">${name.slice(cut)}</span>`;
}

export function fileSize(host: Element, bytes: number): string {
  const [value, unit] = bytes < 1024 ? [bytes, "byte"] : bytes < 1024 ** 2 ? [bytes / 1024, "kilobyte"]
    : bytes < 1024 ** 3 ? [bytes / 1024 ** 2, "megabyte"] : [bytes / 1024 ** 3, "gigabyte"];
  return new Intl.NumberFormat(host.closest("[lang]")?.getAttribute("lang") || undefined, { style: "unit", unit, unitDisplay: unit === "byte" ? "long" : "short", maximumFractionDigits: 1 }).format(value);
}

const FORMATS: Readonly<Record<string, string>> = {
  "application/pdf": "PDF", "application/json": "JSON", "application/zip": "ZIP", "text/plain": "TXT", "text/csv": "CSV", "text/markdown": "MD", "text/html": "HTML",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "XLSX",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PPTX", "application/msword": "DOC", "application/vnd.ms-excel": "XLS", "application/vnd.ms-powerpoint": "PPT",
};

/** The accepted types as a person names them. Undefined when one has no plain name: a partial list would mislead. */
export function typeNames(host: Element, accept: readonly string[] | undefined, words: { readonly images: string; readonly video: string; readonly audio: string }): string | undefined {
  const names = new Set<string>();
  for (const pattern of accept ?? []) {
    const p = pattern.trim().toLowerCase();
    const name = p === "image/*" ? words.images : p === "video/*" ? words.video : p === "audio/*" ? words.audio
      : FORMATS[p] ?? (/^\.([a-z0-9]+)$/u.exec(p) ?? /^image\/(?:x-)?([a-z0-9]+)(?:\+xml)?$/u.exec(p))?.[1]?.toUpperCase().replace(/^JPG$/u, "JPEG");
    if (!name) return undefined;
    names.add(name);
  }
  return names.size ? new Intl.ListFormat(host.closest("[lang]")?.getAttribute("lang") || undefined, { type: "conjunction" }).format(names) : undefined;
}
