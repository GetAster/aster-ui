import { AsterElement, Dialog, Menu, compositeTypes as t, define, messagesOf, inlineStep, type View } from "@getaster/elements";
import { html, svg, nothing } from "lit-html";
import { keyed } from "lit-html/directives/keyed.js";
import { ref } from "lit-html/directives/ref.js";
import type { mountWordgard } from "./wordgard.ts";
import type { RichTextRange, RichTextSnapshot } from "./ranges.ts";
import type { RichTextAction, RichTextFormat, RichTextSettings, RichTextToggle, RichTextToolbar } from "./settings.ts";
import { isRichTextToggle, richTextFormats } from "./settings.ts";
import { attachmentConfig, type RichTextAttachments, type RichTextReferenceKind } from "./references.ts";
import { imageFailureMessage } from "./image-preview.ts";
import { RICH_TEXT_TEXT } from "./text.ts";
import type { AttachmentStatus } from "./media.ts";
export type { RichTextAttachments, RichTextReferenceKind, RichTextReferencePolicy, RichTextResolveContext, RichTextUploadContext } from "./references.ts";
export { RichMarkdown } from "./reader.ts";
export type { RichTextFormat, RichTextSettings } from "./settings.ts";
export type { RichTextRange, RichTextSnapshot } from "./ranges.ts";
export { describeRichText } from "./description.ts";
export { markdownToHtml, markdownToRichHtml, richHtmlToMarkdown } from "./markdown.ts";

const controls = {
  link: { key: "insertLink", icon: svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 10l4-4M5 7L3 9a2.8 2.8 0 0 0 4 4l2-2m2-2 2-2a2.8 2.8 0 0 0-4-4L7 5"/></svg>` },
  image: { key: "insertImage", icon: svg`<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="10" rx="1"/><path d="m2 11 3.5-3.5L8 10l2.5-3 3.5 4"/><circle cx="6" cy="6" r=".5"/></svg>` },
  bold: { key: "bold", icon: svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 2.5h4a2.75 2.75 0 0 1 0 5.5h-4m0-5.5v11h4.8a2.75 2.75 0 1 0 0-5.5"/></svg>` },
  italic: { key: "italic", icon: svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M7 2.5h6m-3 0-4 11m-3 0h6"/></svg>` },
  strikethrough: { key: "strikethrough", icon: svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M12 4.5C11 2 4.5 2.2 4.5 5.4c0 3.5 7 1.7 7 5.4 0 3.1-6.7 3.3-8 .9M2 8h12"/></svg>` },
  bulletList: { key: "bulletList", icon: svg`<svg viewBox="0 0 16 16" aria-hidden="true" data-mirror><path d="M6 4h8M6 8h8m-8 4h8M2.5 4h.5M2.5 8h.5m-.5 4H3"/></svg>` },
  orderedList: { key: "orderedList", icon: svg`<svg viewBox="0 0 16 16" aria-hidden="true" data-mirror><path d="M6 4h8M6 8h8m-8 4h8M2 2h1v4M1.5 8.5C4 7 4.5 10 2 11l-1 1h3"/></svg>` },
  blockquote: { key: "blockquote", icon: svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.5 5A4.5 4.5 0 0 0 3 9v2.5h3.5V8H3.4m10.1-3A4.5 4.5 0 0 0 10 9v2.5h3.5V8h-3.1"/></svg>` },
  inlineCode: { key: "inlineCode", icon: svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 5-3 3 3 3m7-6 3 3-3 3M9 3.5l-2 9"/></svg>` },
  codeBlock: { key: "codeBlock", icon: svg`<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="m6.2 5.8-2 2.2 2 2.2m3.6-4.4 2 2.2-2 2.2"/></svg>` },
  undo: { key: "undo", icon: svg`<svg viewBox="0 0 16 16" aria-hidden="true" data-mirror><path d="m5 3-3 3 3 3M2 6h7a4 4 0 0 1 0 8H6.5"/></svg>` },
  redo: { key: "redo", icon: svg`<svg viewBox="0 0 16 16" aria-hidden="true" data-mirror><path d="m11 3 3 3-3 3m3-3H7a4 4 0 0 0 0 8h2.5"/></svg>` },
  clear: { key: "clear", icon: svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5h9M8.5 2.5 6 11M3.5 11h4.3m2.2-.5 4.5 4m0-4L10 14.5"/></svg>` },
} as const;
const headingLabel = (el: Element, level: number): string => level > 0 && level < 7 ? RICH_TEXT_TEXT.text(el, "heading", { level }) : RICH_TEXT_TEXT.text(el, "paragraph");
const format = t.custom("formatting option", (value): value is RichTextFormat =>
  (richTextFormats as readonly unknown[]).includes(value), { enum: richTextFormats });
const contentDirection = t.custom("auto, ltr or rtl", (value): value is NonNullable<RichTextSettings["direction"]> =>
  value === "auto" || value === "ltr" || value === "rtl", { enum: ["auto", "ltr", "rtl"] });
type ToolbarControl = RichTextAction | RichTextFormat;
interface ReferenceDialog { readonly kind: RichTextReferenceKind; readonly reference: string; readonly label: string }

/** A controlled editor for a small HTML subset. The host owns storing and validating its value. */
export class RichTextField extends AsterElement {
  static readonly tag = "aster-rich-text";
  static readonly contract = Object.freeze({
    value: t.optional(t.string),
    formats: t.optional(t.array(format)),
    attachments: t.optional(attachmentConfig),
    settings: t.object({
      label: t.string, id: t.optional(t.string), describedBy: t.optional(t.string),
      direction: t.optional(contentDirection),
      disabled: t.optional(t.boolean), readOnly: t.optional(t.boolean),
      required: t.optional(t.boolean), invalid: t.optional(t.boolean),
    }),
  });

  readonly #value = this.prop("");
  readonly #formats = this.prop<readonly RichTextFormat[]>(["bold", "italic"]);
  readonly #settings = this.prop<RichTextSettings>({ label: "Rich text" });
  readonly #toolbar = this.prop<RichTextToolbar>({ active: [], heading: 0, canUndo: false, canRedo: false, canClear: false });
  readonly #toolbarStop = this.prop<ToolbarControl>("bold");
  readonly #styleMenu = this.prop<Menu | undefined>(undefined);
  readonly #setStyleMenu = (element?: Element) => {
    this.#styleMenu.value = element instanceof Menu ? element : undefined;
  };
  readonly #attachments = this.prop<RichTextAttachments | undefined>(undefined);
  readonly #failedImages = this.prop(0);
  readonly #attachmentStatus = this.prop<AttachmentStatus | undefined>(undefined);
  readonly #referenceDialog = this.prop<ReferenceDialog | undefined>(undefined);
  #loadedAttachments: RichTextAttachments | undefined;
  readonly #loading = this.prop(true);
  readonly #failed = this.prop(false);
  #editor: ReturnType<typeof mountWordgard> | undefined;
  #module?: typeof import("./wordgard.ts");
  #loadedValue?: string;
  #loadedFormats?: readonly RichTextFormat[];
  #appliedSettings?: string;
  #pending = false;

  get value(): string { return this.#value.value; }
  set value(value: string) { this.#value.value = value; }
  get formats(): readonly RichTextFormat[] { return this.#formats.value; }
  set formats(formats: readonly RichTextFormat[]) {
    const next = [...new Set(formats)];
    if (!next.every(format.validate)) throw new TypeError("Unknown rich text format.");
    if (!sameFormats(next, this.#formats.peek())) this.#formats.value = next;
  }
  get settings(): RichTextSettings { return this.#settings.value; }
  set settings(settings: RichTextSettings) {
    if (settings.direction !== undefined && !contentDirection.validate(settings.direction)) throw new TypeError("Invalid rich text content direction.");
    this.#settings.value = settings;
  }

  get attachments(): RichTextAttachments | undefined { return this.#attachments.value; }
  set attachments(attachments: RichTextAttachments | undefined) {
    if (attachments !== undefined && !attachmentConfig.validate(attachments)) throw new TypeError("Invalid rich text attachment configuration.");
    this.#attachments.value = attachments;
  }

  override focus(options?: FocusOptions): void {
    if (this.#settings.peek().disabled) return;
    if (this.#editor) this.#editor.focus();
    else super.focus(options);
  }

  /** Returns a plain-text snapshot of the currently loaded editor document. */
  textSnapshot(): RichTextSnapshot | undefined {
    return this.#currentEditor()?.textSnapshot();
  }

  /** Focuses and reveals a range from the current snapshot. Equal offsets place the caret. */
  selectTextRange(snapshot: RichTextSnapshot, range: RichTextRange): boolean {
    return this.#currentEditor()?.selectTextRange(snapshot, range) ?? false;
  }

  #currentEditor(): ReturnType<typeof mountWordgard> | undefined {
    if (!this.isConnected || this.#settings.peek().disabled || this.#loadedValue !== this.#value.peek()
      || this.#loadedFormats !== this.#formats.peek() || this.#loadedAttachments !== this.#attachments.peek()) return undefined;
    return this.#editor;
  }

  override disconnectedCallback(): void {
    this.#editor?.destroy();
    this.#editor = undefined;
    super.disconnectedCallback();
  }

  protected render(): View {
    const { disabled, readOnly, invalid } = this.settings;
    const formats = this.formats;
    const toolbar = this.#toolbar.value;
    const unavailable = this.#loading.value || this.#failed.value;
    const hasHeading = formats.includes("heading");
    const toggles = formats.filter(isRichTextToggle);
    const references = formats.filter((name): name is RichTextReferenceKind => name === "image" || name === "link");
    const dialog = this.#referenceDialog.value;
    const attachmentStatus = this.#attachmentStatus.value;
    const status = [attachmentStatus?.message, imageFailureMessage(this.#failedImages.value, messagesOf(this))].filter(Boolean).join(" ");
    const hasClear = formats.some(name => ["bold", "italic", "strikethrough", "inlineCode"].includes(name));
    const enabled: ToolbarControl[] = unavailable ? [] : [
      ...(toolbar.canUndo ? ["undo" as const] : []), ...(toolbar.canRedo ? ["redo" as const] : []),
      ...(hasHeading ? ["heading" as const] : []), ...toggles, ...references,
      ...(hasClear && toolbar.canClear ? ["clear" as const] : []),
    ];
    const preferred = this.#toolbarStop.value;
    const stop = enabled.includes(preferred) ? preferred : enabled[0];
    this.#value.value;
    this.#attachments.value;
    return html`<div class="aster-rich-text" ?data-invalid=${invalid} ?data-disabled=${disabled}>
      ${!readOnly && !disabled ? html`
        <div class="aster-rich-text-actions" role="toolbar" aria-label=${RICH_TEXT_TEXT.text(this, "textFormatting")} aria-keyshortcuts="Alt+F10"
          @keydown=${this.#toolbarKeys}>
          <div class="aster-rich-text-action-group">
            ${this.#button("undo", stop, unavailable || !toolbar.canUndo)}
            ${this.#button("redo", stop, unavailable || !toolbar.canRedo)}
          </div>
          ${hasHeading ? this.#headingButton(toolbar.heading, stop === "heading", unavailable) : nothing}
          ${toggles.map(name => this.#button(name, stop, unavailable, toolbar.active.includes(name)))}
          ${references.map(name => this.#button(name, stop, unavailable))}
          ${hasClear ? this.#button("clear", stop, unavailable || !toolbar.canClear) : nothing}
        </div>
        ${hasHeading ? html`<aster-menu ${ref(this.#setStyleMenu)}></aster-menu>` : nothing}` : nothing}
      <div class="aster-rich-text-input" aria-busy=${String(this.#loading.value)}
        @keydown=${this.#editorKeys}></div>
      ${references.length ? html`<aster-dialog class="aster-rich-text-reference-dialog"
        .title=${RICH_TEXT_TEXT.text(this, dialog?.kind === "link" ? "linkTitle" : "imageTitle")} .showCloseButton=${true}
        .content=${dialog ? keyed(dialog, this.#referenceForm(dialog)) : nothing}
        @close=${() => { this.#referenceDialog.value = undefined; this.#editor?.closeMedia(); }}>
      </aster-dialog>` : nothing}
      <div class="aster-rich-text-feedback">
        <div class="aster-rich-text-status aster-hint" role="status">${status}${attachmentStatus?.href ? html` <a href=${attachmentStatus.href} target="_blank" rel="noopener noreferrer">${RICH_TEXT_TEXT.text(this, "openAttachment")}</a>` : nothing}</div>
        ${attachmentStatus?.busy ? html`<aster-button .label=${RICH_TEXT_TEXT.text(this, "cancelUploads")} @click=${() => this.#editor?.cancelUploads()}></aster-button>` : nothing}
      </div>
      ${this.#failed.value ? html`<p class="aster-rich-text-error" role="alert">${RICH_TEXT_TEXT.text(this, "editorFailed")}</p>` : nothing}
    </div>`;
  }

  #button(name: RichTextAction | RichTextToggle | RichTextReferenceKind, stop: ToolbarControl | undefined, disabled: boolean, pressed?: boolean): View {
    const { key, icon } = controls[name];
    const label = RICH_TEXT_TEXT.text(this, key);
    return html`<button type="button" data-rich-text-control tabindex=${stop === name ? 0 : -1}
      aria-label=${label} title=${label} @focus=${() => { this.#toolbarStop.value = name; }}
      aria-pressed=${pressed === undefined ? nothing : String(pressed)} ?disabled=${disabled}
      @pointerdown=${(event: PointerEvent) => event.preventDefault()}
      @click=${(event: MouseEvent) => {
        if (name === "link" || name === "image") {
          this.#showReference(name, event.currentTarget as HTMLButtonElement);
          return;
        }
        if (name === "undo" || name === "redo" || name === "clear") this.#editor?.action(name);
        else this.#editor?.toggle(name);
      }}>${icon}</button>`;
  }

  #showReference(kind: RichTextReferenceKind, opener: HTMLElement): void {
    const selection = this.#editor?.beginMedia(kind);
    if (!selection) return;
    this.#referenceDialog.value = { kind, ...selection };
    queueMicrotask(() => this.querySelector<Dialog>(".aster-rich-text-reference-dialog")?.show(opener));
  }

  #referenceForm(dialog: ReferenceDialog): View {
    return html`<form class="aster-rich-text-reference-form" @submit=${(event: SubmitEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const form = event.currentTarget as HTMLFormElement;
      const values = new FormData(form);
      const input = form.elements.namedItem("reference") as HTMLInputElement;
      const valid = this.#editor?.insertMedia(dialog.kind, String(values.get("reference") ?? "").trim(), String(values.get("label") ?? ""));
      input.setCustomValidity(valid ? "" : RICH_TEXT_TEXT.text(this, "badReferenceInput"));
      if (!valid) { input.reportValidity(); return; }
      this.querySelector<Dialog>(".aster-rich-text-reference-dialog")?.close();
    }}>
      <label>${RICH_TEXT_TEXT.text(this, "referenceLabel")} <input name="reference" .value=${dialog.reference} required
        @input=${(event: InputEvent) => (event.target as HTMLInputElement).setCustomValidity("")}></label>
      <label>${RICH_TEXT_TEXT.text(this, dialog.kind === "image" ? "altText" : "linkText")} <input name="label" .value=${dialog.label}></label>
      ${this.attachments?.upload ? html`<label>${RICH_TEXT_TEXT.text(this, "uploadFiles")} <input type="file" multiple @change=${(event: Event) => {
        const files = [...((event.target as HTMLInputElement).files ?? [])];
        if (!files.length) return;
        this.#editor?.upload(files);
        this.querySelector<Dialog>(".aster-rich-text-reference-dialog")?.close();
      }}></label>` : nothing}
      <aster-button .type=${"submit"} .label=${RICH_TEXT_TEXT.text(this, "apply")} .variant=${"primary"}></aster-button>
    </form>`;
  }

  #headingButton(level: number, tabStop: boolean, disabled: boolean): View {
    const label = headingLabel(this, level);
    const opened = this.#styleMenu.value?.opened.value ?? false;
    return html`<button type="button" class="aster-rich-text-style" data-rich-text-control
      tabindex=${tabStop ? 0 : -1} ?disabled=${disabled}
      aria-label=${RICH_TEXT_TEXT.text(this, "textStyleLabel", { label })} aria-haspopup="menu" aria-expanded=${String(opened)}
      @focus=${() => { this.#toolbarStop.value = "heading"; }}
      @click=${(event: MouseEvent) => {
        const menu = this.#styleMenu.peek();
        if (!menu) return;
        if (menu.opened.peek()) { menu.close(); return; }
        menu.openFrom(event.currentTarget as HTMLElement, Array.from({ length: 7 }, (_, next) => ({
          kind: "radio" as const, label: headingLabel(this, next), checked: next === level,
          run: () => { menu.close(); this.#editor?.setHeading(next); },
        })), RICH_TEXT_TEXT.text(this, "textStyle"));
      }}>${label}
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 6.5 3.5 3.5 3.5-3.5"/></svg>
    </button>`;
  }

  readonly #editorKeys = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing || !event.altKey || event.ctrlKey || event.metaKey || event.key !== "F10") return;
    const target = this.querySelector<HTMLButtonElement>("[data-rich-text-control][tabindex='0']");
    if (!target) return;
    event.preventDefault();
    event.stopPropagation();
    target.focus();
  };

  readonly #toolbarKeys = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.focus();
      return;
    }
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const toolbar = event.currentTarget as HTMLElement;
    const controls = [...toolbar.querySelectorAll<HTMLButtonElement>("[data-rich-text-control]:not(:disabled)")];
    const current = controls.indexOf(event.target as HTMLButtonElement);
    if (current < 0) return;
    const forward = inlineStep(event.key, toolbar) > 0;
    const next = event.key === "Home" ? 0 : event.key === "End" ? controls.length - 1
      : (current + (forward ? 1 : -1) + controls.length) % controls.length;
    event.preventDefault();
    event.stopPropagation();
    controls[next]?.focus();
  };

  protected override updated(): void {
    const host = this.querySelector<HTMLElement>(".aster-rich-text-input")!;
    if (!this.#module) {
      if (this.#pending || this.#failed.peek()) return;
      this.#pending = true;
      void import("./wordgard.ts").then(module => {
        this.#module = module;
        if (this.isConnected) this.updated();
      }).catch(() => { this.#failed.value = true; this.#loading.value = false; })
        .finally(() => { this.#pending = false; });
      return;
    }
    const settings = this.#settings.peek(), formats = this.#formats.peek(), value = this.#value.peek();
    const attributes = JSON.stringify(settings);
    const attachments = this.#attachments.peek();
    if (!this.#editor || this.#loadedValue !== value || this.#loadedFormats !== formats || this.#loadedAttachments !== attachments) {
      const hadFocus = this.#editor?.hasFocus() || document.activeElement === this;
      this.#editor?.destroy();
      this.#attachmentStatus.value = undefined;
      this.#failedImages.value = 0;
      this.querySelector<Dialog>(".aster-rich-text-reference-dialog")?.close();
      this.#editor = this.#module.mountWordgard(host, value, settings, formats, next => {
        const { disabled, readOnly } = this.#settings.peek();
        if (disabled || readOnly || next === this.#value.peek() || this.#loadedValue !== this.#value.peek()
          || this.#attachments.peek() !== attachments || this.#formats.peek() !== formats) return;
        this.#loadedValue = next;
        this.#value.value = next;
        this.emit("value-change", { value: next }, { cancelable: false });
      }, toolbar => {
        const previous = this.#toolbar.peek();
        if (previous.heading !== toolbar.heading || previous.canUndo !== toolbar.canUndo || previous.canRedo !== toolbar.canRedo
          || previous.canClear !== toolbar.canClear || !sameFormats(previous.active, toolbar.active)) this.#toolbar.value = toolbar;
      }, attachments, status => { this.#attachmentStatus.value = status; }, count => { this.#failedImages.value = count; }, () => messagesOf(this));
      if (hadFocus && !settings.disabled) this.#editor.focus();
      this.#loadedValue = value;
      this.#loadedFormats = formats;
      this.#loadedAttachments = attachments;
      this.#appliedSettings = attributes;
      this.#loading.value = false;
    } else if (this.#appliedSettings !== attributes) {
      this.#appliedSettings = attributes;
      if (settings.disabled || settings.readOnly) this.querySelector<Dialog>(".aster-rich-text-reference-dialog")?.close();
      this.#editor.configure(settings);
    }
  }
}

function sameFormats(left: readonly RichTextFormat[], right: readonly RichTextFormat[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

define(RichTextField.tag, RichTextField);
