import { html, nothing, type TemplateResult } from "lit-html";
import { live } from "lit-html/directives/live.js";
import { styles } from "../base/styles.ts";
import { anchorName } from "../overlay/anchor.ts";

/** Scalar input chrome shared by record fields and standalone query drafts. */
export function inputView(p: {
  readonly value: string;
  readonly input: (text: string, event: InputEvent) => void;
  readonly id?: string;
  readonly label?: string;
  readonly type?: string;
  readonly keyboard?: string;
  readonly direction?: "auto" | "ltr" | "rtl" | undefined;
  readonly autocomplete?: string | undefined;
  readonly placeholder?: string;
  readonly readOnly?: boolean;
  readonly disabled?: boolean;
  readonly required?: boolean;
  readonly invalid?: boolean;
  readonly describedBy?: string;
  readonly rows?: number;
  /** Native form participation, for a field with no edit model: the input's own `name`, `required` and `maxlength`. */
  readonly form?: { readonly name: string; readonly required: boolean; readonly maxLength: number | undefined };
  readonly actions?: readonly TemplateResult[];
  readonly preserveDraft?: boolean;
  readonly combobox?: {
    readonly listId: string;
    readonly open: boolean;
    readonly active: string | undefined;
    readonly keydown: (event: KeyboardEvent) => void;
  } | undefined;
}) {
  const combo = p.combobox;
  const control = p.rows ? html`<textarea id=${p.id ?? nothing} rows=${p.rows} dir=${p.direction ?? nothing} .value=${live(p.value)} ${styles({ "--rows": p.rows })}
      aria-label=${p.label ?? nothing} placeholder=${p.placeholder || nothing} ?readonly=${p.readOnly} ?disabled=${p.disabled}
      aria-required=${p.required ? "true" : nothing} aria-invalid=${p.invalid ? "true" : nothing}
      aria-describedby=${p.describedBy ?? nothing} autocomplete=${p.autocomplete ?? nothing}
      name=${p.form?.name || nothing} ?required=${p.form?.required} maxlength=${p.form?.maxLength ?? nothing}
      @input=${(e: InputEvent) => p.input((e.target as HTMLTextAreaElement).value, e)}></textarea>`
      : html`<input id=${p.id ?? nothing} type=${p.type ?? "text"} inputmode=${p.keyboard || nothing} dir=${p.direction ?? nothing} .value=${live(p.value)}
        aria-label=${p.label ?? nothing} placeholder=${p.placeholder || nothing} ?readonly=${p.readOnly} ?disabled=${p.disabled}
        aria-required=${p.required ? "true" : nothing} aria-invalid=${p.invalid ? "true" : nothing}
        aria-describedby=${p.describedBy ?? nothing} autocomplete=${p.autocomplete ?? "off"} ?data-op-ignore=${(p.autocomplete ?? "off").toLowerCase() === "off"} spellcheck="false"
        name=${p.form?.name || nothing} ?required=${p.form?.required} maxlength=${p.form?.maxLength ?? nothing}
        @focus=${(e: FocusEvent) => p.readOnly && (e.target as HTMLInputElement).select()}
        role=${combo ? "combobox" : nothing} ?data-text-suggestions=${combo !== undefined} aria-expanded=${combo?.open ?? nothing}
        aria-controls=${combo?.listId ?? nothing} aria-autocomplete=${combo ? "list" : nothing}
        aria-activedescendant=${combo?.active ?? nothing} @keydown=${combo?.keydown}
        @input=${(e: InputEvent) => p.input((e.target as HTMLInputElement).value, e)}>`;
  const frame = `aster-field${p.rows ? " aster-field-prose" : ""}${p.actions?.length ? " aster-field-with-actions" : ""}`;
  if (!p.actions) return html`<label class=${frame} data-ring-owner>${control}</label>`;
  return html`<div class=${frame} data-ring-owner ${styles(combo && p.id ? anchorName(p.id) : {})} @click=${(event: MouseEvent) => {
    const frame = event.currentTarget as HTMLElement;
    if (event.target === frame) frame.querySelector<HTMLElement>("input, textarea")?.focus();
  }}>${control}${p.actions}</div>`;
}
