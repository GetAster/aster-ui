import { AsterElement, compositeTypes as t, define, type View } from "@getaster/elements";
import { html, nothing } from "lit-html";
import { unsafeHTML } from "lit-html/directives/unsafe-html.js";
import { markdownReaderHtml } from "./markdown.ts";
import { openAttachment, ReferencePreviews } from "./previews.ts";
import { attachmentConfig, type RichTextAttachments } from "./references.ts";

/** Displays Markdown with optional authenticated attachment resolution. */
export class RichMarkdown extends AsterElement {
  static readonly tag = "aster-rich-markdown";
  static readonly contract = Object.freeze({ value: t.string, attachments: t.optional(attachmentConfig) });

  readonly #value = this.prop("");
  readonly #attachments = this.prop<RichTextAttachments | undefined>(undefined);
  readonly #status = this.prop<string | undefined>(undefined);
  readonly #readyLink = this.prop<string | undefined>(undefined);
  #previews: ReferencePreviews | undefined;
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
    return html`<div class="aster-rich-markdown-content" @click=${this.#open}>${unsafeHTML(markdownReaderHtml(this.value, this.attachments))}</div>
      <div class="aster-rich-text-status" role="status">${this.#status.value ?? ""}${this.#readyLink.value ? html` <a href=${this.#readyLink.value} target="_blank" rel="noopener noreferrer">Open attachment</a>` : nothing}</div>`;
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
    for (const placeholder of this.querySelectorAll<HTMLElement>("[data-image-reference]")) {
      placeholder.textContent = placeholder.dataset.imageAlt || "Image";
      const reference = placeholder.dataset.imageReference;
      if (!reference || !policy?.resolve) continue;
      void previews.acquire(reference, "image").url.then(url => {
        if (previews !== this.#previews) return;
        const image = this.ownerDocument.createElement("img");
        image.alt = placeholder.dataset.imageAlt ?? "";
        image.referrerPolicy = "no-referrer";
        image.addEventListener("error", () => {
          if (previews !== this.#previews) return;
          placeholder.textContent = image.alt || "Image";
          this.#status.value = "This attachment could not be opened.";
        });
        image.src = url;
        placeholder.replaceChildren(image);
      }, () => {
        if (previews === this.#previews) this.#status.value = "This attachment could not be opened.";
      });
    }
  }

  override disconnectedCallback(): void {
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
    this.#status.value = "Opening attachment…";
    void openAttachment(previews, reference, button.textContent || "Attachment", this.ownerDocument).then(url => {
      if (previews !== this.#previews) return;
      this.#readyLink.value = url;
      this.#status.value = url ? "Attachment ready." : undefined;
    }, () => {
      if (previews === this.#previews) this.#status.value = "This attachment could not be opened.";
    });
  };
}

define(RichMarkdown.tag, RichMarkdown);
