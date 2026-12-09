import type { Preferences } from "@getaster/data";
import { AsterElement, compositeTypes as t, define, type View } from "@getaster/elements";
import { Command } from "@getaster/data";
import type { Signal } from "@preact/signals-core";
import { html, svg, nothing } from "lit-html";
import { keyed } from "lit-html/directives/keyed.js";
import { live } from "lit-html/directives/live.js";
import { unsafeHTML } from "lit-html/directives/unsafe-html.js";
import { richTextFormats, type RichTextFormat } from "../rich-text/settings.ts";
import { attachmentConfig, type RichTextAttachments } from "../rich-text/references.ts";
import type { ConversationSession } from "./session.ts";

export interface ConversationComposerOptions {
  readonly richText?: boolean;
  readonly formats?: readonly RichTextFormat[];
  readonly attachments?: RichTextAttachments;
  readonly focus?: boolean;
  readonly sendLabel?: string;
  readonly draftLabel?: string;
  readonly tone?: "caution";
  readonly secondaryAction?: Command;
}

const options = t.object({
  richText: t.optional(t.boolean),
  formats: t.optional(t.array(t.custom("rich text format", (value): value is RichTextFormat =>
    (richTextFormats as readonly unknown[]).includes(value), { enum: richTextFormats }))),
  attachments: t.optional(attachmentConfig),
  focus: t.optional(t.boolean),
  sendLabel: t.optional(t.string),
  draftLabel: t.optional(t.string),
  tone: t.optional(t.custom("caution", (value): value is "caution" => value === "caution", { const: "caution" })),
  secondaryAction: t.optional(t.instance(Command)),
});
export const composerOptions = t.optional(t.custom("false or conversation composer options", (value): value is false | ConversationComposerOptions =>
  value === false || options.validate(value), { anyOf: [{ const: false }, options.schema!] }));

export type DraftMode = "rich" | "source";
const draftModeKey = "aster-conversation:composer-mode";

export function readDraftMode(preferences: Preferences): DraftMode {
  return preferences.get(draftModeKey) === "source" ? "source" : "rich";
}

/** Remembers `mode` when it differs from what the preferences hold. */
export function rememberDraftMode(preferences: Preferences, mode: DraftMode): void {
  if (readDraftMode(preferences) !== mode) preferences.set(draftModeKey, mode);
}

type RichTextModule = typeof import("@getaster/elements-preview/rich-text");
let loading: Promise<RichTextModule> | undefined;
let loaded: RichTextModule | undefined;
function loadRichText(): Promise<RichTextModule> {
  return loading ??= import("@getaster/elements-preview/rich-text").then(module => loaded = module).catch(error => {
    loading = undefined;
    throw error;
  });
}

const sourceIcon = svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m5 4-4 4 4 4m6-8 4 4-4 4M9 2 7 14"/></svg>`;
const richIcon = svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m2 12 4-9 4 9M3.5 9h5m2.5-4h3m-1.5 0v7"/></svg>`;
export const expandComposerIcon = svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9 2h5v5m0-5-4 4M7 14H2V9m0 5 4-4"/></svg>`;

export class MarkdownBody extends AsterElement {
  readonly #attachments = this.prop<RichTextAttachments | undefined>(undefined);
  get attachments() { return this.#attachments.value; }
  set attachments(value: RichTextAttachments | undefined) { this.#attachments.value = value; }
  readonly #text = this.prop("");
  readonly #module = this.prop<RichTextModule | undefined>(loaded);
  get text() { return this.#text.value; }
  set text(value: string) { this.#text.value = value; }
  override connectedCallback(): void {
    super.connectedCallback();
    if (this.#module.peek()) return;
    void loadRichText().then(module => { if (this.isConnected) this.#module.value = module; }).catch(() => {});
  }
  protected render(): View {
    const module = this.#module.value;
    const attachments = this.attachments;
    return html`<div class="ac-body ac-markdown">${module
      ? attachments ? html`<aster-rich-markdown .value=${this.text} .attachments=${attachments}></aster-rich-markdown>`
        : unsafeHTML(module.markdownToHtml(this.text))
      : this.text}</div>`;
  }
}

const defaultFormats = richTextFormats.filter(format => format !== "image" && format !== "link");

export class MarkdownComposer extends AsterElement {
  readonly #module = this.prop<RichTextModule | undefined>(loaded);
  readonly #failed = this.prop(false);
  readonly #session = this.prop<ConversationSession | undefined>(undefined);
  readonly #options = this.prop<ConversationComposerOptions | undefined>(undefined);
  readonly #mode = this.prop<Signal<DraftMode> | undefined>(undefined);
  readonly #actions = this.prop<View>(nothing);
  #last?: { session: ConversationSession; formats: readonly RichTextFormat[]; attachments: RichTextAttachments | undefined; markdown: string; html: string };
  #loading = false;

  get session() { return this.#session.value; }
  set session(value: ConversationSession | undefined) { this.#session.value = value; }
  get options() { return this.#options.value; }
  set options(value: ConversationComposerOptions | undefined) { this.#options.value = value; }
  get mode() { return this.#mode.value; }
  set mode(value: Signal<DraftMode> | undefined) { this.#mode.value = value; }
  get actions() { return this.#actions.value; }
  set actions(value: View) { this.#actions.value = value; }

  override focus(): void {
    this.querySelector<HTMLElement>("aster-rich-text, textarea")?.focus({ preventScroll: true });
  }

  #selectMode(mode: DraftMode): void {
    if (!this.mode) return;
    this.mode.value = mode;
  }

  protected override updated(): void {
    if (!this.#options.peek()?.richText || this.#module.peek() || this.#failed.peek() || this.#loading) return;
    this.#loading = true;
    void loadRichText().then(module => {
      if (!this.isConnected) return;
      const focused = this.querySelector("textarea") === document.activeElement;
      this.#module.value = module;
      if (focused) queueMicrotask(() => { if (this.isConnected && document.activeElement === document.body) this.focus(); });
    }).catch(() => { if (this.isConnected) this.#failed.value = true; })
      .finally(() => { this.#loading = false; });
  }

  protected render(): View {
    const session = this.session;
    if (!session) return nothing;
    const module = this.#module.value, settings = this.options;
    const selected = settings?.formats ?? defaultFormats;
    const attachments = settings?.attachments;
    const value = session.draft.value;
    const label = settings?.draftLabel ?? `Reply to ${session.title}`;
    const last = this.#last;
    const rich = !!settings?.richText;
    const markup = rich && last?.session === session && last.formats === selected && last.attachments === attachments && last.markdown === value
      ? last.html : rich ? module?.markdownToRichHtml(value, selected, attachments) : undefined;
    const editingRich = rich && this.mode?.value === "rich" && markup !== undefined;
    return html`
      <div class="ac-compose-editor">
        ${keyed(session, keyed(label, editingRich ? html`<aster-rich-text tabindex="-1" .value=${markup} .formats=${selected} .attachments=${attachments} .settings=${{ label }}
          @value-change=${(event: CustomEvent<{ value: string }>) => {
            const html = event.detail.value;
            const markdown = module!.richHtmlToMarkdown(html, attachments);
            this.#last = { session, formats: selected, attachments, markdown, html };
            session.draft.value = markdown;
          }}></aster-rich-text>`
          : html`<textarea aria-label=${label} rows="2" placeholder="Write in Markdown…" .value=${live(value)}
            @input=${(event: Event) => { session.draft.value = (event.currentTarget as HTMLTextAreaElement).value; }}></textarea>`))}
      </div>
      <footer>
        ${rich && markup === undefined && (module || this.#failed.value)
          ? html`<span class="ac-compose-status" role="status">${module ? "This draft uses Markdown that needs source mode." : "The editor could not load."}</span>` : nothing}
        <div class="ac-compose-actions">
          ${rich ? html`<aster-button class="ac-compose-switch" .size=${"sm"} .labelled=${false}
            .label=${editingRich ? "Switch to Markdown source" : "Switch to rich text"}
            .icon=${editingRich ? sourceIcon : richIcon} .disabled=${markup === undefined}
            @click=${() => this.#selectMode(editingRich ? "source" : "rich")}></aster-button>` : nothing}
          ${this.actions}
        </div>
      </footer>`;
  }
}

define("aster-conversation-markdown", MarkdownBody);
define("aster-markdown-composer", MarkdownComposer);
