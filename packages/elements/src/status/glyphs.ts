import { html } from "lit-html";
import type { View } from "../base/element.ts";

/** A status a flag can show. Each has its own shape, so it is never colour alone. */
export type StatusKind = "ok" | "warning" | "error" | "info" | "pending" | "unknown";

export const STATUS_KINDS: readonly StatusKind[] = Object.freeze(["ok", "warning", "error", "info", "pending", "unknown"]);

/** 16 by 16 stroked glyphs. Outlines differ (circle, triangle, octagon, dashed circle) as well as the inner mark. */
export const STATUS_GLYPHS: Readonly<Record<StatusKind, View>> = Object.freeze({
  ok: html`<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M5 8.3l2 2 4-4.5"/></svg>`,
  warning: html`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8l6.6 11.7H1.4z"/><path d="M8 6.3v3.3M8 11.6v.1"/></svg>`,
  error: html`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.3 1.5h5.4l3.8 3.8v5.4l-3.8 3.8H5.3l-3.8-3.8V5.3z"/><path d="M6 6l4 4M10 6l-4 4"/></svg>`,
  info: html`<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M8 7.3v4M8 4.8v.1"/></svg>`,
  pending: html`<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" stroke-dasharray="2.2 1.9"/><path d="M8 4.8V8l2.2 1.5"/></svg>`,
  unknown: html`<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M6.1 6.3a1.9 1.9 0 1 1 2.7 1.7c-.5.3-.8.7-.8 1.2v.3M8 11.5v.1"/></svg>`,
});

/** The meter's state marks: the same stroke family, drawn smaller and without an outline. */
export const METER_MARKS = Object.freeze({
  optimum: html`<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.4l2.2 2.2 4.8-5"/></svg>`,
  suboptimum: html`<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.6l5 8.8H1z"/></svg>`,
  poor: html`<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6"/></svg>`,
});
