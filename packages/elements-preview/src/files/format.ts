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
