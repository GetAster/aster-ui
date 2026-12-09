import { describe, expect, test } from "bun:test";
import type { TemplateResult } from "lit-html";
import { STATUS_GLYPHS, STATUS_KINDS } from "../src/status/glyphs.ts";
import { STATUS_LABEL_DEFAULTS, STATUS_TONES, validateStatusIconLabels, validateStatusKind } from "../src/status/config.ts";
import { validateGridPresentation } from "../src/grid/appearance.ts";
import { validateFieldPresentation } from "../src/field/presentation.ts";

const markup = (kind: (typeof STATUS_KINDS)[number]) => (STATUS_GLYPHS[kind] as TemplateResult).strings.join("");

describe("status icon vocabulary", () => {
  test("six statuses, each with its own glyph, word and tone", () => {
    expect(STATUS_KINDS).toEqual(["ok", "warning", "error", "info", "pending", "unknown"]);
    expect(new Set(STATUS_KINDS.map(markup)).size).toBe(STATUS_KINDS.length);
    expect(STATUS_LABEL_DEFAULTS).toEqual({ ok: "OK", warning: "Warning", error: "Error", info: "Information", pending: "Pending", unknown: "Unknown" });
    expect(STATUS_TONES).toEqual({ ok: "positive", warning: "caution", error: "negative", info: "neutral", pending: "neutral", unknown: "neutral" });
  });

  test("the error outline differs from the ok outline, so they part without colour", () => {
    const outline = (kind: "ok" | "error") => markup(kind).match(/<(circle|path)[^>]*>/)?.[0];
    expect(outline("ok")).not.toBe(outline("error"));
  });

  test("statuses and words are checked", () => {
    expect(validateStatusKind("warning")).toBe("warning");
    expect(() => validateStatusKind("danger")).toThrow("status must be one of ok, warning, error, info, pending, unknown");
    expect(validateStatusIconLabels({ warning: "Avertissement" })).toEqual({ warning: "Avertissement" });
    expect(() => validateStatusIconLabels({ danger: "x" })).toThrow("label 'danger' must be one of");
    expect(() => validateStatusIconLabels({ ok: 1 })).toThrow("labels.ok must be a string");
  });
});

describe("value-map status entries", () => {
  const grid = (entry: unknown) => () => validateGridPresentation({ columns: { flag: { valueMap: { late: entry } } } });
  const field = (entry: unknown) => () => validateFieldPresentation({ valueMap: { late: entry } });

  test("a grid value map takes a status, a reason and a display", () => {
    expect(grid({ label: "Late", tone: "caution", status: "warning", reason: "Due date passed", display: "icon" })).not.toThrow();
    expect(grid({ label: "Late", status: "danger" })).toThrow('columns["flag"].valueMap["late"].status');
    expect(grid({ label: "Late", status: "warning", reason: 3 })).toThrow('columns["flag"].valueMap["late"].reason');
    expect(grid({ label: "Late", status: "warning", display: "glyph" })).toThrow('columns["flag"].valueMap["late"].display');
    expect(grid({ label: "Late", display: "icon" })).toThrow("icon needs a status");
  });

  test("field presentation value maps check the same members", () => {
    expect(field({ label: "Late", status: "warning", reason: "Due date passed" })).not.toThrow();
    expect(field({ label: "Late", status: "danger" })).toThrow('valueMap["late"].status');
    expect(field({ label: "Late", display: "icon" })).toThrow("icon needs a status");
  });
});
