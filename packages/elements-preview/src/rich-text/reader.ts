import { AsterElement, compositeTypes as t, define, messagesOf, type View } from "@getaster/elements";
import { html, nothing } from "lit-html";
import { unsafeHTML } from "lit-html/directives/unsafe-html.js";
import { imagePreview, imageFailureMessage, ImagePreviewFailures } from "./image-preview.ts";
import { markdownReaderHtml } from "./markdown.ts";
import { openAttachment, ReferencePreviews } from "./previews.ts";
import { RICH_TEXT_TEXT } from "./text.ts";
import { attachmentConfig, referenceType, type RichTextAttachments } from "./references.ts";

/** Displays Markdown with optional authenticated attachment resolution. */
export class RichMarkdown extends AsterElement {
  static readonly tag = "aster-rich-markdown";
  static readonly contract = Object.freeze({ value: t.string, attachments: t.optional(attachmentConfig) });

  readonly #value = this.prop("");
  readonly #attachments = this.prop<RichTextAttachments | undefined>(undefined);
  readonly #failedImages = this.prop(0);
  readonly #status = this.prop<string | undefined>(undefined);
  readonly #readyLink = this.prop<string | undefined>(undefined);
  #previews: ReferencePreviews | undefined;
  #failures: ImagePreviewFailures | undefined;
  #shown: string | undefined;
  #policy: RichTextAttachments | undefined;

  get value(): string { return this.#value.value; }
  set value(value: string) { this.#value.value = value; }
  get attachments(): RichTextAttachments | undefined { return this.#attachments.value; }
  set attachments(attachments: RichTextAttachments | undefined) {
    if (attachments !== undefined && !attachmentConfig.validate(attachments)) throw new TypeError("Invalid rich text attachment configuration.");
    this.#attachments.value = attachments;
  }

  protected render(): View {
    const status = [this.#status.value, imageFailureMessage(this.#failedImages.value, messagesOf(this))].filter(Boolean).join(" ");
    return html`<div class="aster-rich-markdown-content" @click=${this.#open}>${unsafeHTML(markdownReaderHtml(this.value, this.attachments))}</div>
      <div class="aster-rich-text-status" role="status">${status}${this.#readyLink.value ? html` <a href=${this.#readyLink.value} target="_blank" rel="noopener noreferrer">${RICH_TEXT_TEXT.text(this, "openAttachment")}</a>` : nothing}</div>`;
  }

  protected override updated(): void {
    const value = this.#value.peek();
    const policy = this.#attachments.peek();
    if (value === this.#shown && policy === this.#policy && this.#previews) return;
    this.#shown = value;
    this.#policy = policy;
    this.#previews?.dispose();
    this.#status.value = undefined;
    this.#readyLink.value = undefined;
    const previews = this.#previews = new ReferencePreviews(policy);
    this.#failedImages.value = 0;
    this.#failures?.dispose();
    const failures = this.#failures = new ImagePreviewFailures(count => { this.#failedImages.value = count; });
    for (const placeholder of this.querySelectorAll<HTMLElement>("[data-image-reference]")) {
      const reference = placeholder.dataset.imageReference ?? "";
      const preview = imagePreview(placeholder, placeholder.dataset.imageAlt ?? "", failed => failures.set(placeholder, failed), true, messagesOf(this));
      const kind = referenceType(reference, "image", policy);
      if (kind === "public" && policy?.remoteImages) {
        preview.loading();
        preview.show(reference);
      } else if (kind === "application" && policy?.resolve) {
        const view = previews.acquire(reference, "image");
        if (view.failed) preview.fail();
        else preview.loading();
        void view.url.then(url => {
          if (previews === this.#previews) preview.show(url);
        }, () => {
          if (previews === this.#previews && !view.failed) preview.fail();
        });
      }
    }
  }

  override disconnectedCallback(): void {
    this.#failures?.dispose();
    this.#failures = undefined;
    this.#previews?.dispose();
    this.#previews = undefined;
    super.disconnectedCallback();
  }

  readonly #open = (event: MouseEvent): void => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button[data-link-reference]") : null;
    const reference = button?.dataset.linkReference;
    const previews = this.#previews;
    if (!button || !reference || !previews) return;
    this.#readyLink.value = undefined;
    this.#status.value = RICH_TEXT_TEXT.text(this, "openingAttachment");
    void openAttachment(previews, reference, button.textContent || RICH_TEXT_TEXT.text(this, "attachment"), this.ownerDocument).then(url => {
      if (previews !== this.#previews) return;
      this.#readyLink.value = url;
      this.#status.value = url ? RICH_TEXT_TEXT.text(this, "attachmentReady") : undefined;
    }, () => {
      if (previews === this.#previews) this.#status.value = RICH_TEXT_TEXT.text(this, "attachmentFailed");
    });
  };
}

define(RichMarkdown.tag, RichMarkdown);
