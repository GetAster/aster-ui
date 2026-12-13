import { AsterElement, Menu, compositeTypes as t, define, each, preferencesOf, uid, type View } from "@getaster/elements";
import { Preferences, type Command } from "@getaster/data";
import { effect, untracked, type Signal } from "@preact/signals-core";
import { html, svg, nothing } from "lit-html";
import { keyed } from "lit-html/directives/keyed.js";
import { ConversationSession, type ConversationEntry, type ConversationSessionOptions } from "./session.ts";
import { CONVERSATION_TEXT, composerOptions, expandComposerIcon, readDraftMode, rememberDraftMode, type ConversationComposerOptions, type DraftMode } from "./composer.ts";

export interface ConversationPassage {
  readonly scope: string;
  readonly entry: ConversationEntry;
  readonly exact: string;
  readonly start: number;
  readonly end: number;
}
export type ConversationEntryRenderer = (entry: ConversationEntry) => View;
export type ConversationContextProvider = (entry: ConversationEntry, scope: string, signal: AbortSignal) => ConversationSessionOptions | undefined | Promise<ConversationSessionOptions | undefined>;
export type ConversationPassageProvider = (passage: ConversationPassage, signal: AbortSignal) => ConversationSessionOptions | undefined | Promise<ConversationSessionOptions | undefined>;
export type ConversationReaderActions = (session: ConversationSession) => readonly Command[];
export interface ConversationReadingLocation { readonly entryId?: string; readonly offset: number; readonly following: boolean }
const messageIcons = {
  copy: svg`<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1"/><path d="M10.5 5.5v-3h-8v8h3"/></svg>`,
  reply: svg`<svg viewBox="0 0 16 16" aria-hidden="true" data-mirror><path d="m6.5 3-4 4 4 4M3 7h5a5 5 0 0 1 5 5v1"/></svg>`,
};
interface Anchor { id: string; offset: number; index: number }

/** The independently retained reading region used by ConversationReader. */
export class ConversationPane extends AsterElement {
  readonly #session = this.prop<ConversationSession | undefined>(undefined);
  readonly #renderer = this.prop<ConversationEntryRenderer | undefined>(undefined);
  readonly #context = this.prop(false);
  readonly #passages = this.prop(false);
  readonly #following = this.prop(true);
  readonly #arrivals = this.prop(0);
  readonly #status = this.prop("");
  readonly #selection = this.prop<ConversationPassage | undefined>(undefined);
  readonly #auto = this.prop(true);
  readonly #focusEnabled = this.prop(false);
  readonly #readingOnly = this.prop(false);
  readonly #composer = this.prop<false | ConversationComposerOptions | undefined>(undefined);
  readonly #draftMode = this.prop<Signal<DraftMode> | undefined>(undefined);
  #restoreGeneration = 0;
  #selectionRange: Range | undefined;
  #anchor: Anchor | undefined;
  #ids: readonly string[] = [];
  #programmatic: number | undefined;
  #scrollTop = 0;
  #resize: ResizeObserver | undefined;
  #selectedTarget: string | undefined;
  #scroller: HTMLElement | undefined;
  #previous: readonly ConversationEntry[] = [];
  #current: ConversationSession | undefined;
  #focusedId: string | undefined;
  get session(): ConversationSession | undefined { return this.#session.value; }
  set session(value: ConversationSession | undefined) { this.#session.value = value; }
  get entryRenderer(): ConversationEntryRenderer | undefined { return this.#renderer.value; }
  set entryRenderer(value: ConversationEntryRenderer | undefined) { this.#renderer.value = value; }
  get contextEnabled(): boolean { return this.#context.value; }
  set contextEnabled(value: boolean) { this.#context.value = value; }
  get passagesEnabled(): boolean { return this.#passages.value; }
  set passagesEnabled(value: boolean) { this.#passages.value = value; if (!value) this.#selection.value = undefined; }
  get autoLoadHistory(): boolean { return this.#auto.value; }
  set autoLoadHistory(value: boolean) { this.#auto.value = value; }
  get focusEnabled(): boolean { return this.#focusEnabled.value; }
  set focusEnabled(value: boolean) { this.#focusEnabled.value = value; }
  get readingOnly(): boolean { return this.#readingOnly.value; }
  set readingOnly(value: boolean) { this.#readingOnly.value = value; }
  get composer() { return this.#composer.value; }
  set composer(value: false | ConversationComposerOptions | undefined) { this.#composer.value = value; }
  get draftMode() { return this.#draftMode.value; }
  set draftMode(value: Signal<DraftMode> | undefined) { this.#draftMode.value = value; }

  override connectedCallback(): void {
    super.connectedCallback();
    this.#resize = new ResizeObserver(() => this.#restore());
    const content = this.querySelector(".ac-entries");
    if (content) this.#resize.observe(content);
    if (this.#scroller) this.#resize.observe(this.#scroller);
    this.onDisconnect(() => this.#resize?.disconnect());
    this.listen(document, "selectionchange" as keyof WindowEventMap, () => this.#readSelection());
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
    this.restore();
  }
  focusSource(entryId: string): void {
    const article = this.#article(entryId);
    (article?.querySelector<HTMLElement>(".ac-entry-actions button") ?? article ?? this.#scroller)?.focus({ preventScroll: true });
    this.restore();
  }
  receive(entry: ConversationEntry): boolean {
    const accepted = this.#session.peek()?.receive(entry, this.#protectedIds()) ?? false;
    if (!accepted) { this.#arrivals.value++; this.#status.value = CONVERSATION_TEXT.text(this, "arrivalCatchUp"); }
    return accepted;
  }
  reveal(entryId: string): void {
    const article = this.#article(entryId);
    if (!article) return;
    this.#following.value = false;
    this.#anchor = { id: entryId, offset: 12, index: this.#ids.indexOf(entryId) };
    this.#restore(); article.focus({ preventScroll: true });
  }

  protected render(): View {
    const session = this.#session.value;
    if (!session) return html`<p class="ac-empty">${CONVERSATION_TEXT.text(this, "choose")}</p>`;
    const entries = session.entries.value, busy = session.busy.value;
    const renderer = this.#renderer.value;
    return html`<header class="ac-pane-header"><div><p class="ac-kicker">${CONVERSATION_TEXT.text(this, "conversation")}</p><h2>${session.title}</h2></div>${this.#focusEnabled.value ? html`<button class="ac-focus-launch" type="button" aria-haspopup="dialog" aria-label=${CONVERSATION_TEXT.text(this, "readFocused", { title: session.title })} title=${CONVERSATION_TEXT.text(this, "openFocused")} @click=${(event: MouseEvent) => { this.#capture(); this.emit("conversation-focus", { pane: this, opener: event.currentTarget as HTMLElement }); }}>↗</button>` : nothing}</header>
      <div class="ac-tools"><span>${CONVERSATION_TEXT.text(this, this.#following.value ? "following" : "reading")}</span><div><button type="button" @click=${() => this.#step(-1)} aria-label=${CONVERSATION_TEXT.text(this, "previous")}>↑</button><button type="button" @click=${() => this.#step(1)} aria-label=${CONVERSATION_TEXT.text(this, "next")}>↓</button><button type="button" @click=${() => this.#latest()}>${CONVERSATION_TEXT.text(this, "latest")}</button></div></div>
      <div class="ac-scroll" tabindex="0" role="region" aria-label=${CONVERSATION_TEXT.text(this, "history", { title: session.title })} aria-busy=${busy !== undefined} @scroll=${() => this.#scroll()} @keydown=${(event: KeyboardEvent) => this.#keys(event)}>
        <div class="ac-edge"><button type="button" ?disabled=${!!busy || !session.hasOlder.value} @click=${() => this.#older()}>${CONVERSATION_TEXT.text(this, session.hasOlder.value ? "loadEarlier" : entries.length ? "beginning" : "noneLoaded")}</button></div>
        <ol class="ac-entries">${each(entries, entry => entry.id, entry => html`<li><article class="ac-entry" data-entry=${entry.id} data-kind=${entry.kind ?? "message"} tabindex="-1" aria-label=${`${entry.author}, ${entry.time}`}><header><strong>${entry.author}</strong><time>${entry.time}</time>${entry.kind === "note" ? html`<span class="ac-badge">${CONVERSATION_TEXT.text(this, "internalNote")}</span>` : nothing}</header>
          <div class="ac-message-controls" role="group" aria-label=${CONVERSATION_TEXT.text(this, "entryActions", { author: entry.author })}>
            <button type="button" aria-label=${CONVERSATION_TEXT.text(this, "copyMessage")} title=${CONVERSATION_TEXT.text(this, "copyMessage")} @click=${() => void this.#copyText(entry.text, CONVERSATION_TEXT.text(this, "messageCopied"))}>${messageIcons.copy}</button>
            ${!this.#readingOnly.value && this.composer !== false && session.adapter.send && entry.kind !== "event" ? html`<button type="button" aria-label=${CONVERSATION_TEXT.text(this, "replyToConversation")} title=${CONVERSATION_TEXT.text(this, "replyToConversation")} @click=${() => this.focusComposer()}>${messageIcons.reply}</button>` : nothing}
          </div>
          ${renderer ? renderer(entry) : entry.format === "markdown"
            ? html`<aster-conversation-markdown .text=${entry.text} .attachments=${this.composer ? this.composer.attachments : undefined}></aster-conversation-markdown>`
            : html`<div class="ac-body" data-passage-body>${entry.text}</div>`}
          <div class="ac-entry-actions">${this.#context.value && entry.discussion ? html`<button type="button" @click=${() => this.#requestContext(entry)}>${CONVERSATION_TEXT.text(this, "readDiscussion")}</button>` : nothing}${this.#context.value ? (entry.contexts ?? []).map(link => html`<button type="button" @click=${() => this.#requestContext({ ...entry, discussion: link.id })}>${link.label} →</button>`) : nothing}</div>
        </article></li>`)}</ol>
        ${!entries.length && !busy && !session.error.value ? html`<p class="ac-empty">${CONVERSATION_TEXT.text(this, "empty")}</p>` : nothing}
        ${session.hasNewer.value ? html`<div class="ac-edge"><button type="button" ?disabled=${!!busy} @click=${() => this.#newer()}>${CONVERSATION_TEXT.text(this, "loadNewer")}</button></div>` : nothing}
      </div>
      <div class="ac-feedback"><aster-progress-status .busy=${!!busy} .error=${session.error.value} .pendingText=${CONVERSATION_TEXT.text(this, busy === "older" ? "loadingEarlier" : "loadingConversation")} .completeText=${CONVERSATION_TEXT.text(this, "historyUpdated")} .reserveSpace=${true}></aster-progress-status>${session.error.value ? html`<button type="button" @click=${() => session.retry(this.#protectedIds())}>${CONVERSATION_TEXT.text(this, "retryHistory")}</button>` : nothing}${this.#arrivals.value ? html`<button type="button" @click=${() => this.#latest()}>${CONVERSATION_TEXT.text(this, this.#arrivals.value === 1 ? "newOne" : "newMany", { count: this.#arrivals.value })}</button>` : nothing}${this.#selection.value && this.#passages.value ? html`<div class="ac-selection"><span>${CONVERSATION_TEXT.text(this, "textSelected")}</span><button type="button" aria-haspopup="menu" @click=${(event: MouseEvent) => this.#showSelectionMenu(event.currentTarget as HTMLElement)}>${CONVERSATION_TEXT.text(this, "selectionActions")}</button><button type="button" aria-label=${CONVERSATION_TEXT.text(this, "dismissPassage")} @click=${() => { this.#selection.value = undefined; }}>×</button></div>` : nothing}</div>
      ${this.#readingOnly.value || this.composer === false ? nothing : this.#compose(session, this.composer)}
      <span class="ac-sr" role="status" aria-live="polite">${this.#status.value}</span><aster-menu class="ac-selection-menu"></aster-menu>`;
  }

  #compose(session: ConversationSession, options: ConversationComposerOptions | undefined): View {
    const expanded = !!options?.focus && this.#focusEnabled.value && !!session.adapter.send;
    const markdown = session.draftFormat === "markdown";
    const secondary = options?.secondaryAction;
    const actionError = secondary?.error.value;
    const label = options?.draftLabel ?? CONVERSATION_TEXT.text(this, "replyTo", { title: session.title });
    const shortcuts = {
      capture: true,
      handleEvent: (event: KeyboardEvent) => {
        if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.isComposing || event.keyCode === 229) return;
        if (!(event.target as Element).closest("textarea,[contenteditable]")) return;
        event.preventDefault();
        event.stopPropagation();
        if (session.adapter.send && !session.sending.peek()) void this.#send();
      },
    };
    const actions = html`
      ${expanded ? html`<aster-button class="ac-compose-expand" .size=${"sm"} .labelled=${false}
        .label=${CONVERSATION_TEXT.text(this, "openComposer")} .popup=${"dialog"} .icon=${expandComposerIcon}
        @click=${(event: MouseEvent) => this.emit("conversation-focus", {
          pane: this, opener: event.currentTarget as HTMLElement, composing: true,
        })}></aster-button>` : nothing}
      ${secondary ? html`<aster-button .size=${"sm"} .label=${secondary.label} .busy=${secondary.busy}
        .reason=${secondary.reason.value} .disabled=${session.sending.value}
        @click=${() => void secondary.execute().catch(() => {})}></aster-button>` : nothing}
      <aster-button .type=${"submit"} .tone=${"primary"} .size=${"sm"}
        .label=${session.sending.value ? CONVERSATION_TEXT.text(this, "sending") : options?.sendLabel ?? CONVERSATION_TEXT.text(this, "send")}
        .disabled=${!session.adapter.send || session.sending.value || !session.draft.value.trim()}></aster-button>`;
    return html`<form class="ac-composer" data-tone=${options?.tone ?? nothing} @submit=${(event: Event) => { event.preventDefault(); void this.#send(); }}
      @keydown=${options || markdown ? shortcuts : nothing}>
      ${markdown ? html`<aster-markdown-composer .session=${session} .options=${options} .mode=${this.draftMode} .actions=${actions}></aster-markdown-composer>`
        : html`${keyed(session, keyed(label, html`<label><span class="ac-compose-label">${label}</span><span class="ac-compose-editor"><textarea aria-label=${label} rows="2"
          .value=${session.draft.value} @input=${(event: Event) => { session.draft.value = (event.target as HTMLTextAreaElement).value; }}></textarea></span></label>`))}
          <footer><div class="ac-compose-actions">${actions}</div></footer>`}
      ${actionError !== undefined ? html`<p role="alert" class="ac-error">${actionError instanceof Error ? actionError.message : CONVERSATION_TEXT.text(this, "actionFailed")}</p>` : nothing}
      ${session.sendError.value ? html`<p role="alert" class="ac-error">${CONVERSATION_TEXT.text(this, "draftRetained", { error: session.sendError.value })}</p>` : nothing}
    </form>`;
  }

  protected override updated(): void {
    this.#scroller = this.querySelector<HTMLElement>(".ac-scroll") ?? undefined;
    const session = this.#session.peek();
    if (!session) return;
    if (session !== this.#current) {
      this.#current = session; this.#previous = []; this.#anchor = undefined; this.#following.value = true; this.#arrivals.value = 0;
    }
    const entries = session.entries.peek();
    if (entries !== this.#previous) {
      const previousIds = new Set(this.#previous.map(entry => entry.id));
      const lastOrder = this.#previous.at(-1)?.order;
      const arrivals = lastOrder === undefined ? 0 : entries.filter(entry => !previousIds.has(entry.id) && entry.order > lastOrder).length;
      if (arrivals && !this.#following.peek() && session.updateKind === "receive") {
        this.#arrivals.value += arrivals; this.#status.value = CONVERSATION_TEXT.text(this, "arrivalKept");
      }
      this.#previous = entries;
    }
    this.#ids = entries.map(entry => entry.id);
    this.#restore();
  }

  #article(id: string): HTMLElement | undefined { return [...this.querySelectorAll<HTMLElement>("article[data-entry]")].find(article => article.dataset["entry"] === id); }
  #capture(): void {
    const scroller = this.#scroller;
    if (!scroller || !scroller.clientHeight) return;
    const top = scroller.getBoundingClientRect().top;
    const article = [...this.querySelectorAll<HTMLElement>("article[data-entry]")].find(item => item.getBoundingClientRect().bottom > top + 2);
    if (article) this.#anchor = { id: article.dataset["entry"]!, offset: article.getBoundingClientRect().top - top, index: this.#ids.indexOf(article.dataset["entry"]!) };
  }
  #restore(): void {
    const scroller = this.#scroller;
    if (!scroller?.clientHeight) return;
    if (this.#following.peek()) this.#setScroll(scroller.scrollHeight);
    else if (this.#anchor) {
      let article = this.#article(this.#anchor.id);
      if (!article) {
        const lostFocus = this.#focusedId === this.#anchor.id;
        article = this.#article(this.#ids[Math.min(this.#anchor.index, this.#ids.length - 1)] ?? "");
        if (article) { this.#anchor = { ...this.#anchor, id: article.dataset["entry"]! }; this.#status.value = CONVERSATION_TEXT.text(this, "previousGone"); if (lostFocus) article.focus({ preventScroll: true }); }
      }
      if (article) this.#setScroll(scroller.scrollTop + article.getBoundingClientRect().top - scroller.getBoundingClientRect().top - this.#anchor.offset);
    }
    this.#capture();
  }
  #setScroll(top: number): void {
    if (!this.#scroller) return;
    this.#scroller.scrollTop = top; this.#programmatic = this.#scrollTop = this.#scroller.scrollTop;
  }
  #scroll(): void {
    const scroller = this.#scroller;
    if (!scroller) return;
    if (this.#programmatic !== undefined && Math.abs(scroller.scrollTop - this.#programmatic) < 1) { this.#programmatic = undefined; return; }
    this.#programmatic = undefined;
    const direction = Math.sign(scroller.scrollTop - this.#scrollTop);
    this.#scrollTop = scroller.scrollTop;
    this.#following.value = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < 24 && !this.#session.peek()?.hasNewer.peek();
    if (this.#following.peek()) this.#arrivals.value = 0;
    this.#capture();
    if (this.#auto.peek() && !this.#session.peek()?.error.peek()) {
      if (direction < 0 && scroller.scrollTop < 240) void this.#older();
      else if (direction > 0 && scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < 240) void this.#newer();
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
  async #latest(): Promise<void> {
    const session = this.#session.peek();
    if (!session) return;
    const ok = await session.open();
    if (ok && this.isConnected) { this.#following.value = true; this.#arrivals.value = 0; this.#restore(); }
  }
  async #send(): Promise<void> {
    const session = this.#session.peek();
    if (session && await session.send(() => this.#protectedIds())) { this.#status.value = CONVERSATION_TEXT.text(this, "replySent"); if (session.hasNewer.peek()) this.#arrivals.value++; }
  }
  #step(direction: number): void {
    const active = document.activeElement?.closest<HTMLElement>("article[data-entry]")?.dataset["entry"] ?? this.#selectedTarget ?? this.#anchor?.id;
    const index = active ? this.#ids.indexOf(active) : -1;
    const id = this.#ids[Math.max(0, Math.min(this.#ids.length - 1, index + direction))];
    if (id) { this.#selectedTarget = id; this.reveal(id); }
  }
  #keys(event: KeyboardEvent): void {
    if ((event.target as Element).closest("textarea,input,select,[contenteditable]")) return;
    if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) { event.preventDefault(); this.#step(event.key === "ArrowUp" ? -1 : 1); }
    if ((event.shiftKey && event.key === "F10") || event.key === "ContextMenu") {
      this.#readSelection();
      const body = getSelection()?.anchorNode?.parentElement?.closest<HTMLElement>("[data-passage-body]");
      if (this.#selection.peek() && body) { event.preventDefault(); this.#showSelectionMenu(body); }
    }
    if (event.key === "Escape") this.#selection.value = undefined;
  }
  #requestContext(entry: ConversationEntry): void { this.#capture(); this.emit("conversation-context", { entry, scope: this.#session.peek()!.scope, pane: this }); }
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

interface Context { key: string; session: ConversationSession }
/** Root session is borrowed. Context sessions created through providers are owned. */
export class ConversationReader extends AsterElement {
  static readonly tag = "aster-conversation-reader";
  static readonly contract = Object.freeze({
    session: t.optional(t.instance(ConversationSession)),
    contextProvider: t.optional(t.custom("conversation context provider", (value): value is ConversationContextProvider => typeof value === "function", { asterType: "function" })),
    passageProvider: t.optional(t.custom("passage discussion provider", (value): value is ConversationPassageProvider => typeof value === "function", { asterType: "function" })),
    entryRenderer: t.optional(t.custom("conversation entry renderer", (value): value is ConversationEntryRenderer => typeof value === "function", { asterType: "function" })),
    autoLoadHistory: t.optional(t.boolean),
    focusModeEnabled: t.optional(t.boolean),
    composer: composerOptions,
    preferences: t.optional(t.instance(Preferences)),
    readerActions: t.optional(t.custom("focused reader command provider", (value): value is ConversationReaderActions => typeof value === "function", { asterType: "function" })),
  });
  readonly #session = this.prop<ConversationSession | undefined>(undefined);
  readonly #context = this.prop<ConversationContextProvider | undefined>(undefined);
  readonly #passage = this.prop<ConversationPassageProvider | undefined>(undefined);
  readonly #renderer = this.prop<ConversationEntryRenderer | undefined>(undefined);
  readonly #auto = this.prop(true);
  readonly #contexts = this.prop<readonly Context[]>([]);
  readonly #trail = this.prop<readonly string[]>([]);
  readonly #busy = this.prop(false);
  readonly #error = this.prop<string | undefined>(undefined);
  readonly #focusEnabled = this.prop(true);
  readonly #composer = this.prop<false | ConversationComposerOptions | undefined>(undefined);
  readonly #draftMode = this.prop<DraftMode>("rich");
  readonly #preferences = this.prop<Preferences | undefined>(undefined);
  readonly #focusedComposer = this.prop(false);
  readonly #readerActions = this.prop<ConversationReaderActions | undefined>(undefined);
  readonly #readerSession = this.prop<ConversationSession | undefined>(undefined);
  readonly #readerOpen = this.prop(false);
  readonly #readerTitleId = uid("ac-reader");
  readonly #readerLocations = new Map<string, ConversationReadingLocation>();
  #readerOrigin: { pane: ConversationPane; location: ConversationReadingLocation; opener: HTMLElement | null; composing: boolean } | undefined;
  #focusGeneration = 0;
  #request: AbortController | undefined;
  #generation = 0;
  #root: ConversationSession | undefined;
  #returnFocus: { pane: ConversationPane; entryId: string }[] = [];
  get session(): ConversationSession | undefined { return this.#session.value; }
  set session(value: ConversationSession | undefined) { if (this.#session.peek() !== value) this.#reset(); this.#session.value = value; }
  get contextProvider(): ConversationContextProvider | undefined { return this.#context.value; }
  set contextProvider(value: ConversationContextProvider | undefined) { this.#context.value = value; }
  get passageProvider(): ConversationPassageProvider | undefined { return this.#passage.value; }
  set passageProvider(value: ConversationPassageProvider | undefined) { this.#passage.value = value; }
  get entryRenderer(): ConversationEntryRenderer | undefined { return this.#renderer.value; }
  set entryRenderer(value: ConversationEntryRenderer | undefined) { this.#renderer.value = value; }
  get autoLoadHistory(): boolean { return this.#auto.value; }
  set autoLoadHistory(value: boolean) { this.#auto.value = value; }
  get focusModeEnabled(): boolean { return this.#focusEnabled.value; }
  set focusModeEnabled(value: boolean) { this.#focusEnabled.value = value; if (!value) this.closeReader(); }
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
  get readerActions(): ConversationReaderActions | undefined { return this.#readerActions.value; }
  set readerActions(value: ConversationReaderActions | undefined) { this.#readerActions.value = value; }
  get contextCount(): number { return this.#contexts.peek().length; }
  /** Routes confirmed notifications through the viewport's focus/selection protection. */
  receive(scope: string, entry: ConversationEntry): boolean {
    const panes = [...this.querySelectorAll<ConversationPane>("aster-conversation-pane")];
    const pane = (this.#readerOpen.peek() ? panes.find(item => item.classList.contains("ac-reader-pane") && item.session?.scope === scope) : undefined) ?? panes.find(item => item.session?.scope === scope);
    return pane?.receive(entry) ?? false;
  }

  override connectedCallback(): void {
    this.#draftMode.value = readDraftMode(this.preferences);
    super.connectedCallback();
    this.onDisconnect(effect(() => rememberDraftMode(untracked(() => this.preferences), this.#draftMode.value)));
    const context = (event: Event) => {
      const { entry, scope, pane } = (event as CustomEvent<{ entry: ConversationEntry; scope: string; pane: ConversationPane }>).detail;
      const provider = this.#context.peek(); if (provider) void this.#open(signal => provider(entry, scope, signal), pane, entry.id);
    };
    const passage = (event: Event) => {
      const { passage, pane } = (event as CustomEvent<{ passage: ConversationPassage; pane: ConversationPane }>).detail;
      const provider = this.#passage.peek(); if (provider) void this.#open(signal => provider(passage, signal), pane, passage.entry.id, true);
    };
    this.addEventListener("conversation-context", context); this.addEventListener("conversation-passage", passage);
    const focus = (event: Event) => {
      const { pane, opener, composing } = (event as CustomEvent<{ pane: ConversationPane; opener: HTMLElement; composing?: boolean }>).detail;
      this.showReader(pane.session?.scope, opener, composing);
    };
    this.addEventListener("conversation-focus", focus);
    this.onDisconnect(() => { this.removeEventListener("conversation-context", context); this.removeEventListener("conversation-passage", passage); this.removeEventListener("conversation-focus", focus); this.#reset(); });
  }

  /** Opens the focused view of the active or retained discussion. */
  showReader(scope = this.#trail.peek().at(-1) ?? this.#session.peek()?.scope, opener: HTMLElement | null = document.activeElement as HTMLElement | null, compose = false): void {
    if (!this.#focusEnabled.peek() || !scope || this.#readerOpen.peek()) return;
    const pane = [...this.querySelectorAll<ConversationPane>("aster-conversation-pane:not(.ac-reader-pane)")].find(item => item.session?.scope === scope);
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
    const pane = (value: ConversationSession, root: boolean) => html`<aster-conversation-pane class=${root ? "ac-main" : "ac-context-pane"} ?hidden=${!root && active !== value.scope} .session=${value} .entryRenderer=${this.#renderer.value} .autoLoadHistory=${this.#auto.value} .contextEnabled=${!!this.#context.value} .passagesEnabled=${!!this.#passage.value} .focusEnabled=${this.#focusEnabled.value}
      .readingOnly=${composing && focused === value} .composer=${this.composer} .draftMode=${this.#draftMode}></aster-conversation-pane>`;
    return html`<div class="ac-reader" ?data-context=${!!active}>
      ${session ? pane(session, true) : nothing}
      <section class="ac-context" ?hidden=${!active} aria-label=${CONVERSATION_TEXT.text(this, "focusedDiscussion")}><div class="ac-return"><button type="button" @click=${() => this.returnToSource()}>← ${CONVERSATION_TEXT.text(this, trail.length > 1 ? "returnSource" : "returnReading")}</button><button type="button" aria-label=${CONVERSATION_TEXT.text(this, "returnFromDiscussion")} @click=${() => this.returnToSource()}>×</button></div>${each(this.#contexts.value, item => item.key, item => pane(item.session, false))}</section>
    </div><div class="ac-reader-feedback"><aster-progress-status .busy=${this.#busy.value} .error=${this.#error.value} .pendingText=${CONVERSATION_TEXT.text(this, "opening")} .completeText=${CONVERSATION_TEXT.text(this, "opened")} .reserveSpace=${false}></aster-progress-status></div>
    <dialog class="ac-focus-dialog" aria-labelledby=${this.#readerTitleId} @close=${() => void this.#readerClosed()} @keydown=${this.#focusKeys}><header class="ac-focus-toolbar"><div><p class="ac-kicker">${CONVERSATION_TEXT.text(this, composing ? "focusedReply" : "focusedReading")}</p><h2 id=${this.#readerTitleId}>${focused?.title ?? CONVERSATION_TEXT.text(this, "conversation")}</h2></div><div class="ac-focus-actions"><aster-command-bar .commands=${focused ? this.#readerActions.value?.(focused) ?? [] : []} .label=${CONVERSATION_TEXT.text(this, "readerActions")}></aster-command-bar><button type="button" class="ac-reader-close" aria-label=${CONVERSATION_TEXT.text(this, "closeReader")} title=${CONVERSATION_TEXT.text(this, "closeReaderEscape")} @click=${() => this.closeReader()}>×</button></div></header><div class="ac-focus-body">${focused ? html`<aster-conversation-pane class="ac-reader-pane" .session=${focused} .entryRenderer=${this.#renderer.value} .autoLoadHistory=${this.#auto.value}
      .readingOnly=${!composing} .focusEnabled=${false} .composer=${this.composer} .draftMode=${this.#draftMode}></aster-conversation-pane>` : nothing}</div><footer class="ac-focus-footer">${CONVERSATION_TEXT.text(this, "escapeReturn")}</footer></dialog>`;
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
  async #open(provider: (signal: AbortSignal) => ConversationSessionOptions | undefined | Promise<ConversationSessionOptions | undefined>, pane: ConversationPane, entryId: string, creates = false): Promise<void> {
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
  #activePane(): ConversationPane | undefined { return [...this.querySelectorAll<ConversationPane>("aster-conversation-pane")].find(pane => pane.session?.scope === this.#trail.peek().at(-1)); }
}
define("aster-conversation-reader", ConversationReader);
