import type { Entity, Field, KeyText, Messages, RegionalFormats, Value } from "@getaster/data";
import { defineMessages } from "../messages/messages.ts";
import { html } from "lit-html";
import type { View } from "../base/element.ts";
import { formatValue } from "./values.ts";
import { formatDate, type DateFormat } from "../date/dates.ts";
import { absoluteTime, formatFigure, isNumericField, localFigure, validateValueFormat, type ValueFormat } from "../format.ts";
import { STATUS_KINDS, type StatusKind } from "../status/glyphs.ts";

const VALUE_TEXT = defineMessages("aster.value", { yes: "Yes" });

export type FieldFormat = { readonly kind: "date"; readonly style?: DateFormat } | ({ readonly kind: "number" } & ValueFormat);
/** A mapped value: its text, and optionally a status glyph with a reason. */
export interface FieldValueMapEntry {
  readonly label: string;
  readonly status?: StatusKind;
  readonly reason?: string;
  /** `both` (default): glyph and text. `icon`: the glyph alone, named by the text. */
  readonly display?: "both" | "icon";
}
export type FieldValueMap = Readonly<Record<string, string | FieldValueMapEntry>>;

/** Checks a value-map entry's `status`, `reason` and `display`. */
export function validateValueStatus(entry: Record<string, unknown>, at: string, fail: (path: string, message: string) => never): void {
  if (entry.status !== undefined && (typeof entry.status !== "string" || !STATUS_KINDS.includes(entry.status as StatusKind))) fail(`${at}.status`, `must be one of ${STATUS_KINDS.join(", ")}`);
  if (entry.reason !== undefined && typeof entry.reason !== "string") fail(`${at}.reason`, "must be a string");
  if (entry.display !== undefined && entry.display !== "both" && entry.display !== "icon") fail(`${at}.display`, "must be both or icon");
  if (entry.display === "icon" && entry.status === undefined) fail(`${at}.display`, "icon needs a status");
}

/** A mapped value's view: its text, with the status glyph in front when it names one. */
export function mappedView(entry: string | FieldValueMapEntry): View | string {
  if (typeof entry === "string") return entry;
  if (!entry.status) return entry.label;
  const icon = entry.display === "icon";
  return html`<span class="aster-value-status"><aster-status-icon .status=${entry.status} .reason=${entry.reason ?? ""}
    .label=${icon ? entry.label : ""} .labelled=${icon}></aster-status-icon>${icon ? "" : html`<span class="aster-value-status-text">${entry.label}</span>`}</span>`;
}
/** Callbacks receive only loaded, visible values in a frozen record projection. */
export interface FieldPresentationContext {
  readonly field: Field | undefined;
  readonly name: string;
  readonly value: Value | undefined;
  readonly entity: Entity;
  readonly key: KeyText;
  /** The page's messages, for Aster's own words in a display. */
  readonly messages?: Messages | undefined;
}
export interface FieldPresentation {
  readonly format?: FieldFormat;
  readonly valueMap?: FieldValueMap;
  readonly formatter?: (context: FieldPresentationContext) => string;
  readonly display?: (context: FieldPresentationContext) => View | string;
  readonly treatment?: "text" | "email";
}
export interface FieldPresentations {
  readonly fields?: Readonly<Record<string, FieldPresentation>>;
  /** Keys match AsterData.Type values, including application semantic types. */
  readonly types?: Readonly<Record<string, FieldPresentation>>;
}

const hiddenScopes = new WeakMap<FieldPresentationContext, ReadonlySet<string>>();
/** Named bindings may load dependencies, but cannot relax a host's mask. */
export function maskPresentationEntity(context: FieldPresentationContext, entity: Entity): Entity {
  const hidden = hiddenScopes.get(context);
  return Object.freeze(Object.fromEntries(Object.entries(entity).filter(([name]) => !hidden?.has(name))));
}

/** Missing members inherit independently; unknown metadata keeps primitive display. */
export function resolveFieldPresentation(field: Field | undefined, name: string, host: FieldPresentations = {}, local?: FieldPresentation): FieldPresentation {
  const semantic = field?.annotations?.["AsterData.Type"];
  const type = typeof semantic === "string" ? semantic : undefined;
  const metadata: FieldPresentation = type?.toLowerCase() === "email" ? { treatment: "email" } : {};
  const result: Record<string, unknown> = {};
  for (const layer of [metadata, type ? host.types?.[type] : undefined, host.fields?.[name], local]) {
    for (const [key, value] of Object.entries(layer ?? {})) if (value !== undefined) result[key] = value;
  }
  return result as FieldPresentation;
}

type LoadedField = FieldPresentationContext & { readonly hidden?: ReadonlySet<string> | undefined; readonly known?: ReadonlySet<string> | undefined; readonly regional?: RegionalFormats | undefined };

function visibleField(context: LoadedField): FieldPresentationContext | undefined {
  if (context.value === undefined || context.hidden?.has(context.name) || context.known && !context.known.has(context.name)) return undefined;
  const entity = Object.freeze(Object.fromEntries(Object.entries(context.entity).filter(([name, value]) => (value === null || ["string", "number", "boolean"].includes(typeof value)) && !context.hidden?.has(name) && (!context.known || context.known.has(name))))) as Entity;
  const safe: FieldPresentationContext = { field: context.field, name: context.name, value: context.value, key: context.key, entity, ...(context.messages ? { messages: context.messages } : {}) };
  if (context.hidden?.size) hiddenScopes.set(safe, new Set(context.hidden));
  return safe;
}

function mappedField(value: Value | undefined, map: FieldValueMap | undefined): string | FieldValueMapEntry | undefined {
  const key = String(value);
  return map && Object.hasOwn(map, key) ? map[key] : undefined;
}

/** Plain label for controls that cannot place markup in their value. */
export function presentedFieldText(context: LoadedField, presentation: FieldPresentation, fallback: string): string {
  const safe = visibleField(context);
  if (!safe) return "";
  if (presentation.formatter) return presentation.formatter(safe);
  const mapped = mappedField(safe.value, presentation.valueMap);
  return (typeof mapped === "string" ? mapped : mapped?.label)
    ?? (presentation.format ? fieldText(safe.field, safe.value, presentation.format, context.regional, context.messages) : fallback);
}

/** Display only: values retain their original types in queries, edits and exports. */
export function presentField(context: LoadedField, presentation: FieldPresentation = {}): View | string {
  const safe = visibleField(context);
  if (!safe) return "";
  if (presentation.display) return presentation.display(safe);
  if (presentation.formatter) return presentation.formatter(safe);
  const mapped = mappedField(context.value, presentation.valueMap);
  if (mapped !== undefined) return mappedView(mapped);
  const text = fieldText(context.field, context.value, presentation.format, context.regional, context.messages);
  if (presentation.treatment === "email" && typeof context.value === "string" && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(context.value)) {
    return html`<a class="aster-field-link" href=${`mailto:${encodeURIComponent(context.value).replace(/%40/gi, "@")}`}>${text}</a>`;
  }
  return text;
}

/** Reject explicit mistakes at their configuration path. Metadata is never validated as configuration. */
export function validateFieldPresentation(value: unknown, path = "fieldPresentation", allowFunctions = true): asserts value is FieldPresentation {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError(`${path} must be an object`);
  for (const [name, member] of Object.entries(value)) {
    const at = `${path}.${name}`;
    if (member === undefined) continue;
    switch (name) {
      case "treatment": if (member !== "text" && member !== "email") throw new TypeError(`${at} must be text or email`); break;
      case "display": case "formatter": if (!allowFunctions || typeof member !== "function") throw new TypeError(`${at} must be a registered callback`); break;
      case "format": {
        if (!member || typeof member !== "object" || !("kind" in member)) throw new TypeError(`${at} must name a format kind`);
        const format = member as FieldFormat;
        switch (format.kind) {
          case "number": { const { kind: _kind, ...options } = format; validateValueFormat(options); break; }
          case "date": if (format.style !== undefined && !["short", "medium", "iso"].includes(format.style)) throw new TypeError(`${at}.style must be short, medium or iso`); break;
          default: throw new TypeError(`${at}.kind must be date or number`);
        }
        break;
      }
      case "valueMap":
        if (!member || typeof member !== "object" || Array.isArray(member) || !Object.values(member).every(v => typeof v === "string" || !!v && typeof v === "object" && "label" in v && typeof v.label === "string")) throw new TypeError(`${at} must map raw values to labels`);
        for (const [raw, entry] of Object.entries(member)) {
          if (typeof entry !== "string") validateValueStatus(entry as Record<string, unknown>, `${at}[${JSON.stringify(raw)}]`, (path, message) => { throw new TypeError(`${path} ${message}`); });
        }
        break;
      default: throw new TypeError(`${at} is not a presentation member`);
    }
  }
}
export function validateFieldPresentations(value: unknown, path = "fieldPresentation", allowFunctions = true): asserts value is FieldPresentations {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError(`${path} must be an object`);
  for (const [key, entries] of Object.entries(value)) {
    if (key !== "fields" && key !== "types") throw new TypeError(`${path}.${key} must be fields or types`);
    if (!entries || typeof entries !== "object" || Array.isArray(entries)) throw new TypeError(`${path}.${key} must be an object`);
    for (const [name, entry] of Object.entries(entries)) validateFieldPresentation(entry, `${path}.${key}.${name}`, allowFunctions);
  }
}

/**
 * A value as display text; `regional` presents dates, times and numbers for
 * the page's region, and `messages` gives Aster's own words in its language.
 */
export function fieldText(field: Field | undefined, value: Value | undefined, format?: FieldFormat, regional?: RegionalFormats, messages?: Messages): string {
  if (value === null || value === undefined) return "";
  if (format?.kind === "date" && field?.type === "Edm.Date" && typeof value === "string") return formatDate(value, format.style, regional);
  if (format?.kind === "number" && isNumericField(field) && (typeof value === "number" || (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))))) return formatFigure(value, format, { field, locale: regional?.locale });
  if (field?.type === "Edm.Boolean") return value ? VALUE_TEXT.in(messages, "yes") : "";
  if (field?.type === "Edm.Date" && typeof value === "string") return formatDate(value, "medium", regional);
  if (field?.type === "Edm.DateTimeOffset" && typeof value === "string") return absoluteTime(value, undefined, { formats: regional });
  if (regional && isNumericField(field) && (typeof value === "number" || typeof value === "string") && !field?.allowedValues?.some(a => a.value === value && a.label)) return localFigure(field, value, regional.locale);
  return formatValue(field, value);
}
