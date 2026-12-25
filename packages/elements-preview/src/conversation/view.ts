import { AsterElement, Menu, compositeTypes as t, define, each, preferencesOf, styles, uid, Toaster, type View } from "@getaster/elements";
import { followHeld, heldView } from "./held-view.ts";
import { chromeOption, resolveChrome, type ConversationChrome } from "./chrome.ts";
import { previewKind, previewSettings, type AttachmentPreviewOptions } from "./preview.ts";
import { PreviewSheet, type SheetFile } from "./preview-sheet.ts";
import { attachmentDetails, type ConversationDraftFile } from "./draft-files.ts";
import { Preferences, type Command } from "@getaster/data";
import { computed, effect, signal, untracked, type ReadonlySignal, type Signal } from "@preact/signals-core";
import { html, svg, nothing } from "lit-html";
import { keyed } from "lit-html/directives/keyed.js";
import { inScroller, isAwaiting, normalizeAwaiting, sameAwaiting, type ConversationAwaiting, type ConversationRevealOptions } from "./awaiting.ts";
import { ConversationSession, compareOrder, isSetAsideText, type ConversationAttachment, type ConversationEntry, type ConversationSessionOptions } from "./session.ts";
import { canDisplayResolved, referenceType } from "../rich-text/references.ts";
import { attachIcon, downloadIcon, previewIcon, carriesFiles, detailsView, draftFilesView, FileAnnouncer, fileName, fileSize, takeFiles } from "./files-view.ts";
import { CONVERSATION_TEXT, composerOptions, textDir, sendFailureText, expandComposerIcon, readDraftMode, rememberDraftMode, type ConversationComposerOptions, type DraftMode } from "./composer.ts";

export interface ConversationPassage<E extends ConversationEntry = ConversationEntry> {
  readonly scope: string;
  readonly entry: E;
  readonly exact: string;
  readonly start: number;
  readonly end: number;
}
export type ConversationEntryRenderer<E extends ConversationEntry = ConversationEntry> = (entry: E) => View;
export type ConversationContextProvider<E extends ConversationEntry = ConversationEntry> = (entry: E, scope: string, signal: AbortSignal) => ConversationSessionOptions<E> | undefined | Promise<ConversationSessionOptions<E> | undefined>;
export type ConversationPassageProvider<E extends ConversationEntry = ConversationEntry> = (passage: ConversationPassage<E>, signal: AbortSignal) => ConversationSessionOptions<E> | undefined | Promise<ConversationSessionOptions<E> | undefined>;
export type ConversationReaderActions<E extends ConversationEntry = ConversationEntry> = (session: ConversationSession<E>) => readonly Command[];
export interface ConversationReadingLocation { readonly entryId?: string; readonly offset: number; readonly following: boolean }
/**
 * A file name as a stem that gives way and a tail that stays: the extension and a few characters
 * before it, so a name too wide for its place loses its middle.
 */

/** How long after the reader's last input a scroll still counts as theirs. */
const INTENT_MS = 800;

const messageIcons = {
  copy: svg`<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1"/><path d="M10.5 5.5v-3h-8v8h3"/></svg>`,
  reply: svg`<svg viewBox="0 0 16 16" aria-hidden="true" data-mirror><path d="m6.5 3-4 4 4 4M3 7h5a5 5 0 0 1 5 5v1"/></svg>`,
};
/** The entry the reader's position is kept against. `unseen`: the viewport showed only reserve above it. */
interface Anchor { id: string; offset: number; index: number; unseen?: boolean }

/** The independently retained reading region used by ConversationReader. */
export class ConversationPane<E extends ConversationEntry = ConversationEntry> extends AsterElement {
  readonly #session = this.prop<ConversationSession<E> | undefined>(undefined);
  readonly #renderer = this.prop<ConversationEntryRenderer<E> | undefined>(undefined);
  readonly #context = this.prop(false);
  readonly #passages = this.prop(false);
  readonly #following = this.prop(true);
  readonly #arrivals = this.prop(0);
  readonly #status = this.prop("");
  readonly #selection = this.prop<ConversationPassage | undefined>(undefined);
  readonly #auto = this.prop(true);
  readonly #focusEnabled = this.prop(false);
  readonly #readingOnly = this.prop(false);
  readonly #chrome = this.prop<boolean | ConversationChrome | undefined>(undefined);
  readonly #selfId = this.prop<string | undefined>(undefined);
  readonly #composer = this.prop<false | ConversationComposerOptions | undefined>(undefined);
  readonly #draftMode = this.prop<Signal<DraftMode> | undefined>(undefined);
  /** The draft mode of a pane outside a reader, kept in the page's preferences as the reader keeps its own. */
  readonly #ownMode = signal<DraftMode>("rich");
  readonly #awaiting = this.prop<ConversationAwaiting | undefined>(undefined);
  /** The awaited entry is wholly inside the scroller, or covers it. */
  readonly #awaitingInView = this.prop(false);
  #watched: HTMLElement | undefined;
  #watchRoot: HTMLElement | undefined;
  #visibility: IntersectionObserver | undefined;
  readonly #awaitingId = uid("ac-awaiting");
  #restoreGeneration = 0;
  #selectionRange: Range | undefined;
  #anchor: Anchor | undefined;
  #ids: readonly string[] = [];
  #programmatic: number | undefined;
  #scrollTop = 0;
  #resize: ResizeObserver | undefined;
  #selectedTarget: string | undefined;
  #scroller: HTMLElement | undefined;
  #previous: readonly E[] = [];
  #current: ConversationSession<E> | undefined;
  #unprotect: (() => void) | undefined;
  #focusedId: string | undefined;
  // Reserved space above and below the loaded entries. Loading fills it and
  // eviction returns to it, so the scroll extent and position, and with them
  // the scrollbar thumb, stay put while the reader moves through history.
  #before = 0;
  #after = 0;
  #extent = 0;
  #dragging = false;
  #intent = -Infinity;
  /** Whether an on-screen keyboard covers part of the page while the composer has focus. */
  readonly #keyboard = signal(false);
  /** A drag carrying files is over the composer. */
  readonly #dropping = signal(false);
  #dragDepth = 0;
  readonly #announcer = new FileAnnouncer();
  #watchKeyboard = (): void => {
    const view = window.visualViewport;
    const update = () => {
      const focused = !!this.querySelector(".ac-composer")?.contains(document.activeElement);
      // The keyboard shows as a visual viewport shorter than the layout; zoomed, the same numbers mean pinch zoom.
      const hidden = view && Math.abs(view.scale - 1) < 0.001 ? document.documentElement.clientHeight - view.height : 0;
      this.#keyboard.value = focused && hidden > 150;
      if (!focused) view?.removeEventListener("resize", update);
    };
    view?.removeEventListener("resize", update);
    view?.addEventListener("resize", update);
    queueMicrotask(update);
  };
  #page = 0;
  /** Reserves are set in full the next time the pane settles on an anchor, before the reader moves. */
  #prime = false;
  #hidden = false;
  #pointer: { x: number; y: number } | undefined;
  get session(): ConversationSession<E> | undefined { return this.#session.value; }
  set session(value: ConversationSession<E> | undefined) { if (this.#session.peek() !== value) this.#sheet?.close(); this.#session.value = value; }
  /** Whether choosing an attachment previews it, and which kinds and sizes. Default `true`; `false` downloads everything. */
  get attachmentPreview(): boolean | AttachmentPreviewOptions { return this.#previewOption; }
  set attachmentPreview(value: boolean | AttachmentPreviewOptions | undefined) {
    const settings = previewSettings(value);
    this.#previewOption = value ?? true;
    this.#preview.value = settings;
    if (!settings) this.#sheet?.close();
  }
  #previewOption: boolean | AttachmentPreviewOptions = true;
  readonly #preview = this.prop(previewSettings(true));
  readonly #notesId = uid("ac-files");
  #sheet: PreviewSheet | undefined;
  /**
   * Draws an entry in place of the default body. An entry's view is kept until the entry object is replaced
   * (an update arrives as a new object), the renderer is replaced, or a signal the renderer reads changes;
   * unrelated pane updates, such as the reading position, do not run it again. Read viewer-relative state from
   * a signal, or assign a new renderer when it changes.
   */
  get entryRenderer(): ConversationEntryRenderer<E> | undefined { return this.#renderer.value; }
  set entryRenderer(value: ConversationEntryRenderer<E> | undefined) { this.#renderer.value = value; }
  /**
   * The entry waiting for the person's reply: an entry id, or `{ entryId, excerpt?, label? }`.
   * While it is not fully in view, a strip above the editor names it and shows it on request.
   * The application clears it; sending does not.
   */
  get awaiting(): ConversationAwaiting | undefined { return this.#awaiting.value; }
  set awaiting(value: string | ConversationAwaiting | undefined) {
    const next = normalizeAwaiting(value), was = this.#awaiting.peek();
    if (sameAwaiting(was, next)) return;
    this.#awaiting.value = next;
    this.#status.value = next ? next.label ?? CONVERSATION_TEXT.text(this, "awaitingLabel") : was ? CONVERSATION_TEXT.text(this, "awaitingGone") : this.#status.peek();
  }
  /**
   * One entry's custom view, computed from the signals its renderer reads. A change elsewhere in the pane,
   * such as the reading state, finds it unchanged: the renderer does not run again and its nodes stay put.
   */
  readonly #drawn = new WeakMap<E, { renderer: ConversationEntryRenderer<E>; view: ReadonlySignal<View> }>();
  #draw(renderer: ConversationEntryRenderer<E>, entry: E): View {
    let drawn = this.#drawn.get(entry);
    if (!drawn || drawn.renderer !== renderer) this.#drawn.set(entry, drawn = { renderer, view: computed(() => renderer(entry)) });
    return drawn.view.value;
  }
  get contextEnabled(): boolean { return this.#context.value; }
  set contextEnabled(value: boolean) { this.#context.value = value; }
  get passagesEnabled(): boolean { return this.#passages.value; }
  set passagesEnabled(value: boolean) { this.#passages.value = value; if (!value) this.#selection.value = undefined; }
  get autoLoadHistory(): boolean { return this.#auto.value; }
  set autoLoadHistory(value: boolean) { this.#auto.value = value; }
  get focusEnabled(): boolean { return this.#focusEnabled.value; }
  set focusEnabled(value: boolean) { this.#focusEnabled.value = value; }
  get readingOnly(): boolean { return this.#readingOnly.value; }
  /** What the pane draws around its entries; see `ConversationChrome`. `false` hides the header and position row. */
  get chrome(): boolean | ConversationChrome | undefined { return this.#chrome.value; }
  set chrome(value: boolean | ConversationChrome | undefined) {
    if (!chromeOption.validate(value)) throw new TypeError("Invalid conversation chrome.");
    this.#chrome.value = value;
  }
  /** The `PrincipalRef.id` of the person reading. Entries from that principal carry `data-own`. Display identity only. */
  get selfId(): string | undefined { return this.#selfId.value; }
  set selfId(value: string | undefined) { this.#selfId.value = value; }
  set readingOnly(value: boolean) { this.#readingOnly.value = value; }
  get composer() { return this.#composer.value; }
  set composer(value: false | ConversationComposerOptions | undefined) { this.#composer.value = value; }
  /** The page's toaster: a held reply shows its countdown there with Undo, whichever conversation is open. */
  get toaster(): Toaster | undefined { return this.#toaster.value; }
  set toaster(value: Toaster | undefined) { this.#toaster.value = value; }
  readonly #toaster = this.prop<Toaster | undefined>(undefined);
  readonly #now = this.prop(Date.now());
  readonly #confirming = this.prop<string | undefined>(undefined);
  #tick: ReturnType<typeof setInterval> | undefined;
  get draftMode() { return this.#draftMode.value; }
  set draftMode(value: Signal<DraftMode> | undefined) { this.#draftMode.value = value; }

  override connectedCallback(): void {
    super.connectedCallback();
    this.#resize = new ResizeObserver(() => this.#restore());
    const content = this.querySelector(".ac-entries");
    if (content) this.#resize.observe(content);
    if (this.#scroller) this.#resize.observe(this.#scroller);
    if (this.#current && !this.#unprotect) this.#unprotect = this.#current.protect(() => this.#protectedIds());
    this.onDisconnect(() => { this.#resize?.disconnect(); this.#unprotect?.(); this.#unprotect = undefined; this.#sheet?.close(); this.#visibility?.disconnect(); this.#visibility = this.#watched = this.#watchRoot = undefined; });
    this.#ownMode.value = readDraftMode(preferencesOf(this));
    this.onDisconnect(effect(() => rememberDraftMode(untracked(() => preferencesOf(this)), this.#ownMode.value)));
    this.listen(document, "selectionchange" as keyof WindowEventMap, () => this.#readSelection());
    for (const type of ["wheel", "touchstart", "pointerdown", "keydown"] as const) this.listen(this, type, this.#intend, { passive: true });
    this.listen(this, "contextmenu", event => {
      if ((event.target as Element).closest("aster-menu,textarea,input,[contenteditable]")) return;
      this.#readSelection();
      if (!this.#selection.peek()) return;
      event.preventDefault(); this.#showSelectionMenu({ x: event.clientX, y: event.clientY });
    });
    this.listen(this, "focusin", event => { this.#focusedId = (event.target as Element).closest<HTMLElement>("article[data-entry]")?.dataset["entry"]; });
    this.listen(this, "focusout", event => {
      const target = event.target as Node;
      if (event.relatedTarget && !this.contains(event.relatedTarget as Node)) this.#focusedId = undefined;
      else if (!event.relatedTarget) queueMicrotask(() => { if (target.isConnected && !target.contains(document.activeElement)) this.#focusedId = undefined; });
    });
  }

  /** Restore after a hidden region or responsive layout becomes visible. */
  restore(): void { requestAnimationFrame(() => { if (this.isConnected) this.#restore(); }); }
  focusReading(): void { this.#scroller?.focus({ preventScroll: true }); this.restore(); }
  focusComposer(): void { this.querySelector<HTMLElement>("aster-markdown-composer, .ac-composer textarea")?.focus({ preventScroll: true }); }
  location(): ConversationReadingLocation {
    this.#capture();
    return { ...(this.#anchor ? { entryId: this.#anchor.id } : {}), offset: this.#anchor?.offset ?? 0, following: this.#following.peek() };
  }
  async restoreLocation(location: ConversationReadingLocation): Promise<void> {
    const session = this.#session.peek(), generation = ++this.#restoreGeneration;
    if (!session) return;
    if (location.following && session.hasNewer.peek()) await session.open();
    else if (location.entryId && !session.entries.peek().some(entry => entry.id === location.entryId)) await session.open({ entryId: location.entryId });
    if (!this.isConnected || this.#session.peek() !== session || generation !== this.#restoreGeneration) return;
    this.#following.value = location.following;
    if (location.entryId) this.#anchor = { id: location.entryId, offset: location.offset, index: 0 };
    if (!location.following) this.#prime = true;
    this.restore();
  }
  focusSource(entryId: string): void {
    const article = this.#article(entryId);
    (article?.querySelector<HTMLElement>(".ac-entry-actions button") ?? article ?? this.#scroller)?.focus({ preventScroll: true });
    this.restore();
  }
  receive(entry: E): boolean {
    const accepted = this.#session.peek()?.receive(entry, this.#protectedIds()) ?? false;
    if (!accepted) { this.#arrivals.value++; this.#status.value = CONVERSATION_TEXT.text(this, "arrivalCatchUp"); }
    return accepted;
  }
  /**
   * Shows an entry, opening the window around it when it is not loaded, and focuses it.
   * `block` says where: `start` (default) near the top, `end` against the composer, `nearest` only as far as needed.
   * Resolves whether the entry was shown; an unknown id resolves `false`.
   */
  async reveal(entryId: string, options: ConversationRevealOptions = {}): Promise<boolean> {
    const session = this.#session.peek();
    if (!session) return false;
    if (!this.#article(entryId)) {
      if (!session.entries.peek().some(e => e.id === entryId) && !await session.open({ entryId })) return false;
      // The opened window renders on the next frame; the entry is placed after it.
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      if (!this.isConnected || this.#session.peek() !== session) return false;
    }
    const article = this.#article(entryId), scroller = this.#scroller;
    if (!article || !scroller) return false;
    const block = options.block ?? "start", room = scroller.clientHeight, height = article.offsetHeight;
    let offset = 12;
    if (block !== "start" && room && height < room) {
      const top = article.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      const end = room - height;
      offset = block === "end" ? end : top >= 0 && top <= end ? top : top < 0 ? 12 : end;
    }
    this.#following.value = false;
    this.#anchor = { id: entryId, offset, index: this.#ids.indexOf(entryId) };
    this.#restore(); article.focus({ preventScroll: true });
    return true;
  }

  protected render(): View {
    const session = this.#session.value;
    if (!session) return html`<p class="ac-empty">${CONVERSATION_TEXT.text(this, "choose")}</p>`;
    const entries = session.entries.value, busy = session.busy.value;
    // What this pane saw arrive, or what the adapter counts beyond a deep window, whichever is more.
    const newer = Math.max(this.#arrivals.value, session.arrivals.value);
    const renderer = this.#renderer.value;
    const selfId = this.#selfId.value;
    const own = (entry: E) => selfId !== undefined && entry.principal?.id === selfId;
    const chrome = resolveChrome(this.#chrome.value), launch = this.#focusEnabled.value;
    const launcher = launch ? html`<button class="ac-focus-launch" type="button" aria-haspopup="dialog" aria-label=${CONVERSATION_TEXT.text(this, "readFocused", { title: session.title })} title=${CONVERSATION_TEXT.text(this, "openFocused")} @click=${(event: MouseEvent) => { this.#capture(); this.emit("conversation-focus", { pane: this, opener: event.currentTarget as HTMLElement }); }}>↗</button>` : nothing;
    // Hiding the header must not strand Focus, so its launch moves to the position row, which then shows alone.
    const tools = chrome.position ? html`<div class="ac-tools"><span>${CONVERSATION_TEXT.text(this, this.#following.value ? "following" : "reading")}</span><div><button type="button" @click=${() => this.#step(-1)} aria-label=${CONVERSATION_TEXT.text(this, "previous")}>↑</button><button type="button" @click=${() => this.#step(1)} aria-label=${CONVERSATION_TEXT.text(this, "next")}>↓</button><button type="button" @click=${() => this.#latest()}>${CONVERSATION_TEXT.text(this, "latest")}</button>${chrome.header ? nothing : launcher}</div></div>`
      : !chrome.header && launch ? html`<div class="ac-tools" data-bare><div>${launcher}</div></div>` : nothing;
    return html`${chrome.header ? html`<header class="ac-pane-header"><div><p class="ac-kicker">${CONVERSATION_TEXT.text(this, "conversation")}</p><h2>${session.title}</h2></div>${launcher}</header>` : nothing}
      ${tools}
      <div class="ac-scroll" data-own=${chrome.own || nothing} data-events=${chrome.events === "line" ? "line" : nothing} data-sides=${chrome.sides || nothing} tabindex="0" role="region" aria-label=${CONVERSATION_TEXT.text(this, "history", { title: session.title })} aria-busy=${busy !== undefined} @scroll=${() => this.#scroll()} @wheel=${() => this.#moving()}
        @pointerdown=${(event: PointerEvent) => this.#press(event)} @pointermove=${(event: PointerEvent) => this.#hovering(event)} @keydown=${(event: KeyboardEvent) => this.#keys(event)}>
        <div class="ac-reserve" data-end="before" aria-hidden="true"></div>
        <div class="ac-edge"><button type="button" ?disabled=${!!busy || !session.hasOlder.value} @click=${() => this.#older()}>${CONVERSATION_TEXT.text(this, session.hasOlder.value ? "loadEarlier" : entries.length ? "beginning" : "noneLoaded")}</button></div>
        <ol class="ac-entries">${each(entries, entry => entry.id, entry => entry.kind === "event" && chrome.events === "line" && !renderer
          ? html`<li><article class="ac-entry" data-entry=${entry.id} data-kind="event" tabindex="-1" aria-label=${`${by(entry)}, ${entry.time}`}><span class="ac-event-text" dir=${textDir(entry.text)} data-passage-body>${entry.text}</span><time>${entry.time}</time></article></li>`
          : html`<li><article class="ac-entry" data-entry=${entry.id} data-kind=${entry.kind ?? "message"} data-role=${entry.principal?.role?.kind ?? nothing} data-side=${sideOf(entry)} ?data-own=${own(entry)} tabindex="-1" aria-label=${`${by(entry)}, ${entry.time}`}><header>${author(entry)}<time>${entry.time}</time>${entry.kind === "note" ? html`<span class="ac-badge">${CONVERSATION_TEXT.text(this, "internalNote")}</span>` : nothing}</header>
          <div class="ac-message-controls" role="group" aria-label=${CONVERSATION_TEXT.text(this, "entryActions", { author: entry.principal?.displayName ?? entry.author })}>
            <button type="button" aria-label=${CONVERSATION_TEXT.text(this, "copyMessage")} title=${CONVERSATION_TEXT.text(this, "copyMessage")} @click=${() => void this.#copyText(entry.text, CONVERSATION_TEXT.text(this, "messageCopied"))}>${messageIcons.copy}</button>
            ${!this.#readingOnly.value && this.composer !== false && session.adapter.send && entry.kind !== "event" ? this.#replyButton(session, entry) : nothing}
          </div>
          ${entry.replyTo ? this.#inReplyTo(session, entry.replyTo) : nothing}
          ${renderer ? html`<div class="ac-rendered">${this.#draw(renderer, entry)}</div>` : entry.format === "markdown"
            ? html`<aster-conversation-markdown .text=${entry.text} .attachments=${this.composer ? this.composer.attachments : undefined}></aster-conversation-markdown>`
            : html`<div class="ac-body" dir=${textDir(entry.text)} data-passage-body>${entry.text}</div>`}
          <div class="ac-entry-actions">${this.#context.value && entry.discussion ? html`<button type="button" @click=${() => this.#requestContext(entry)}>${CONVERSATION_TEXT.text(this, "readDiscussion")}</button>` : nothing}${this.#context.value ? (entry.contexts ?? []).map(link => html`<button type="button" @click=${() => this.#requestContext({ ...entry, discussion: link.id })}>${link.label} →</button>`) : nothing}</div>
        ${entry.attachments?.length ? this.#attachments(entry.id, entry.attachments) : nothing}</article></li>`)}</ol>
        ${!entries.length && !busy && !session.error.value ? html`<p class="ac-empty">${CONVERSATION_TEXT.text(this, "empty")}</p>` : nothing}
        ${session.hasNewer.value ? html`<div class="ac-edge"><button type="button" ?disabled=${!!busy} @click=${() => this.#newer()}>${CONVERSATION_TEXT.text(this, "loadNewer")}</button></div>` : nothing}
        <div class="ac-reserve" data-end="after" aria-hidden="true"></div>
      </div>
      <div class="ac-feedback"><aster-progress-status .busy=${!!busy} .error=${session.error.value} .pendingText=${CONVERSATION_TEXT.text(this, busy === "older" ? "loadingEarlier" : "loadingConversation")} .completeText=${CONVERSATION_TEXT.text(this, "historyUpdated")} .reserveSpace=${true}></aster-progress-status>${session.error.value ? html`<button type="button" @click=${() => session.retry(this.#protectedIds())}>${CONVERSATION_TEXT.text(this, "retryHistory")}</button>` : nothing}${session.interrupted.value && !session.error.value ? html`<span class="ac-interrupted" role="status">${CONVERSATION_TEXT.text(this, "liveInterrupted")}</span><button type="button" @click=${() => session.retry()}>${CONVERSATION_TEXT.text(this, "retryLive")}</button>` : nothing}${newer ? html`<button type="button" @click=${() => this.#latest()}>${CONVERSATION_TEXT.text(this, newer === 1 ? "newOne" : "newMany", { count: newer })}</button>` : nothing}${this.#selection.value && this.#passages.value ? html`<div class="ac-selection"><span>${CONVERSATION_TEXT.text(this, "textSelected")}</span><button type="button" aria-haspopup="menu" @click=${(event: MouseEvent) => this.#showSelectionMenu(event.currentTarget as HTMLElement)}>${CONVERSATION_TEXT.text(this, "selectionActions")}</button><button type="button" aria-label=${CONVERSATION_TEXT.text(this, "dismissPassage")} @click=${() => { this.#selection.value = undefined; }}>×</button></div>` : nothing}</div>
      ${this.#readingOnly.value || this.composer === false ? nothing : this.#compose(session, this.composer)}
      <span class="ac-sr" role="status" aria-live="polite">${this.#status.value}</span><aster-menu class="ac-selection-menu"></aster-menu><div class="ac-preview-root"></div>`;
  }

  #compose(session: ConversationSession<E>, options: ConversationComposerOptions | undefined): View {
    const expanded = !!options?.focus && this.#focusEnabled.value && !!session.adapter.send;
    const markdown = session.draftFormat === "markdown";
    const secondary = options?.secondaryAction;
    const state = session.sendState.value, reviewing = state === "reviewing", review = session.review.value;
    // A held reply leaves the editor free for the next one.
    const busy = state === "reviewing" || state === "sending";
    const actionError = secondary?.error.value;
    const label = options?.draftLabel ?? CONVERSATION_TEXT.text(this, "replyTo", { title: session.title });
    const files = session.adapter.send ? session.files : undefined;
    const attached = files?.attachments.value.length ?? 0;
    const waiting = files ? files.uploading.value ? "filesWaiting" : !files.settled.value ? "filesUnsettled" : undefined : undefined;
    const inline = { upload: !!options?.richText && !!options.attachments?.upload, images: !!options?.formats?.includes("image") };
    const drag = files ? {
      enter: (event: DragEvent) => { if (!carriesFiles(event)) return; this.#dragDepth++; this.#dropping.value = true; },
      over: (event: DragEvent) => { if (!carriesFiles(event)) return; event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = "copy"; },
      leave: (event: DragEvent) => { if (!carriesFiles(event)) return; if (--this.#dragDepth <= 0) { this.#dragDepth = 0; this.#dropping.value = false; } },
      drop: { capture: true, handleEvent: (event: DragEvent) => { this.#dragDepth = 0; this.#dropping.value = false; takeFiles(event, files, inline); } },
    } : undefined;
    const picker = files ? html`<input type="file" multiple hidden class="ac-file-input" tabindex="-1" aria-hidden="true"
        accept=${files.accept?.join(",") ?? nothing}
        @change=${(event: Event) => { const input = event.currentTarget as HTMLInputElement; files.add([...(input.files ?? [])]); input.value = ""; }}>
      <aster-button class="ac-compose-attach" .size=${"sm"} .labelled=${false} .label=${CONVERSATION_TEXT.text(this, "attachFiles")} .icon=${attachIcon}
        .disabled=${busy}
        @click=${(event: MouseEvent) => (event.currentTarget as Element).parentElement?.querySelector<HTMLInputElement>(".ac-file-input")?.click()}></aster-button>` : nothing;
    const chips = files ? draftFilesView(this, files, this.#preview.value ? (file, opener) => this.#previewDraft(file, opener) : undefined,
      file => this.#previewable(file, this.#preview.value) === true) : nothing;
    const shortcuts = {
      capture: true,
      handleEvent: (event: KeyboardEvent) => {
        if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.isComposing || event.keyCode === 229) return;
        if (!(event.target as Element).closest("textarea,[contenteditable]")) return;
        event.preventDefault();
        event.stopPropagation();
        if (session.adapter.send && !["reviewing", "sending"].includes(session.sendState.peek())) void this.#send();
      },
    };
    const actions = html`
      ${picker}
      ${expanded ? html`<aster-button class="ac-compose-expand" .size=${"sm"} .labelled=${false}
        .label=${CONVERSATION_TEXT.text(this, "openComposer")} .popup=${"dialog"} .icon=${expandComposerIcon}
        @click=${(event: MouseEvent) => this.emit("conversation-focus", {
          pane: this, opener: event.currentTarget as HTMLElement, composing: true,
        })}></aster-button>` : nothing}
      ${reviewing ? html`<aster-button .size=${"sm"} .label=${CONVERSATION_TEXT.text(this, "stopReview")}
        @click=${() => session.cancelReview()}></aster-button>` : nothing}
      ${secondary ? html`<aster-button .size=${"sm"} .label=${secondary.label} .busy=${secondary.busy}
        .reason=${secondary.reason.value} .disabled=${busy}
        @click=${() => void secondary.execute().catch(() => {})}></aster-button>` : nothing}
      <aster-button .type=${"submit"} .tone=${"primary"} .size=${"sm"}
        .label=${state === "sending" ? CONVERSATION_TEXT.text(this, "sending") : reviewing ? CONVERSATION_TEXT.text(this, "reviewing") : options?.sendLabel ?? CONVERSATION_TEXT.text(this, "send")}
        .busy=${busy}
        .reason=${waiting ? CONVERSATION_TEXT.text(this, waiting) : session.sendBlocked.value}
        .disabled=${!session.adapter.send || busy || waiting !== undefined || (!session.draft.value.trim() && !attached)}></aster-button>`;
    return html`<form class="ac-composer" data-tone=${options?.tone ?? nothing} ?data-keyboard=${this.#keyboard.value} ?data-dropping=${!!drag && this.#dropping.value}
      @dragenter=${drag?.enter ?? nothing} @dragover=${drag?.over ?? nothing} @dragleave=${drag?.leave ?? nothing} @drop=${drag?.drop ?? nothing}
      @paste=${files ? { capture: true, handleEvent: (event: ClipboardEvent) => takeFiles(event, files, inline) } : nothing}
      ${styles({ "--ac-compose-lines": options?.lines })}
      @focusin=${this.#watchKeyboard} @focusout=${this.#watchKeyboard} @submit=${(event: Event) => { event.preventDefault(); void this.#send(); }}
      @keydown=${options || markdown ? shortcuts : nothing}>
      ${heldView(this, session as unknown as ConversationSession, (void this.#now.value, Date.now()), {
        undone: back => { this.#status.value = CONVERSATION_TEXT.text(this, back ? "notSentBack" : "notSentKept"); if (back) this.focusComposer(); },
        confirming: this.#confirming.value,
        confirm: id => { this.#confirming.value = id; },
        edited: () => this.focusComposer(),
      })}
      ${this.#replyTargetView(session)}
      ${this.#awaitingView(session)}
      ${markdown ? html`<aster-markdown-composer .session=${session} .options=${options} .mode=${this.draftMode ?? this.#ownMode} .actions=${actions} .attached=${chips}></aster-markdown-composer>`
        : html`${keyed(session, keyed(label, html`<label><span class="ac-compose-label">${label}</span><span class="ac-compose-editor"><textarea aria-label=${label} rows="2"
          .value=${session.draft.value} @input=${(event: Event) => { session.draft.value = (event.target as HTMLTextAreaElement).value; }}></textarea></span></label>`))}
          ${chips}
          <footer><div class="ac-compose-actions">${actions}</div></footer>`}
      ${actionError !== undefined ? html`<p role="alert" class="ac-error">${actionError instanceof Error ? actionError.message : CONVERSATION_TEXT.text(this, "actionFailed")}</p>` : nothing}
      ${review ? html`<p role="status" class="ac-review" data-action=${review.action}>${review.message ?? CONVERSATION_TEXT.text(this, review.action === "edit" ? "reviewEdit" : "reviewCancel")}</p>` : nothing}
      ${drag ? html`<p class="ac-drop-hint" aria-hidden="true">${CONVERSATION_TEXT.text(this, "dropFiles")}</p>
        <div class="ac-sr" role="status" aria-atomic="false">${this.#announcer.view(this, files!)}</div>` : nothing}
      ${this.#sendFailure(session as unknown as ConversationSession)}
      ${this.#sharedFiles(session as unknown as ConversationSession)}
      ${this.#setAsideList(session as unknown as ConversationSession)}
    </form>`;
  }

  /** What went wrong with the last send; an unresolved send also offers the ways to settle it. */
  #sendFailure(session: ConversationSession): View {
    const guard = session.sendGuard.value, error = session.sendError.value;
    if (!guard) return error ? html`<p role="alert" class="ac-error">${isSetAsideText(error) ? error : sendFailureText(this, error, session.sendOutcome.value)}</p>` : nothing;
    const t = (key: Parameters<typeof CONVERSATION_TEXT.text>[1]) => CONVERSATION_TEXT.text(this, key);
    // The refusal says why the send didn't go; the failure says what became of the earlier one.
    return html`<div class="ac-send-guard" role="alert" aria-label=${t("sendGuardLabel")}>
      <p class="ac-error">${sendFailureText(this, guard.error, guard.outcome)}</p>
      ${error && error !== guard.error ? html`<p class="ac-error">${error}</p>` : nothing}
      ${guard.checking ? html`<p class="ac-compose-status" role="status">${t("checkingStatus")}</p>`
        : guard.inconclusive ? html`<p class="ac-compose-status" role="status">${t("checkInconclusive")}</p>` : nothing}
      <div class="ac-send-guard-actions">
        ${guard.canCheck ? html`<aster-button .size=${"sm"} .label=${t("checkStatus")} .busy=${guard.checking} @click=${() => void session.checkSend()}></aster-button>` : nothing}
        <span class="ac-compose-status">${t("sendGuardChoose")}</span>
        <aster-button .size=${"sm"} .label=${t("foundSend")} @click=${() => session.resolveSend("found")}></aster-button>
        <aster-button .size=${"sm"} .label=${t("setAsideSend")} @click=${() => session.resolveSend("set-aside")}></aster-button>
      </div>
    </div>`;
  }

  /** Files the draft shares with an unresolved send, and what the person can do about them. */
  #sharedFiles(session: ConversationSession): View {
    const shared = session.sharedFiles.value;
    if (!shared.length) return nothing;
    // The earlier send's own check sits with it: Check status on the guard, Check again in the set-aside list.
    const names = shared.map(s => `“${s.attachment.name}”`).join(", ");
    return html`<p class="ac-shared-files" role="status">${CONVERSATION_TEXT.text(this, "sharedFile", { files: names })}</p>`;
  }

  /** Sends set aside: each may still have gone, and can be checked again without sending anything. */
  #setAsideList(session: ConversationSession): View {
    const aside = session.setAside.value;
    if (!aside.length) return nothing;
    const t = (key: Parameters<typeof CONVERSATION_TEXT.text>[1], params?: Readonly<Record<string, string>>) => CONVERSATION_TEXT.text(this, key, params);
    return html`<ul class="ac-set-aside" aria-label=${t("setAsideLabel")}>
      ${aside.map(a => html`<li data-aside=${a.id}>
        <span class="ac-set-aside-text">${t("setAsideItem", { message: a.text || a.attachments.map(f => f.name).join(", ") })}</span>
        ${a.checking ? html`<span class="ac-compose-status" role="status">${t("checkingStatus")}</span>`
          : a.inconclusive ? html`<span class="ac-compose-status" role="status">${t("asideInconclusive")}</span>` : nothing}
        ${a.canCheck ? html`<aster-button .size=${"sm"} .label=${t("checkAgain")} .busy=${a.checking} @click=${() => void session.checkSetAside(a.id)}></aster-button>` : nothing}
      </li>`)}
    </ul>`;
  }

  protected override updated(): void {
    this.#scroller = this.querySelector<HTMLElement>(".ac-scroll") ?? undefined;
    const session = this.#session.peek();
    if (session?.adapter.send) followHeld(session as unknown as ConversationSession, this.#toaster.peek(), this);
    if (session && session !== this.#current) this.#lastSentSeen = session.lastSent.peek();
    else if (session) this.#followOwn(session);
    // The countdown text moves on each second while a reply waits.
    const waiting = !!session?.held.peek().some(r => !r.stopped);
    if (waiting && !this.#tick) this.#tick = setInterval(() => {
      if (this.isConnected) { this.#now.value = Date.now(); return; }
      clearInterval(this.#tick); this.#tick = undefined;
    }, 1000);
    else if (!waiting && this.#tick) { clearInterval(this.#tick); this.#tick = undefined; }
    if (!session) return;
    if (session !== this.#current) {
      this.#current = session; this.#previous = []; this.#anchor = undefined; this.#following.value = true; this.#arrivals.value = 0;
      this.#reserve(0, 0);
      // Followed changes must not push out what this pane is reading, focusing or has selected.
      this.#unprotect?.(); this.#unprotect = session.protect(() => this.#protectedIds());
    }
    const entries = session.entries.peek();
    if (entries !== this.#previous) {
      const previousIds = new Set(this.#previous.map(entry => entry.id));
      const lastOrder = this.#previous.at(-1)?.order;
      const arrivals = lastOrder === undefined ? 0 : entries.filter(entry => !previousIds.has(entry.id) && compareOrder(entry.order, lastOrder) > 0).length;
      this.#page = Math.max(this.#page, entries.filter(entry => !previousIds.has(entry.id)).length);
      if (arrivals && !this.#following.peek() && session.updateKind === "receive") {
        this.#arrivals.value += arrivals; this.#status.value = CONVERSATION_TEXT.text(this, "arrivalKept");
      }
      this.#previous = entries;
    }
    this.#ids = entries.map(entry => entry.id);
    this.#restore();
    this.#watchAwaiting();
  }

  #article(id: string): HTMLElement | undefined { return [...this.querySelectorAll<HTMLElement>("article[data-entry]")].find(article => article.dataset["entry"] === id); }
  #capture(): void {
    const scroller = this.#scroller;
    if (!scroller || !scroller.clientHeight) return;
    const top = scroller.getBoundingClientRect().top;
    const article = [...this.querySelectorAll<HTMLElement>("article[data-entry]")].find(item => item.getBoundingClientRect().bottom > top + 2);
    if (!article) return;
    const offset = article.getBoundingClientRect().top - top;
    this.#anchor = { id: article.dataset["entry"]!, offset, index: this.#ids.indexOf(article.dataset["entry"]!), ...(offset >= scroller.clientHeight ? { unseen: true } : {}) };
  }
  #restore(): void {
    const scroller = this.#scroller;
    const session = this.#session.peek();
    if (!session || !scroller) return;
    if (!scroller.clientHeight) { this.#hidden = true; return; }
    // Hiding resets the scroll position: put back the last one before measuring what content moved.
    if (this.#hidden) { this.#hidden = false; this.#setScroll(this.#scrollTop); }
    // A window without the newest entries cannot be followed; read it from its start instead.
    if (this.#following.peek() && session.hasNewer.peek() && this.#ids.length) {
      this.#following.value = false;
      this.#anchor ??= { id: this.#ids[0]!, offset: 0, index: 0 };
      this.#prime = true;
    }
    if (this.#following.peek()) {
      this.#reserve(session.hasOlder.peek() ? Math.max(this.#before, this.#target()) : 0, 0);
      this.#setScroll(scroller.scrollHeight);
    } else if (this.#anchor) {
      let article = this.#article(this.#anchor.id);
      if (!article) {
        const lostFocus = this.#focusedId === this.#anchor.id;
        article = this.#article(this.#ids[Math.min(this.#anchor.index, this.#ids.length - 1)] ?? "");
        if (article) { this.#anchor = { ...this.#anchor, id: article.dataset["entry"]! }; this.#status.value = CONVERSATION_TEXT.text(this, "previousGone"); if (lostFocus) article.focus({ preventScroll: true }); }
      }
      if (article && this.#prime) {
        this.#prime = false;
        const target = this.#target(), added = (session.hasOlder.peek() ? Math.max(this.#before, target) : 0) - this.#before;
        this.#reserve(this.#before + added, session.hasNewer.peek() ? Math.max(this.#after, target) : 0);
        this.#setScroll(scroller.scrollTop + added);
        this.#extent = scroller.scrollHeight;
      }
      if (article) {
        // Entries added above push the anchor down and entries evicted above pull it up; the
        // reserve above takes up the difference, and only what it cannot is a scroll.
        const shift = article.getBoundingClientRect().top - scroller.getBoundingClientRect().top - this.#anchor.offset;
        let before = this.#before;
        if (shift > 0) before -= Math.min(shift, before);
        else if (shift < 0 && session.hasOlder.peek()) before -= shift;
        this.#reserve(before, this.#after);
        // Entries added or evicted below change the extent; the reserve below keeps it.
        const grown = scroller.scrollHeight - this.#extent;
        let after = this.#after;
        if (!session.hasNewer.peek()) after = this.#dragging ? after : 0;
        else if (grown < 0) after -= grown;
        else after -= Math.min(grown, after);
        // The beginning is loaded: the reserve above goes, moving the thumb the way the reader is going.
        if (!session.hasOlder.peek() && !this.#dragging) before = 0;
        this.#reserve(before, after);
        // Whatever the reserves could not take, or the browser clamped, is one scroll back to the anchor.
        // A reader looking at reserve sees no entry to keep in place: the position, and so the thumb,
        // stays, and the arriving entries take the reserve's place on screen.
        const drift = article.getBoundingClientRect().top - scroller.getBoundingClientRect().top - this.#anchor.offset;
        if (Math.abs(drift) >= 0.5 && !this.#anchor.unseen) this.#setScroll(scroller.scrollTop + drift);
      }
    }
    this.#extent = scroller.scrollHeight;
    this.#capture();
    this.#continue();
  }
  /** The height of one page of entries, as the pane has seen them arrive. */
  #pageHeight(): number {
    const list = this.querySelector<HTMLElement>(".ac-entries"), count = this.#ids.length;
    return count && list ? list.offsetHeight / count * this.#page : 0;
  }
  /** The reserve kept at an end that has more to load: room for pages to arrive without moving the thumb. */
  #target(): number { return Math.round(Math.max(this.#scroller!.clientHeight * 2, this.#pageHeight() * 2.5)); }
  #reserve(before: number, after: number): void {
    this.#before = Math.max(0, Math.round(before)); this.#after = Math.max(0, Math.round(after));
    this.#scroller?.style.setProperty("--ac-reserve-before", `${this.#before}px`);
    this.#scroller?.style.setProperty("--ac-reserve-after", `${this.#after}px`);
  }
  /** Shows reserved space as loaded entries when the reader stopped inside it. */
  #continue(): void {
    const scroller = this.#scroller, session = this.#session.peek();
    if (!scroller || !session || session.busy.peek() || !this.#auto.peek() || session.error.peek() || this.#following.peek()) return;
    if (session.hasOlder.peek() && scroller.scrollTop < this.#before + scroller.clientHeight / 2 && this.#room(this.#before)) queueMicrotask(() => void this.#older());
    else if (session.hasNewer.peek() && scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < this.#after + scroller.clientHeight / 2 && this.#room(this.#after)) queueMicrotask(() => void this.#newer());
  }
  /** While the thumb is held, only a page the reserve can take loads; the rest load on release. */
  #room(reserve: number): boolean { return !this.#dragging || reserve >= this.#pageHeight();
  }
  /**
   * Tops the reserves up as the reader moves, never against them. Behind the reader any amount
   * up to what they moved only speeds the thumb their way; ahead of them, less than they moved
   * slows it but never turns it back. Never while the thumb is held: a scroll position set then
   * fights the pointer.
   */
  #replenish(moved: number): void {
    const scroller = this.#scroller, session = this.#session.peek();
    if (!scroller || !session || this.#dragging || this.#following.peek() || !moved) return;
    const target = this.#target(), distance = Math.abs(moved);
    const need = (reserve: number, more: boolean) => more ? Math.max(0, target - reserve) : 0;
    const above = Math.min(need(this.#before, session.hasOlder.peek()), distance * (moved < 0 ? 0.75 : 1));
    const below = Math.min(need(this.#after, session.hasNewer.peek()), distance * (moved > 0 ? 0.75 : 1));
    if (!above && !below) return;
    this.#reserve(this.#before + above, this.#after + below);
    if (above) { this.#setScroll(scroller.scrollTop + above); this.#scrollTop = scroller.scrollTop; }
    this.#extent = scroller.scrollHeight;
  }
  #moving(): void {
    this.#scroller?.toggleAttribute("data-scrolling", true);
  }
  #hovering(event: PointerEvent): void {
    // Content moving under a still pointer reports no movement; only a real move shows hover controls again.
    const last = this.#pointer;
    this.#pointer = { x: event.screenX, y: event.screenY };
    if (last && (last.x !== event.screenX || last.y !== event.screenY)) this.#scroller?.removeAttribute("data-scrolling");
  }
  #press(event: PointerEvent): void {
    // The scroller itself is the target only for its scrollbar and padding.
    if (event.target !== this.#scroller) return;
    this.#dragging = true;
    const release = () => {
      this.#dragging = false; removeEventListener("pointerup", release); removeEventListener("pointercancel", release);
      // The thumb released at an end means that end of the conversation, which the window may not hold yet.
      const scroller = this.#scroller, session = this.#session.peek();
      if (scroller && session && !session.busy.peek()) {
        if (scroller.scrollTop <= 1 && session.hasOlder.peek()) return void this.#edge("earliest");
        if (scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= 1 && session.hasNewer.peek()) return void this.#latest();
      }
      this.#restore();
    };
    addEventListener("pointerup", release); addEventListener("pointercancel", release);
  }
  /** Marks input that moves the history: wheel, touch, a press or a key, anywhere in the pane. */
  #intend = (): void => { this.#intent = performance.now(); };
  #setScroll(top: number): void {
    if (!this.#scroller) return;
    this.#scroller.scrollTop = top; this.#programmatic = this.#scrollTop = this.#scroller.scrollTop;
  }
  #scroll(): void {
    const scroller = this.#scroller;
    if (!scroller) return;
    if (this.#programmatic !== undefined && Math.abs(scroller.scrollTop - this.#programmatic) < 1) { this.#programmatic = undefined; return; }
    this.#programmatic = undefined;
    const moved = scroller.scrollTop - this.#scrollTop, direction = Math.sign(moved);
    // While following, a small move nobody made (the browser clamping the position while the content
    // is briefly shorter) keeps the latest in view. A large jump, such as find in page, is the reader's.
    if (this.#following.peek() && performance.now() - this.#intent > INTENT_MS && Math.abs(moved) < scroller.clientHeight / 2) {
      this.#setScroll(scroller.scrollHeight);
      return;
    }
    this.#scrollTop = scroller.scrollTop;
    this.#replenish(moved);
    this.#following.value = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < 24 && !this.#session.peek()?.hasNewer.peek();
    if (this.#following.peek()) this.#arrivals.value = 0;
    this.#moving();
    this.#capture();
    this.#extent = scroller.scrollHeight;
    // Load a page while the reader is still a screen from the reserve, so it is usually there in time.
    if (this.#auto.peek() && !this.#session.peek()?.error.peek()) {
      const margin = this.#before + scroller.clientHeight, below = this.#after + scroller.clientHeight;
      if (direction < 0 && scroller.scrollTop < margin && this.#room(this.#before)) void this.#older();
      else if (direction > 0 && scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < below && this.#room(this.#after)) void this.#newer();
    }
  }
  #protectedIds(): readonly string[] {
    const ids = new Set<string>();
    if (this.#anchor) ids.add(this.#anchor.id);
    const active = document.activeElement?.closest<HTMLElement>("article[data-entry]");
    if (active && this.contains(active)) ids.add(active.dataset["entry"]!);
    const selection = getSelection();
    if (selection?.rangeCount && !selection.isCollapsed) {
      const range = selection.getRangeAt(0);
      for (const article of this.querySelectorAll<HTMLElement>("article[data-entry]")) if (range.intersectsNode(article)) ids.add(article.dataset["entry"]!);
    }
    return [...ids];
  }
  async #older(): Promise<void> {
    const session = this.#session.peek();
    if (!session?.hasOlder.peek() || session.busy.peek()) return;
    this.#following.value = false; this.#capture(); await session.loadOlder(this.#protectedIds());
  }
  async #newer(): Promise<void> { this.#capture(); await this.#session.peek()?.loadNewer(this.#protectedIds()); }
  /** Opens the oldest entries with the first at the top, the thumb staying where the reader left it. */
  async #edge(at: "earliest"): Promise<void> {
    const session = this.#session.peek();
    if (!session) return;
    this.#following.value = false;
    const ok = await session.open(at);
    if (!ok || !this.isConnected || !this.#ids.length) return;
    this.#reserve(0, session.hasNewer.peek() ? this.#target() : 0);
    this.#setScroll(0);
    this.#extent = this.#scroller!.scrollHeight;
    this.#capture();
    this.#restore();
  }
  async #latest(): Promise<void> {
    const session = this.#session.peek();
    if (!session) return;
    const ok = await session.open();
    if (ok && this.isConnected) { this.#following.value = true; this.#arrivals.value = 0; this.#restore(); }
  }
  #lastSentSeen: string | undefined;
  /** A held reply that went out is the person's own: follow to it, as after sending at once. */
  #followOwn(session: ConversationSession<E>): void {
    const sent = session.lastSent.peek();
    if (sent === this.#lastSentSeen) return;
    this.#lastSentSeen = sent;
    if (sent === undefined || !this.isConnected) return;
    this.#status.value = CONVERSATION_TEXT.text(this, "replySent");
    if (session.hasNewer.peek()) void this.#latest();
    else { this.#following.value = true; this.#arrivals.value = 0; this.#restore(); }
  }

  async #send(): Promise<void> {
    const session = this.#session.peek();
    if (!session) return;
    const heldBefore = session.held.peek().length;
    if (await session.send(() => this.#protectedIds())) {
      if (session.held.peek().length > heldBefore) {
        const reply = session.held.peek().at(-1)!;
        this.#status.value = CONVERSATION_TEXT.text(this, "heldAnnounce", { seconds: Math.round(((reply.sendsAt ?? Date.now()) - Date.now()) / 1000) });
        return;
      }
      this.#status.value = CONVERSATION_TEXT.text(this, "replySent");
      // The person's own reply is where they want to be, not news to count.
      if (session.hasNewer.peek()) void this.#latest();
      else if (this.isConnected) { this.#following.value = true; this.#arrivals.value = 0; this.#restore(); }
      return;
    }
    // Back to editing: the editor takes focus with the part the review is about selected.
    const review = session.review.peek();
    if (review?.action !== "edit" || !this.isConnected) return;
    await new Promise(resolve => requestAnimationFrame(resolve));
    const editor = this.querySelector<HTMLTextAreaElement>(".ac-composer textarea");
    // The rich editor has no source offsets to select; it takes focus.
    if (!editor) return void this.querySelector<HTMLElement>(".ac-composer aster-rich-text")?.focus();
    editor.focus();
    if (review.range) editor.setSelectionRange(Math.max(0, review.range.start), Math.min(editor.value.length, review.range.end));
  }
  /** Answers this entry when the adapter takes entry replies, otherwise the conversation. */
  #replyButton(session: ConversationSession<E>, entry: E): View {
    const name = entry.principal?.displayName ?? entry.author;
    const label = session.adapter.replies === "entry" ? CONVERSATION_TEXT.text(this, "replyToEntry", { author: name }) : CONVERSATION_TEXT.text(this, "replyToConversation");
    return html`<button type="button" aria-label=${label} title=${label} @click=${() => { session.replyTo(entry.id); this.focusComposer(); }}>${messageIcons.reply}</button>`;
  }

  /** What the conversation waits on the person for, above the editor, until the entry is wholly in view. */
  #awaitingView(session: ConversationSession<E>): View {
    const awaiting = this.#awaiting.value;
    if (!awaiting || this.#awaitingInView.value) return nothing;
    const entry = session.entries.value.find(e => e.id === awaiting.entryId);
    const excerpt = awaiting.excerpt ?? entry?.text.trim().replace(/\s+/g, " ").slice(0, 240);
    const name = entry ? entry.principal?.displayName ?? entry.author : undefined;
    return html`<div class="ac-awaiting" role="group" aria-labelledby=${this.#awaitingId}>
      <p class="ac-awaiting-text" id=${this.#awaitingId}><span class="ac-awaiting-label">${awaiting.label ?? CONVERSATION_TEXT.text(this, "awaitingLabel")}</span>${name ? html` <span class="ac-awaiting-by">${name}</span>` : nothing}${excerpt ? html` <span class="ac-awaiting-excerpt" dir=${textDir(excerpt)}>${excerpt}</span>` : nothing}</p>
      <button type="button" class="ac-awaiting-show" @click=${() => void this.reveal(awaiting.entryId, { block: this.#article(awaiting.entryId) ? "nearest" : "start" })}>${CONVERSATION_TEXT.text(this, "showAwaiting")}</button></div>`;
  }

  /** Follows the awaited entry's article, which comes and goes as the window moves. */
  #watchAwaiting(): void {
    const id = this.#awaiting.peek()?.entryId, scroller = this.#scroller;
    const article = id && scroller ? this.#article(id) : undefined;
    if (article === this.#watched && scroller === this.#watchRoot) return;
    this.#visibility?.disconnect(); this.#visibility = undefined;
    this.#watched = article; this.#watchRoot = scroller;
    if (!article || !scroller) { this.#awaitingInView.value = false; return; }
    // Measured once now so the strip never flashes, then followed; the entry's box decides, whatever the thresholds saw.
    this.#awaitingInView.value = inScroller(article.getBoundingClientRect(), scroller.getBoundingClientRect());
    this.#visibility = new IntersectionObserver(() => {
      this.#awaitingInView.value = inScroller(article.getBoundingClientRect(), scroller.getBoundingClientRect());
    }, { root: scroller, threshold: Array.from({ length: 101 }, (_, i) => i / 100) });
    this.#visibility.observe(article);
  }

  /** The entry the draft answers, above the editor, with a way to see it and a way to stop answering it. */
  #replyTargetView(session: ConversationSession<E>): View {
    const target = session.replyTarget.value;
    if (!target) return nothing;
    if (target.unavailable) return html`<div class="ac-reply-target" data-unavailable>
      <p class="ac-reply-target-text">${CONVERSATION_TEXT.text(this, "targetGone")}</p>
      <button type="button" class="ac-draft-file-action" aria-label=${CONVERSATION_TEXT.text(this, "removeTarget")} title=${CONVERSATION_TEXT.text(this, "removeTarget")}
        @click=${() => { session.clearReply(); this.focusComposer(); }}>×</button></div>`;
    const stop = CONVERSATION_TEXT.text(this, "stopReplying", { author: target.author });
    return html`<div class="ac-reply-target" data-kind=${target.note ? "note" : "message"}>
      <button type="button" class="ac-reply-target-show" title=${CONVERSATION_TEXT.text(this, "showOriginal")} @click=${() => void this.reveal(target.entryId)}>
        <span class="ac-reply-target-by">${messageIcons.reply}${CONVERSATION_TEXT.text(this, "replyingTo", { author: target.author })}${target.note ? html` <span class="ac-badge">${CONVERSATION_TEXT.text(this, "internalNote")}</span>` : nothing}</span>
        <span class="ac-reply-target-excerpt" dir=${textDir(target.excerpt)}>${target.excerpt}</span>
      </button>
      <button type="button" class="ac-draft-file-action" aria-label=${stop} title=${stop} @click=${() => { session.clearReply(); this.focusComposer(); }}>×</button></div>`;
  }

  /** The original an entry answers, as the service lets this reader see it. */
  #inReplyTo(session: ConversationSession<E>, ref: NonNullable<E["replyTo"]>): View {
    if (ref.available === false) return html`<p class="ac-in-reply" data-unavailable>${CONVERSATION_TEXT.text(this, "originalUnavailable")}</p>`;
    const by = ref.author ? CONVERSATION_TEXT.text(this, "inReplyTo", { author: ref.author }) : CONVERSATION_TEXT.text(this, "inReplyToMessage");
    return html`<button type="button" class="ac-in-reply" @click=${() => void this.reveal(ref.entryId)}>
      <span class="ac-in-reply-by">${by}</span>${ref.excerpt ? html`<span class="ac-in-reply-excerpt" dir=${textDir(ref.excerpt)}>${ref.excerpt}</span>` : nothing}</button>`;
  }

  /**
   * Each file with its own compact Preview and Download. A file the preview
   * cannot show says why beside its Download, so nobody opens it to find out.
   */
  #attachments(entryId: string, files: readonly ConversationAttachment[]): View {
    const t = (key: Parameters<typeof CONVERSATION_TEXT.text>[1], params?: Readonly<Record<string, string | number>>) => CONVERSATION_TEXT.text(this, key, params);
    const settings = this.#preview.value;
    const shown = files.map(file => this.#usable(file.reference) ? this.#previewable(file, settings) : "unavailable" as const);
    const previewable = files.filter((_, i) => shown[i] === true);
    return html`<ul class="ac-attachments" aria-label=${t("attachments")}>${files.map((file, i) => {
      const can = shown[i]!;
      const note = can === true || !settings ? undefined
        : can === "unavailable" ? t("attachmentUnavailable") : can === "too-large" ? t("attachmentTooLarge") : t("attachmentNoPreview");
      const noteId = note ? `${this.#notesId}-${entryId}-${i}` : undefined;
      return html`<li class="ac-attachment" ?data-unavailable=${can === "unavailable"} ?data-download-only=${can !== true}>
        ${attachIcon}<bdi class="ac-attachment-name">${fileName(file.name)}</bdi>${file.size !== undefined ? html`<bdi class="ac-attachment-size">${fileSize(this, file.size)}</bdi>` : nothing}${detailsView(file)}
        ${note ? html`<span class="ac-attachment-note" id=${noteId}>${note}</span>` : nothing}
        <span class="ac-attachment-actions">
          ${can === true ? html`<button type="button" class="ac-attachment-action" aria-haspopup="dialog" aria-label=${t("previewFile", { name: file.name })} title=${t("previewFile", { name: file.name })}
            @click=${(event: MouseEvent) => this.#showPreview(previewable.map(f => this.#sheetFile(f, settings!)), previewable.indexOf(file), event.currentTarget as HTMLElement)}>${previewIcon}</button>` : nothing}
          <button type="button" class="ac-attachment-action" ?disabled=${can === "unavailable"} aria-label=${t("downloadFile", { name: file.name })}
            aria-describedby=${noteId ?? nothing} title=${t("downloadFile", { name: file.name })} @click=${() => void this.#open(file)}>${downloadIcon}</button>
        </span></li>`;
    })}</ul>`;
  }

  /** Whether a reference is a public link or one this pane's resolver handles. */
  #usable(reference: string): boolean {
    const policy = this.composer ? this.composer.attachments : undefined;
    const kind = referenceType(reference, "link", policy);
    return kind === "public" || (kind === "application" && !!policy?.resolve);
  }

  /**
   * Whether the attachment preview can show a file, as the pane's own list decides it: `true`,
   * `"too-large"` for the pane's size limit, `"type"` for a kind it has no loader for (or preview off),
   * or `"unavailable"` for a reference the pane cannot resolve.
   */
  attachmentPreviewState(file: ConversationAttachment): true | "too-large" | "type" | "unavailable" {
    const settings = this.#preview.peek();
    if (!settings) return "type";
    return this.#usable(file.reference) ? this.#previewable(file, settings) : "unavailable";
  }

  /**
   * Opens the pane's preview over the files it can show, starting at `index` of `files` (default 0;
   * when that file cannot be shown, at the next one that can). `opener` takes focus when the preview
   * closes; default the active element. Replaces a preview already open. Returns whether it opened.
   */
  previewAttachment(files: ConversationAttachment | readonly ConversationAttachment[], options: { readonly index?: number; readonly opener?: HTMLElement } = {}): boolean {
    const settings = this.#preview.peek();
    if (!settings || !this.isConnected) return false;
    const list: readonly ConversationAttachment[] = Array.isArray(files) ? files : [files as ConversationAttachment];
    const shown = list.filter(file => this.attachmentPreviewState(file) === true);
    if (!shown.length) return false;
    const from = Math.min(Math.max(Math.trunc(options.index ?? 0) || 0, 0), list.length - 1);
    const first = list.slice(from).find(file => shown.includes(file));
    const active = document.activeElement;
    return this.#showPreview(shown.map(file => this.#sheetFile(file, settings)), first ? shown.indexOf(first) : shown.length - 1,
      options.opener ?? (active instanceof HTMLElement && active !== document.body ? active : this));
  }

  /**
   * Whether the preview can show a file, or why not, within the limits its size
   * already tells. A smaller copy, when the service supplies one, decides.
   */
  #previewable(file: ConversationAttachment | ConversationDraftFile, settings: ReturnType<typeof previewSettings>): true | "too-large" | "type" {
    if (!settings) return "type";
    const copy = "preview" in file ? file.preview : undefined;
    const subject = { name: file.name, type: copy ? copy.type ?? file.type : file.type, size: copy ? copy.size : file.size };
    const kind = previewKind(subject, settings.kinds);
    if (!kind) return "type";
    if (subject.size === undefined) return true;
    const limit = kind === "image" ? settings.maxImage : kind === "pdf" ? settings.maxPdf
      : kind === "document" || kind === "sheet" || kind === "slides" ? settings.maxOffice : Infinity;
    return subject.size <= limit ? true : "too-large";
  }

  #sheetFile(file: ConversationAttachment, settings: NonNullable<ReturnType<typeof previewSettings>>): SheetFile {
    const policy = this.composer ? this.composer.attachments : undefined;
    const copy = file.preview;
    const type = copy ? copy.type ?? file.type : file.type;
    return { name: file.name, size: copy ? copy.size : file.size, type, kind: previewKind({ name: file.name, type }, settings.kinds)!,
      original: { size: file.size, type: file.type, copy: !!copy }, details: attachmentDetails(file),
      source: { kind: "reference", reference: copy ? copy.reference : file.reference, policy },
      download: () => void this.#open(file) };
  }

  /** A draft's ready file: from the chosen `File` when there is one, otherwise from its upload. */
  #previewDraft(file: ConversationDraftFile, opener: HTMLElement): void {
    const settings = this.#preview.peek();
    const kind = settings && previewKind(file, settings.kinds);
    if (!kind) return;
    const blob = file.file;
    const download = () => {
      if (!blob) { if (file.attachment) void this.#open(file.attachment); return; }
      const url = URL.createObjectURL(blob);
      Object.assign(document.createElement("a"), { href: url, download: file.name, rel: "noopener" }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    };
    const source = blob ? { kind: "blob" as const, blob }
      : file.attachment ? { kind: "reference" as const, reference: file.attachment.reference, policy: this.composer ? this.composer.attachments : undefined } : undefined;
    if (!source) return;
    this.#showPreview([{ name: file.name, size: file.size, type: file.type, kind, source, download, details: attachmentDetails(file.attachment ?? {}) }], 0, opener);
  }

  #showPreview(files: readonly SheetFile[], index: number, opener: HTMLElement): boolean {
    const root = this.querySelector<HTMLElement>(":scope > .ac-preview-root");
    if (!root) return false;
    this.#sheet ??= new PreviewSheet(this, root, () => this.#preview.peek());
    this.#sheet.show(files, index, opener);
    return this.#sheet.open;
  }

  /** Downloads a file: a public link as it is, an application reference through the resolver. */
  async #open(file: ConversationAttachment): Promise<void> {
    const policy = this.composer ? this.composer.attachments : undefined;
    const kind = referenceType(file.reference, "link", policy);
    let url: string | undefined, owned = false;
    try {
      this.#status.value = CONVERSATION_TEXT.text(this, "attachmentOpening", { name: file.name });
      if (kind === "public") url = file.reference;
      else if (kind === "application" && policy?.resolve) {
        const resolved = await policy.resolve(file.reference, { signal: AbortSignal.timeout(30_000), kind: "link" });
        if (resolved instanceof Blob) { url = URL.createObjectURL(resolved); owned = true; }
        else if (resolved && canDisplayResolved(resolved, "link")) url = resolved;
      }
      if (!url) throw new Error("unresolved");
      const link = Object.assign(document.createElement("a"), { href: url, download: file.name, rel: "noopener" });
      link.click();
      this.#status.value = "";
    } catch {
      this.#status.value = CONVERSATION_TEXT.text(this, "attachmentFailed", { name: file.name });
    } finally {
      if (owned && url) { const done = url; setTimeout(() => URL.revokeObjectURL(done), 60_000); }
    }
  }

  #step(direction: number): void {
    const active = document.activeElement?.closest<HTMLElement>("article[data-entry]")?.dataset["entry"] ?? this.#selectedTarget ?? this.#anchor?.id;
    const index = active ? this.#ids.indexOf(active) : -1;
    const id = this.#ids[Math.max(0, Math.min(this.#ids.length - 1, index + direction))];
    if (id) { this.#selectedTarget = id; void this.reveal(id); }
  }
  #keys(event: KeyboardEvent): void {
    if ((event.target as Element).closest("textarea,input,select,[contenteditable]")) return;
    if (event.altKey && event.key === "End") { event.preventDefault(); void this.#latest(); }
    if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) { event.preventDefault(); this.#step(event.key === "ArrowUp" ? -1 : 1); }
    if ((event.shiftKey && event.key === "F10") || event.key === "ContextMenu") {
      this.#readSelection();
      const body = getSelection()?.anchorNode?.parentElement?.closest<HTMLElement>("[data-passage-body]");
      if (this.#selection.peek() && body) { event.preventDefault(); this.#showSelectionMenu(body); }
    }
    if (event.key === "Escape") this.#selection.value = undefined;
  }
  #requestContext(entry: E): void { this.#capture(); this.emit("conversation-context", { entry, scope: this.#session.peek()!.scope, pane: this }); }
  #requestPassage(passage: ConversationPassage): void { this.#capture(); this.#selection.value = undefined; this.emit("conversation-passage", { passage, pane: this }); }
  #readSelection(): void {
    const selected = getSelection();
    if (selected?.rangeCount && !selected.isCollapsed && this.contains(selected.anchorNode) && this.contains(selected.focusNode)
      && selected.anchorNode?.parentElement?.closest(".ac-scroll") && this.#following.peek()) {
      this.#capture(); this.#following.value = false;
    }
    if (!this.#passages.peek() || this.#renderer.peek()) return;
    if (this.querySelector(".ac-selection")?.contains(document.activeElement) || this.querySelector("aster-menu")?.contains(document.activeElement)) return;
    const selection = getSelection();
    const element = (node: Node | null | undefined) => node instanceof Element ? node : node?.parentElement;
    const start = element(selection?.anchorNode)?.closest<HTMLElement>("[data-passage-body]");
    const end = element(selection?.focusNode)?.closest<HTMLElement>("[data-passage-body]");
    if (!selection?.rangeCount || selection.isCollapsed || !start || start !== end || !this.contains(start) || !selection.toString().trim()) { this.#selection.value = undefined; return; }
    const entry = this.#session.peek()?.entries.peek().find(item => item.id === start.closest<HTMLElement>("[data-entry]")?.dataset["entry"]);
    if (!entry || entry.kind === "event" || start.textContent !== entry.text) return;
    const range = selection.getRangeAt(0), prefix = range.cloneRange();
    prefix.selectNodeContents(start); prefix.setEnd(range.startContainer, range.startOffset);
    const offset = prefix.toString().length;
    if (!this.#selection.peek()) { this.#capture(); this.#following.value = false; }
    this.#selectionRange = range.cloneRange();
    this.#selection.value = { scope: this.#session.peek()!.scope, entry, exact: range.toString(), start: offset, end: offset + range.toString().length };
  }
  #showSelectionMenu(anchor: HTMLElement | { x: number; y: number }): void {
    const passage = this.#selection.peek(), menu = this.querySelector<Menu>("aster-menu"), range = this.#selectionRange;
    if (!passage || !menu) return;
    const restore = () => { if (range?.startContainer.isConnected) { const selection = getSelection(); selection?.removeAllRanges(); selection?.addRange(range); } };
    const items = [
      { label: CONVERSATION_TEXT.text(this, "copy"), run: () => { restore(); void this.#copyText(passage.exact, CONVERSATION_TEXT.text(this, "selectedCopied")); } },
      { label: CONVERSATION_TEXT.text(this, "discussPassage"), run: () => { restore(); this.#requestPassage(passage); } },
    ];
    const opener = this.#article(passage.entry.id) ?? this.#scroller ?? null;
    if (anchor instanceof HTMLElement) menu.openFrom(anchor, items, CONVERSATION_TEXT.text(this, "selectedText"), opener ?? anchor);
    else menu.openAt(anchor, items, CONVERSATION_TEXT.text(this, "selectedText"), opener);
  }
  async #copyText(text: string, confirmation: string): Promise<void> {
    try {
      if (!navigator.clipboard) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(text); this.#status.value = confirmation;
    } catch { this.#status.value = CONVERSATION_TEXT.text(this, "copyUnavailable"); }
  }
}
define("aster-conversation-pane", ConversationPane);

interface Context<E extends ConversationEntry> { key: string; session: ConversationSession<E> }
const attachmentPreviewOption = t.optional(t.custom("true, false or attachment preview options",
  (value): value is boolean | AttachmentPreviewOptions => { try { previewSettings(value as boolean | AttachmentPreviewOptions); return true; } catch { return false; } },
  { anyOf: [{ type: "boolean" }, { type: "object", additionalProperties: false, properties: {
    kinds: { type: "array", items: { enum: ["image", "text", "json", "pdf", "document", "sheet", "slides"] } },
    maxBytes: { type: "object", additionalProperties: false, properties: { image: { type: "number", exclusiveMinimum: 0 }, pdf: { type: "number", exclusiveMinimum: 0 }, office: { type: "number", exclusiveMinimum: 0 } } },
    textChunk: { type: "number", exclusiveMinimum: 0 },
    office: { type: "object", additionalProperties: false, properties: { document: { asterType: "function" }, workbook: { asterType: "function" }, presentation: { asterType: "function" } } } } }] }));

/** `awaiting` in a registered composition: an entry id, or the structured form. */
const awaitingOption = t.optional(t.custom("an entry id or { entryId, excerpt?, label? }", isAwaiting, {
  anyOf: [{ type: "string", minLength: 1 }, { type: "object", additionalProperties: false, required: ["entryId"],
    properties: { entryId: { type: "string", minLength: 1 }, excerpt: { type: "string" }, label: { type: "string" } } }],
}));

/** Root session is borrowed. Context sessions created through providers are owned. */
export class ConversationReader<E extends ConversationEntry = ConversationEntry> extends AsterElement {
  static readonly tag = "aster-conversation-reader";
  static readonly contract = Object.freeze({
    session: t.optional(t.instance(ConversationSession)),
    contextProvider: t.optional(t.custom("conversation context provider", (value): value is ConversationContextProvider => typeof value === "function", { asterType: "function" })),
    passageProvider: t.optional(t.custom("passage discussion provider", (value): value is ConversationPassageProvider => typeof value === "function", { asterType: "function" })),
    entryRenderer: t.optional(t.custom("conversation entry renderer", (value): value is ConversationEntryRenderer => typeof value === "function", { asterType: "function" })),
    autoLoadHistory: t.optional(t.boolean),
    focusModeEnabled: t.optional(t.boolean),
    composer: composerOptions,
    chrome: chromeOption,
    selfId: t.optional(t.string),
    attachmentPreview: attachmentPreviewOption,
    awaiting: awaitingOption,
    preferences: t.optional(t.instance(Preferences)),
    toaster: t.optional(t.instance(Toaster)),
    readerActions: t.optional(t.custom("focused reader command provider", (value): value is ConversationReaderActions => typeof value === "function", { asterType: "function" })),
  });
  readonly #session = this.prop<ConversationSession<E> | undefined>(undefined);
  readonly #context = this.prop<ConversationContextProvider<E> | undefined>(undefined);
  readonly #passage = this.prop<ConversationPassageProvider<E> | undefined>(undefined);
  readonly #renderer = this.prop<ConversationEntryRenderer<E> | undefined>(undefined);
  readonly #auto = this.prop(true);
  readonly #contexts = this.prop<readonly Context<E>[]>([]);
  readonly #trail = this.prop<readonly string[]>([]);
  readonly #busy = this.prop(false);
  readonly #error = this.prop<string | undefined>(undefined);
  readonly #focusEnabled = this.prop(true);
  readonly #composer = this.prop<false | ConversationComposerOptions | undefined>(undefined);
  readonly #draftMode = this.prop<DraftMode>("rich");
  readonly #preferences = this.prop<Preferences | undefined>(undefined);
  readonly #focusedComposer = this.prop(false);
  readonly #readerActions = this.prop<ConversationReaderActions<E> | undefined>(undefined);
  readonly #readerSession = this.prop<ConversationSession<E> | undefined>(undefined);
  readonly #readerOpen = this.prop(false);
  readonly #readerTitleId = uid("ac-reader");
  readonly #readerLocations = new Map<string, ConversationReadingLocation>();
  #readerOrigin: { pane: ConversationPane<E>; location: ConversationReadingLocation; opener: HTMLElement | null; composing: boolean } | undefined;
  #focusGeneration = 0;
  #request: AbortController | undefined;
  #generation = 0;
  #root: ConversationSession<E> | undefined;
  #returnFocus: { pane: ConversationPane<E>; entryId: string }[] = [];
  get session(): ConversationSession<E> | undefined { return this.#session.value; }
  set session(value: ConversationSession<E> | undefined) { if (this.#session.peek() !== value) this.#reset(); this.#session.value = value; }
  get contextProvider(): ConversationContextProvider<E> | undefined { return this.#context.value; }
  set contextProvider(value: ConversationContextProvider<E> | undefined) { this.#context.value = value; }
  get passageProvider(): ConversationPassageProvider<E> | undefined { return this.#passage.value; }
  set passageProvider(value: ConversationPassageProvider<E> | undefined) { this.#passage.value = value; }
  get entryRenderer(): ConversationEntryRenderer<E> | undefined { return this.#renderer.value; }
  set entryRenderer(value: ConversationEntryRenderer<E> | undefined) { this.#renderer.value = value; }
  get autoLoadHistory(): boolean { return this.#auto.value; }
  set autoLoadHistory(value: boolean) { this.#auto.value = value; }
  get focusModeEnabled(): boolean { return this.#focusEnabled.value; }
  set focusModeEnabled(value: boolean) { this.#focusEnabled.value = value; if (!value) this.closeReader(); }
  /** Passed to every pane; see `ConversationPane.attachmentPreview`. */
  get attachmentPreview(): boolean | AttachmentPreviewOptions { return this.#attachmentPreview.value; }
  set attachmentPreview(value: boolean | AttachmentPreviewOptions | undefined) { previewSettings(value); this.#attachmentPreview.value = value ?? true; }
  readonly #attachmentPreview = this.prop<boolean | AttachmentPreviewOptions>(true);
  /** Passed to the pane showing the reader's own conversation; see `ConversationPane.awaiting`. */
  get awaiting(): ConversationAwaiting | undefined { return this.#awaiting.value; }
  set awaiting(value: string | ConversationAwaiting | undefined) { this.#awaiting.value = normalizeAwaiting(value); }
  readonly #awaiting = this.prop<ConversationAwaiting | undefined>(undefined);
  /** The page's toaster, passed to every pane: held replies count down there with Undo. */
  get toaster(): Toaster | undefined { return this.#toaster.value; }
  set toaster(value: Toaster | undefined) { this.#toaster.value = value; }
  readonly #toaster = this.prop<Toaster | undefined>(undefined);
  /** Passed to every pane; see `ConversationPane.chrome`. */
  get chrome(): boolean | ConversationChrome | undefined { return this.#chrome.value; }
  set chrome(value: boolean | ConversationChrome | undefined) {
    if (!chromeOption.validate(value)) throw new TypeError("Invalid conversation chrome.");
    this.#chrome.value = value;
  }
  /** Passed to every pane; see `ConversationPane.selfId`. */
  get selfId(): string | undefined { return this.#selfId.value; }
  set selfId(value: string | undefined) { this.#selfId.value = value; }
  readonly #chrome = this.prop<boolean | ConversationChrome | undefined>(undefined);
  readonly #selfId = this.prop<string | undefined>(undefined);
  get composer() { return this.#composer.value; }
  set composer(value: false | ConversationComposerOptions | undefined) {
    if (!composerOptions.validate(value)) throw new TypeError("Invalid conversation composer options.");
    if (this.#focusedComposer.peek() && (!value || !value.focus)) this.closeReader();
    this.#composer.value = value;
  }
  /** Where the composer's mode is remembered. Default: the nearest provided preferences, else this browser's storage. */
  get preferences(): Preferences { return this.#preferences.value ?? preferencesOf(this); }
  set preferences(value: Preferences | undefined) {
    this.#preferences.value = value;
    if (this.isConnected) this.#draftMode.value = readDraftMode(this.preferences);
  }
  get readerActions(): ConversationReaderActions<E> | undefined { return this.#readerActions.value; }
  set readerActions(value: ConversationReaderActions<E> | undefined) { this.#readerActions.value = value; }
  get contextCount(): number { return this.#contexts.peek().length; }
  /** Routes confirmed notifications through the viewport's focus/selection protection. */
  receive(scope: string, entry: E): boolean {
    const panes = [...this.querySelectorAll<ConversationPane>("aster-conversation-pane")];
    const pane = (this.#readerOpen.peek() ? panes.find(item => item.classList.contains("ac-reader-pane") && item.session?.scope === scope) : undefined) ?? panes.find(item => item.session?.scope === scope);
    return pane?.receive(entry) ?? false;
  }

  override connectedCallback(): void {
    this.#draftMode.value = readDraftMode(this.preferences);
    super.connectedCallback();
    this.onDisconnect(effect(() => rememberDraftMode(untracked(() => this.preferences), this.#draftMode.value)));
    const context = (event: Event) => {
      const { entry, scope, pane } = (event as CustomEvent<{ entry: E; scope: string; pane: ConversationPane<E> }>).detail;
      const provider = this.#context.peek(); if (provider) void this.#open(signal => provider(entry, scope, signal), pane, entry.id);
    };
    const passage = (event: Event) => {
      const { passage, pane } = (event as CustomEvent<{ passage: ConversationPassage<E>; pane: ConversationPane<E> }>).detail;
      const provider = this.#passage.peek(); if (provider) void this.#open(signal => provider(passage, signal), pane, passage.entry.id, true);
    };
    this.addEventListener("conversation-context", context); this.addEventListener("conversation-passage", passage);
    const focus = (event: Event) => {
      const { pane, opener, composing } = (event as CustomEvent<{ pane: ConversationPane<E>; opener: HTMLElement; composing?: boolean }>).detail;
      this.showReader(pane.session?.scope, opener, composing);
    };
    this.addEventListener("conversation-focus", focus);
    this.onDisconnect(() => { this.removeEventListener("conversation-context", context); this.removeEventListener("conversation-passage", passage); this.removeEventListener("conversation-focus", focus); this.#reset(); });
  }

  /** Opens the focused view of the active or retained discussion. */
  showReader(scope = this.#trail.peek().at(-1) ?? this.#session.peek()?.scope, opener: HTMLElement | null = document.activeElement as HTMLElement | null, compose = false): void {
    if (!this.#focusEnabled.peek() || !scope || this.#readerOpen.peek()) return;
    const pane = [...this.querySelectorAll<ConversationPane<E>>("aster-conversation-pane:not(.ac-reader-pane)")].find(item => item.session?.scope === scope);
    if (!pane?.session) throw new Error("Open the conversation before opening its focused reader.");
    const options = this.#composer.peek();
    const composing = compose && !!(options && options.focus && pane.session.adapter.send);
    this.#readerOrigin = { pane, location: pane.location(), opener, composing };
    this.#focusedComposer.value = composing;
    this.#readerSession.value = pane.session; this.#readerOpen.value = true;
    const generation = ++this.#focusGeneration;
    queueMicrotask(() => {
      const dialog = this.querySelector<HTMLDialogElement>(".ac-focus-dialog");
      if (!dialog || !this.isConnected || generation !== this.#focusGeneration) return;
      dialog.showModal();
      const reader = this.querySelector<ConversationPane>(".ac-reader-pane")!;
      const location = this.#readerLocations.get(scope) ?? this.#readerOrigin!.location;
      void reader.restoreLocation(location).then(() => {
        if (generation !== this.#focusGeneration || !this.#readerOpen.peek()) return;
        if (composing) reader.focusComposer(); else reader.focusReading();
      });
    });
  }
  closeReader(): void {
    const dialog = this.querySelector<HTMLDialogElement>(".ac-focus-dialog");
    if (dialog?.open) dialog.close();
    else if (this.#readerOpen.peek()) { this.#readerOpen.value = false; this.#focusGeneration++; this.#readerOrigin = undefined; }
  }

  async #readerClosed(): Promise<void> {
    const session = this.#readerSession.peek(), pane = this.querySelector<ConversationPane>(".ac-reader-pane");
    if (session && pane) this.#readerLocations.set(session.scope, pane.location());
    const origin = this.#readerOrigin; this.#readerOrigin = undefined;
    this.#readerOpen.value = false; this.#focusedComposer.value = false; const generation = ++this.#focusGeneration;
    if (!origin) return;
    await origin.pane.restoreLocation(origin.location);
    if (generation !== this.#focusGeneration) return;
    if (origin.opener?.isConnected) origin.opener.focus({ preventScroll: true });
    else if (origin.composing) requestAnimationFrame(() => {
      if (generation === this.#focusGeneration) origin.pane.querySelector<HTMLElement>(".ac-compose-expand")?.focus();
    });
    else origin.pane.focusReading();
  }

  readonly #focusKeys = (event: KeyboardEvent): void => {
    if (!this.#focusedComposer.peek() || event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
    event.preventDefault();
    this.closeReader();
  };

  returnToSource(): void {
    this.#request?.abort(); this.#generation++; this.#busy.value = false;
    this.#trail.value = this.#trail.peek().slice(0, -1);
    const source = this.#returnFocus.pop();
    requestAnimationFrame(() => { if (source?.pane.isConnected) source.pane.focusSource(source.entryId); });
  }

  protected render(): View {
    const trail = this.#trail.value, active = trail.at(-1), session = this.#session.value;
    const focused = this.#readerSession.value;
    const composing = this.#focusedComposer.value;
    const pane = (value: ConversationSession<E>, root: boolean) => html`<aster-conversation-pane class=${root ? "ac-main" : "ac-context-pane"} ?hidden=${!root && active !== value.scope} .session=${value} .awaiting=${root ? this.#awaiting.value : undefined} .toaster=${this.#toaster.value} .attachmentPreview=${this.#attachmentPreview.value} .entryRenderer=${this.#renderer.value} .autoLoadHistory=${this.#auto.value} .contextEnabled=${!!this.#context.value} .passagesEnabled=${!!this.#passage.value} .focusEnabled=${this.#focusEnabled.value}
      .readingOnly=${composing && focused === value} .composer=${this.composer} .chrome=${this.#chrome.value} .selfId=${this.#selfId.value} .draftMode=${this.#draftMode}></aster-conversation-pane>`;
    return html`<div class="ac-reader" ?data-context=${!!active}>
      ${session ? pane(session, true) : nothing}
      <section class="ac-context" ?hidden=${!active} aria-label=${CONVERSATION_TEXT.text(this, "focusedDiscussion")}><div class="ac-return"><button type="button" @click=${() => this.returnToSource()}>← ${CONVERSATION_TEXT.text(this, trail.length > 1 ? "returnSource" : "returnReading")}</button><button type="button" aria-label=${CONVERSATION_TEXT.text(this, "returnFromDiscussion")} @click=${() => this.returnToSource()}>×</button></div>${each(this.#contexts.value, item => item.key, item => pane(item.session, false))}</section>
    </div><div class="ac-reader-feedback"><aster-progress-status .busy=${this.#busy.value} .error=${this.#error.value} .pendingText=${CONVERSATION_TEXT.text(this, "opening")} .completeText=${CONVERSATION_TEXT.text(this, "opened")} .reserveSpace=${false}></aster-progress-status></div>
    <dialog class="ac-focus-dialog" aria-labelledby=${this.#readerTitleId} @close=${() => void this.#readerClosed()} @keydown=${this.#focusKeys}><header class="ac-focus-toolbar"><div><p class="ac-kicker">${CONVERSATION_TEXT.text(this, composing ? "focusedReply" : "focusedReading")}</p><h2 id=${this.#readerTitleId}>${focused?.title ?? CONVERSATION_TEXT.text(this, "conversation")}</h2></div><div class="ac-focus-actions"><aster-command-bar .commands=${focused ? this.#readerActions.value?.(focused) ?? [] : []} .label=${CONVERSATION_TEXT.text(this, "readerActions")}></aster-command-bar><button type="button" class="ac-reader-close" aria-label=${CONVERSATION_TEXT.text(this, "closeReader")} title=${CONVERSATION_TEXT.text(this, "closeReaderEscape")} @click=${() => this.closeReader()}>×</button></div></header><div class="ac-focus-body">${focused ? html`<aster-conversation-pane class="ac-reader-pane" .session=${focused} .awaiting=${focused === session ? this.#awaiting.value : undefined} .toaster=${this.#toaster.value} .attachmentPreview=${this.#attachmentPreview.value} .entryRenderer=${this.#renderer.value} .autoLoadHistory=${this.#auto.value}
      .readingOnly=${!composing} .focusEnabled=${false} .composer=${this.composer} .chrome=${this.#chrome.value} .selfId=${this.#selfId.value} .draftMode=${this.#draftMode}></aster-conversation-pane>` : nothing}</div><footer class="ac-focus-footer">${CONVERSATION_TEXT.text(this, "escapeReturn")}</footer></dialog>`;
  }
  protected override updated(): void {
    if (this.#root !== this.#session.peek()) this.#root = this.#session.peek();
    for (const pane of this.querySelectorAll<ConversationPane>("aster-conversation-pane")) if (!pane.hidden) pane.restore();
  }
  #reset(): void {
    this.#readerOrigin = undefined; this.#focusGeneration++; this.closeReader(); this.#readerOpen.value = false; this.#focusedComposer.value = false; this.#readerSession.value = undefined; this.#readerLocations.clear();
    this.#generation++; this.#request?.abort(); this.#request = undefined; this.#busy.value = false;
    for (const context of this.#contexts.peek()) context.session.dispose();
    this.#contexts.value = []; this.#trail.value = []; this.#returnFocus = []; this.#error.value = undefined;
  }
  async #open(provider: (signal: AbortSignal) => ConversationSessionOptions<E> | undefined | Promise<ConversationSessionOptions<E> | undefined>, pane: ConversationPane<E>, entryId: string, creates = false): Promise<void> {
    this.#request?.abort();
    const request = new AbortController(), generation = ++this.#generation;
    this.#request = request; this.#busy.value = true; this.#error.value = undefined;
    try {
      if (creates && this.#contexts.peek().length >= 8) throw new Error(CONVERSATION_TEXT.text(this, "limitCreate"));
      const options = await provider(request.signal);
      if (!options || request.signal.aborted || generation !== this.#generation || !this.isConnected) return;
      if (options.scope === this.#session.peek()?.scope || this.#trail.peek().includes(options.scope)) throw new Error(CONVERSATION_TEXT.text(this, "alreadyOpen"));
      let context = this.#contexts.peek().find(item => item.key === options.scope);
      if (!context) {
        if (this.#contexts.peek().length >= 8) throw new Error(CONVERSATION_TEXT.text(this, "limitOpen"));
        context = { key: options.scope, session: new ConversationSession(options) };
        this.#contexts.value = [...this.#contexts.peek(), context];
      }
      this.#returnFocus.push({ pane, entryId }); this.#trail.value = [...this.#trail.peek(), context.key];
      if (!context.session.entries.peek().length) void context.session.open();
      requestAnimationFrame(() => { if (generation === this.#generation) this.#activePane()?.focusReading(); });
    } catch (error) {
      if (!request.signal.aborted && generation === this.#generation) this.#error.value = error instanceof Error ? error.message : CONVERSATION_TEXT.text(this, "openFailed");
    } finally { if (generation === this.#generation) { this.#busy.value = false; this.#request = undefined; } }
  }
  #activePane(): ConversationPane<E> | undefined { return [...this.querySelectorAll<ConversationPane<E>>("aster-conversation-pane")].find(pane => pane.session?.scope === this.#trail.peek().at(-1)); }
}
define("aster-conversation-reader", ConversationReader);

/** The author as read aloud: name, then their part in the conversation. */
/** The entry's side as the application gave it; anything else is neutral. */
function sideOf(entry: ConversationEntry): "own" | "other" | "neutral" {
  return entry.side === "own" || entry.side === "other" ? entry.side : "neutral";
}

function by(entry: ConversationEntry): string {
  const principal = entry.principal;
  return principal ? (principal.role ? `${principal.displayName} (${principal.role.label})` : principal.displayName) : entry.author;
}

/** Avatar, name and role label; the avatar is decorative beside the name. */
function author(entry: ConversationEntry): View {
  const principal = entry.principal;
  if (!principal) return html`<strong>${entry.author}</strong>`;
  const avatar = principal.avatar;
  return html`<span class="ac-author" data-principal=${principal.id}>${avatar
    ? "src" in avatar
      ? html`<img class="ac-avatar" src=${avatar.src} alt="" loading="lazy" decoding="async">`
      : html`<span class="ac-avatar" aria-hidden="true">${avatar.initials}</span>`
    : nothing}<strong>${principal.displayName}</strong>${principal.role
    ? html`<span class="ac-role" data-role=${principal.role.kind ?? nothing}>${principal.role.label}</span>`
    : nothing}</span>`;
}
