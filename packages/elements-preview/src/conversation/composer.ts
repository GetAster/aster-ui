import type { Preferences } from "@getaster/data";
import { AsterElement, compositeTypes as t, define, defineMessages, type View } from "@getaster/elements";
import { Command } from "@getaster/data";
import type { Signal } from "@preact/signals-core";
import { html, svg, nothing } from "lit-html";
import { keyed } from "lit-html/directives/keyed.js";
import { live } from "lit-html/directives/live.js";
import { unsafeHTML } from "lit-html/directives/unsafe-html.js";
import { richTextFormats, type RichTextFormat } from "../rich-text/settings.ts";
import { attachmentConfig, type RichTextAttachments } from "../rich-text/references.ts";
import { sentence, type ConversationSession } from "./session.ts";
import type { WriteOutcome } from "@getaster/data";

const CONVERSATION_DEFAULTS = {
  arrivalCatchUp: "New activity is available. Use Latest to catch up.",
  arrivalKept: "New activity is available. Your reading position is unchanged.",
  choose: "Choose a conversation.",
  conversation: "Conversation",
  readFocused: "Read {title} in focused reader",
  openFocused: "Open focused reader",
  following: "Following latest",
  reading: "Reading history",
  previous: "Previous message",
  next: "Next message",
  latest: "Latest ↓",
  history: "{title}: message history",
  loadEarlier: "Load earlier messages",
  beginning: "Beginning of loaded history",
  noneLoaded: "No messages loaded",
  internalNote: "Internal note",
  entryActions: "Actions for {author}’s message",
  copyMessage: "Copy message",
  messageCopied: "Message copied.",
  replyToConversation: "Reply to conversation",
  readDiscussion: "Read discussion →",
  empty: "No messages in this conversation.",
  loadNewer: "Load newer messages",
  loadingEarlier: "Loading earlier history…",
  loadingConversation: "Loading conversation…",
  historyUpdated: "History updated",
  retryHistory: "Retry history",
  liveInterrupted: "New messages aren't arriving. Trying again…",
  retryLive: "Try now",
  newOne: "{count} new message · View latest ↓",
  newMany: "{count} new messages · View latest ↓",
  textSelected: "Text selected",
  selectionActions: "Selection actions",
  dismissPassage: "Dismiss passage action",
  replyTo: "Reply to {title}",
  openComposer: "Open focused composer",
  actionFailed: "The action could not be completed.",
  sending: "Sending…",
  reviewing: "Reviewing…",
  attachments: "Attachments",
  attachmentOpening: "Opening {name}…",
  attachmentFailed: "{name} could not be opened.",
  attachmentUnavailable: "This attachment cannot be opened here.",
  attachmentTooLarge: "Too large to preview",
  attachmentNoPreview: "No preview for this type",
  previewSmallerCopy: "Showing a smaller copy. Download for the original.",
  previewFile: "Preview {name}",
  downloadFile: "Download {name}",
  previewPosition: "{position} of {count}",
  previewLoading: "Loading {name}…",
  previewOpening: "Opening {name}…",
  typeImage: "{format} image",
  typePdf: "PDF",
  typeText: "Text",
  typeJson: "JSON",
  typeDocument: "Word document",
  typeSheet: "Excel workbook",
  typeSlides: "PowerPoint presentation",
  previewDownload: "Download",
  previewClose: "Close",
  previewPrevious: "Previous file",
  previewNext: "Next file",
  previewActual: "Actual size",
  previewWrap: "Wrap lines",
  previewShowEnd: "Go to end",
  previewShowStart: "Go to beginning",
  previewLoadMore: "Load more",
  previewShowingAll: "Showing all of it",
  previewShowingFirst: "Showing the first {shown} of {total}",
  previewShowingLast: "Showing the last {shown} of {total}",
  previewShowingPart: "Showing {shown} of {total}",
  previewStartOnly: "Only the beginning is shown. Download the file to read the rest.",
  previewTooLarge: "Too large to preview here: {size}, over the {limit} limit.",
  previewTooLargeUnknown: "Too large to preview here: over the {limit} limit.",
  previewFailed: "This file couldn’t be previewed.",
  previewRetry: "Retry",
  previewProtected: "This file is protected with a password, so it can’t be previewed. Download it to open it with the password.",
  previewOldFormat: "This file is in an older Office format that can’t be previewed. Download it to open it.",
  previewDamaged: "This file may be damaged, or its contents may not match its file type. Download it to try opening it.",
  previewNoViewer: "This browser can’t show PDFs here.",
  previewPage: "Page {page} of {count}",
  previewSlide: "Slide {page} of {count}",
  previewSlideTitled: "Slide {page} of {count}: {title}",
  previewPreviousPage: "Previous page",
  previewNextPage: "Next page",
  previewChoosePage: "Choose page",
  previewPreviousSlide: "Previous slide",
  previewNextSlide: "Next slide",
  previewChooseSlide: "Choose slide",
  previewPageFailed: "This page couldn’t be shown. Download the file to open it.",
  previewSheet: "Sheet",
  previewSheetEmpty: "This sheet is empty.",
  previewSheetClipped: "Showing the start of this sheet. Download the file for all of it.",
  previewChartsOmitted: "Some charts are too large to show here. Download the file to see them.",
  previewFormulasOmitted: "Some formula results are unavailable in this preview. Download the workbook and open it in Excel to recalculate.",
  previewObjectsOmitted: "Some pictures, shapes or formatting in this workbook are missing or simplified here. Download the file to see them.",
  previewIcon: "Icon {step} of {count}",
  previewChart: "Chart",
  previewChartData: "Chart data",
  previewChartCategory: "Category",
  previewFonts: "This file needs fonts that aren’t available here. Download it to open it.",
  previewItems: "{count} items",
  stopReview: "Stop review",
  reviewEdit: "Review asks for a change before this is sent.",
  reviewCancel: "Sending was cancelled. Your draft is kept.",
  send: "Send reply ↗",
  draftRetained: "{error} Your draft is retained.",
  sendNotApplied: "{error} Your draft is retained. Try again.",
  sendUnknown: "{error} The message may already have been sent. Check the conversation before sending again.",
  sendStored: "Your message was sent, but it can’t be shown here. {error} Check the conversation before sending again.",
  sendPartial: "{error} Only part of the message was sent. Check the conversation before sending again.",
  sendEffects: "It may already have had effects elsewhere, such as messages sent.",
  sendEffectsOnly: "It may already have had effects elsewhere, such as messages sent. Check them before trying again.",
  checkStatus: "Check status",
  checkingStatus: "Checking whether it was sent…",
  checkInconclusive: "We couldn’t tell whether it was sent. Check the conversation, then choose.",
  foundSend: "I found it",
  setAsideSend: "Set it aside",
  sendGuardChoose: "After you have checked the conversation:",
  sendGuardLabel: "Message that may have been sent",
  setAsideLabel: "Messages set aside",
  setAsideItem: "Set aside: {message}",
  checkAgain: "Check again",
  sharedFile: "{files} also belongs to an earlier message that may have been sent. If it was, the service may refuse it here. Check that message, or remove the file and attach a separate copy.",
  asideInconclusive: "Still can’t tell whether it was sent.",
  previousGone: "The previous message is unavailable. Showing a nearby message.",
  replySent: "Reply sent.",
  copy: "Copy",
  selectedCopied: "Selected text copied.",
  discussPassage: "Discuss passage…",
  selectedText: "Selected text",
  copyUnavailable: "Copy unavailable. Select the message text and use your browser’s copy shortcut.",
  focusedDiscussion: "Focused discussion",
  returnSource: "Return to source discussion",
  returnReading: "Return to reading position",
  returnFromDiscussion: "Return from discussion",
  opening: "Opening discussion…",
  opened: "Discussion opened",
  focusedReply: "Focused reply",
  focusedReading: "Focused reading",
  readerActions: "Reader actions",
  closeReader: "Close focused reader",
  closeReaderEscape: "Close focused reader (Escape)",
  escapeReturn: "Escape to return",
  limitCreate: "Eight discussions are retained. Leave this workspace before creating another discussion.",
  alreadyOpen: "This discussion is already open. Use Return to go back to it.",
  limitOpen: "Eight discussions are retained. Reuse an open discussion or leave this workspace before opening more.",
  openFailed: "The discussion could not be opened.",
  markdownPlaceholder: "Write in Markdown…",
  needsSource: "This draft uses Markdown that needs source mode.",
  editorFailed: "The editor could not load.",
  switchSource: "Switch to Markdown source",
  switchRich: "Switch to rich text",
  attachFiles: "Attach files",
  dropFiles: "Drop files to attach",
  draftFiles: "Files to send",
  fileUploading: "Uploading {name}",
  fileUploadingPercent: "Uploading {name}, {percent}%",
  fileAdded: "{name} is ready to send.",
  fileFailed: "{name} couldn’t be uploaded.",
  fileType: "{name} isn’t a type this conversation takes.",
  fileTypeAccepted: "{name} isn’t a type this conversation takes. You can add: {types}.",
  fileTypeImages: "images",
  fileTypeVideo: "video",
  fileTypeAudio: "audio",
  fileSize: "{name} is larger than {size}.",
  fileCount: "Only {count} files can be sent with one message.",
  cancelUpload: "Cancel upload of {name}",
  retryUpload: "Retry {name}",
  removeFile: "Remove {name}",
  filesWaiting: "Wait for the files to finish uploading.",
  filesUnsettled: "Remove or retry the files that couldn’t be added.",
  sendingIn: "Sending in {seconds} s",
  sendingInReply: "Reply to {author} sends in {seconds} s",
  undoSend: "Undo",
  undoSendOf: "Undo sending your reply",
  sendNow: "Send now",
  heldAnnounce: "Your reply sends in {seconds} seconds. You can undo it.",
  heldStopped: "Reply not sent. The original message is no longer available.",
  notSentBack: "Not sent. Your reply is back in the editor.",
  notSentKept: "Not sent. Your reply is kept above the editor.",
  unsentCard: "Not sent: reply to {author}",
  unsentCardPlain: "Not sent: your reply",
  editUnsent: "Edit",
  editUnsentReason: "Send or clear what you’re writing first.",
  discardUnsent: "Discard",
  discardConfirm: "Discard this reply?",
  keepUnsent: "Keep",
  toastSending: "Sending your reply…",
  toastUndone: "Reply not sent.",
  replyToEntry: "Reply to {author}",
  replyingTo: "Replying to {author}",
  showOriginal: "Show the message you’re replying to",
  stopReplying: "Stop replying to {author}",
  targetGone: "The message you were replying to is no longer available.",
  removeTarget: "Remove reply target",
  inReplyTo: "In reply to {author}",
  inReplyToMessage: "In reply to a message",
  originalUnavailable: "In reply to a message you can’t see",
  awaitingLabel: "Waiting for your reply",
  showAwaiting: "Show message",
  awaitingGone: "No longer waiting for your reply.",
} as const;
// Annotated because the table type is not exported from the elements entry.
export const CONVERSATION_TEXT: ReturnType<typeof defineMessages<keyof typeof CONVERSATION_DEFAULTS>> = defineMessages("aster.conversation", CONVERSATION_DEFAULTS);

/**
 * What a failed send says, by what is known of its outcome: the draft is kept
 * and can be tried again, the message may already be sent, only part of it
 * was, and any effects beyond the service are named.
 */
export function sendFailureText(host: Element, error: string, outcome: WriteOutcome | undefined): string {
  const text = (key: Parameters<typeof CONVERSATION_TEXT.text>[1], params?: Readonly<Record<string, string>>) => CONVERSATION_TEXT.text(host, key, params);
  const said = sentence(error);
  let message: string;
  switch (outcome?.applied) {
    case "no": message = text("sendNotApplied", { error: said }); break;
    case "partial": message = text("sendPartial", { error: said }); break;
    case "unknown": message = text("sendUnknown", { error: said }); break;
    case "yes": message = text("sendStored", { error: said }); break;
    default: message = text("draftRetained", { error: said });
  }
  return outcome?.externalEffects ? `${message} ${text(outcome.databaseRolledBack ? "sendEffectsOnly" : "sendEffects")}` : message;
}

export interface ConversationComposerOptions {
  readonly richText?: boolean;
  readonly formats?: readonly RichTextFormat[];
  readonly attachments?: RichTextAttachments;
  readonly focus?: boolean;
  readonly sendLabel?: string;
  readonly draftLabel?: string;
  readonly tone?: "caution";
  readonly secondaryAction?: Command;
  /** Lines of text the empty editor shows, from 2 to 8. Default 4; fewer where the height is short or a keyboard is up. */
  readonly lines?: number;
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
  lines: t.optional(t.custom("whole number from 2 to 8", (value): value is number => Number.isInteger(value) && (value as number) >= 2 && (value as number) <= 8, { type: "integer", minimum: 2, maximum: 8 })),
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

/** The direction a message's first letter sets, or none for text without letters, which then follows the interface. */
export const textDir = (text: string) => /\p{L}/u.test(text) ? "auto" : nothing;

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
    return html`<div class="ac-body ac-markdown" dir=${textDir(this.text)}>${module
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
  readonly #attached = this.prop<View>(nothing);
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
  /** What the draft carries besides its text, such as its files, shown between the editor and the actions. */
  get attached() { return this.#attached.value; }
  set attached(value: View) { this.#attached.value = value; }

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
    const label = settings?.draftLabel ?? CONVERSATION_TEXT.text(this, "replyTo", { title: session.title });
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
          : html`<textarea aria-label=${label} rows="2" placeholder=${CONVERSATION_TEXT.text(this, "markdownPlaceholder")} .value=${live(value)}
            @input=${(event: Event) => { session.draft.value = (event.currentTarget as HTMLTextAreaElement).value; }}></textarea>`))}
      </div>
      ${this.attached}
      <footer>
        ${rich && markup === undefined && (module || this.#failed.value)
          ? html`<span class="ac-compose-status" role="status">${CONVERSATION_TEXT.text(this, module ? "needsSource" : "editorFailed")}</span>` : nothing}
        <div class="ac-compose-actions">
          ${rich ? html`<aster-button class="ac-compose-switch" .size=${"sm"} .labelled=${false}
            .label=${CONVERSATION_TEXT.text(this, editingRich ? "switchSource" : "switchRich")}
            .icon=${editingRich ? sourceIcon : richIcon} .disabled=${markup === undefined}
            @click=${() => this.#selectMode(editingRich ? "source" : "rich")}></aster-button>` : nothing}
          ${this.actions}
        </div>
      </footer>`;
  }
}

define("aster-conversation-markdown", MarkdownBody);
define("aster-markdown-composer", MarkdownComposer);
