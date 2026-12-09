import { html, nothing, type TemplateResult } from "lit-html";
import { live } from "lit-html/directives/live.js";
import { styles } from "../base/styles.ts";

/** Scalar input chrome shared by record fields and standalone query drafts. */
export function inputView(p: {
  readonly value: string;
  readonly input: (text: string) => void;
  readonly id?: string;
  readonly label?: string;
  readonly type?: string;
  readonly keyboard?: string;
  readonly autocomplete?: string | undefined;
  readonly placeholder?: string;
  readonly readOnly?: boolean;
  readonly disabled?: boolean;
  readonly required?: boolean;
  readonly invalid?: boolean;
  readonly describedBy?: string;
  readonly rows?: number;
  readonly actions?: readonly TemplateResult[];
  readonly preserveDraft?: boolean;
}) {
  const control = p.rows ? html`<textarea id=${p.id ?? nothing} rows=${p.rows} .value=${live(p.value)} ${styles({ "--rows": p.rows })}
      aria-label=${p.label ?? nothing} placeholder=${p.placeholder || nothing} ?readonly=${p.readOnly} ?disabled=${p.disabled}
      aria-required=${p.required ? "true" : nothing} aria-invalid=${p.invalid ? "true" : nothing}
      aria-describedby=${p.describedBy ?? nothing} autocomplete=${p.autocomplete ?? nothing}
      @input=${(e: InputEvent) => p.input((e.target as HTMLTextAreaElement).value)}></textarea>`
      : html`<input id=${p.id ?? nothing} type=${p.type ?? "text"} inputmode=${p.keyboard || nothing} .value=${live(p.value)}
        aria-label=${p.label ?? nothing} placeholder=${p.placeholder || nothing} ?readonly=${p.readOnly} ?disabled=${p.disabled}
        aria-required=${p.required ? "true" : nothing} aria-invalid=${p.invalid ? "true" : nothing}
        aria-describedby=${p.describedBy ?? nothing} autocomplete=${p.autocomplete ?? "off"} ?data-op-ignore=${(p.autocomplete ?? "off").toLowerCase() === "off"} spellcheck="false"
        @focus=${(e: FocusEvent) => p.readOnly && (e.target as HTMLInputElement).select()}
        @input=${(e: InputEvent) => p.input((e.target as HTMLInputElement).value)}>`;
  const frame = `aster-field${p.rows ? " aster-field-prose" : ""}${p.actions?.length ? " aster-field-with-actions" : ""}`;
  if (!p.actions) return html`<label class=${frame} data-ring-owner>${control}</label>`;
  return html`<div class=${frame} data-ring-owner @click=${(event: MouseEvent) => {
    const frame = event.currentTarget as HTMLElement;
    if (event.target === frame) frame.querySelector<HTMLElement>("input, textarea")?.focus();
  }}>${control}${p.actions}</div>`;
}
