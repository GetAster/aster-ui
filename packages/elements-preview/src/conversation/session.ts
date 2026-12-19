import { ConversationDraftFiles, type ConversationAttachment, type ConversationFileOptions } from "./draft-files.ts";
export type { ConversationAttachment } from "./draft-files.ts";
import { Lifetime } from "@getaster/data";
import { batch, computed, signal } from "@preact/signals-core";

/**
 * Where an entry sorts. Numbers and bigints compare exactly with each other,
 * text by code unit; a tuple compares position by position. Keep each
 * position one kind across a conversation.
 */
export type ConversationOrderPart = string | number | bigint;
export type ConversationOrder = ConversationOrderPart | readonly ConversationOrderPart[];

const part = (value: unknown): value is ConversationOrderPart =>
  typeof value === "string" || typeof value === "bigint" || (typeof value === "number" && Number.isFinite(value));
function comparePart(a: ConversationOrderPart, b: ConversationOrderPart): number {
  // Numbers and bigints compare exactly across the two; text sorts after both.
  const text = (typeof a === "string" ? 1 : 0) - (typeof b === "string" ? 1 : 0);
  if (text) return text;
  if (typeof a === "string" && typeof b === "string") return compareCodePoints(a, b);
  return a < b ? -1 : a > b ? 1 : 0;
}
/** Text by Unicode code point, as the service orders it; `<` would compare UTF-16 units. */
function compareCodePoints(a: string, b: string): number {
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    const x = a.codePointAt(i)!, y = b.codePointAt(j)!;
    if (x !== y) return x < y ? -1 : 1;
    i += x > 0xffff ? 2 : 1;
    j += y > 0xffff ? 2 : 1;
  }
  return Math.sign(a.length - b.length);
}
/** Orders two entries' `order` values. */
export function compareOrder(a: ConversationOrder, b: ConversationOrder): number {
  const left = Array.isArray(a) ? a : [a as ConversationOrderPart], right = Array.isArray(b) ? b : [b as ConversationOrderPart];
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const c = comparePart(left[i]!, right[i]!);
    if (c) return c;
  }
  return left.length - right.length;
}
const validOrder = (order: unknown): boolean => Array.isArray(order) ? order.length > 0 && order.every(part) : part(order);


/**
 * Who an entry is from, as the application chooses to show them. This is
 * display identity only; what a reader may see is decided by the service's own
 * principal, never by this.
 */
export interface PrincipalRef {
  /** Stable across entries, so views can group or compare authors. */
  readonly id: string;
  readonly displayName: string;
  readonly avatar?: { readonly src: string } | { readonly initials: string };
  /**
   * Their part in this conversation, such as "Customer" or "Support". `kind`
   * is a stable token for styling; `label` is shown.
   */
  readonly role?: { readonly label: string; readonly kind?: string };
}

/**
 * Adapter-provided ordering and boundary cursors; display time is independent.
 * `D` types the application's `data`; `P` an application principal that
 * extends `PrincipalRef`.
 */
export interface ConversationEntry<D = unknown, P extends PrincipalRef = PrincipalRef> {
  readonly id: string;
  readonly order: ConversationOrder;
  readonly cursor: string;
  /** Shown when there is no `principal`. */
  readonly author: string;
  readonly principal?: P;
  readonly attachments?: readonly ConversationAttachment[];
  readonly time: string;
  readonly text: string;
  readonly format?: "markdown";
  readonly kind?: "message" | "note" | "event";
  readonly discussion?: string;
  readonly contexts?: readonly { readonly id: string; readonly label: string }[];
  readonly revision?: string;
  /** The entry this one answers, as the service shows it to this reader. */
  readonly replyTo?: ConversationReplyRef;
  /** Application fields the default view ignores and custom renderers read. */
  readonly data?: D;
}

/** On an entry: the entry it answers. The service decides what this reader may see of it. */
export interface ConversationReplyRef {
  readonly entryId: string;
  readonly author?: string;
  /** The start of the original's text. */
  readonly excerpt?: string;
  /** `false` when this reader can't see the original: it was deleted, or is outside what they may read. */
  readonly available?: boolean;
}

/** The entry the draft answers, as the composer shows it. */
export interface ConversationReplyTarget {
  readonly entryId: string;
  readonly author: string;
  /** The start of the entry's text, as plain text, or its file names when it has no text. */
  readonly excerpt: string;
  /** The entry is an internal note. */
  readonly note: boolean;
  /** The entry was deleted or removed from what this reader may see; nothing of it is kept. */
  readonly unavailable?: true;
}

/** Where a session opens: the newest entries, the oldest, or around one entry. */
export type ConversationTarget = "latest" | "earliest" | { readonly entryId: string };
export interface ConversationWindow<E extends ConversationEntry = ConversationEntry> {
  readonly entries: readonly E[];
  readonly hasOlder: boolean;
  readonly hasNewer: boolean;
}
/**
 * Confirmed changes inside the range the adapter is following, which is the
 * session's current window. They are contiguous with it, so new entries merge
 * anywhere in it.
 */
export interface ConversationChange<E extends ConversationEntry = ConversationEntry> {
  readonly upserted?: readonly E[];
  readonly removed?: readonly string[];
  /** Newer entries beyond a window that does not hold the newest. */
  readonly arrivals?: number;
}
export interface ConversationSink<E extends ConversationEntry = ConversationEntry> {
  apply(change: ConversationChange<E>): void;
  /** Access was refused: every entry goes, the draft stays. */
  withdraw(reason?: unknown): void;
  /**
   * Following stopped for another reason; entries stay and the adapter keeps
   * trying. `retry` tries again at once.
   */
  interrupt?(reason: unknown, retry: () => void): void;
  /** Following works again. */
  resume?(): void;
}
/** Why a session withdrew its entries: the sign-in ended, or the reader no longer has access. */
export type ConversationWithdrawal = "signed-out" | "no-access";
/**
 * Thrown by an adapter's `send` when the service stored the message but the
 * adapter can't make an entry of it. The session treats the send as done
 * and says the message was sent, so nobody sends it again.
 */
export class ConversationUnshownError extends Error {
  constructor(readonly reason: unknown) {
    super(reason instanceof Error ? reason.message : String(reason));
    this.name = "ConversationUnshownError";
  }
}

export interface ConversationAdapter<E extends ConversationEntry = ConversationEntry> {
  open(request: { scope: string; at: ConversationTarget; signal: AbortSignal }): Promise<ConversationWindow<E>>;
  older(request: { scope: string; before: string; signal: AbortSignal }): Promise<ConversationWindow<E>>;
  newer(request: { scope: string; after: string; signal: AbortSignal }): Promise<ConversationWindow<E>>;
  /**
   * Must return the confirmed server entry, or throw
   * {@link ConversationUnshownError} when the message was stored but can't
   * be shown. `key` is the same for every attempt to send one draft, so the
   * adapter can make the write idempotent.
   */
  send?(request: { scope: string; text: string; format?: "markdown"; key: string; signal: AbortSignal; attachments?: readonly ConversationAttachment[]; replyTo?: string }): Promise<E>;
  /**
   * `"entry"` when `send` takes `replyTo`, the id of the entry a reply answers;
   * otherwise replies go to the conversation as a whole. Default `"conversation"`.
   */
  readonly replies?: "entry" | "conversation";
  /**
   * Follows the window the session shows, from its first successful open
   * until `signal` aborts, reporting through `sink`. The adapter keeps
   * following as reads move the window.
   */
  follow?(request: { scope: string; signal: AbortSignal }, sink: ConversationSink<E>): void;
}
/** What a review decided about a draft. */
export type ConversationReviewOutcome =
  | { readonly action: "send" }
  /** Back to editing; `range` selects the part of the draft the message is about. */
  | { readonly action: "edit"; readonly message?: string; readonly range?: { readonly start: number; readonly end: number } }
  | { readonly action: "cancel"; readonly message?: string };
export interface ConversationReviewRequest {
  readonly scope: string;
  readonly text: string;
  /** The files the draft carries, when it carries any. */
  readonly attachments?: readonly ConversationAttachment[];
  /** The entry the draft answers, when it answers one. */
  readonly replyTo?: string;
  readonly format?: "markdown";
  readonly key: string;
  /** Aborts when the review is cancelled, the draft changes or the session closes. */
  readonly signal: AbortSignal;
}
export type ConversationSendState = "idle" | "reviewing" | "held" | "sending";

export interface ConversationSessionOptions<E extends ConversationEntry = ConversationEntry> {
  readonly scope: string;
  readonly title: string;
  readonly adapter: ConversationAdapter<E>;
  readonly maxEntries?: number;
  /** Use Markdown for outgoing drafts when the adapter can store and return their format. */
  readonly draftFormat?: "markdown";
  /** Reviews every draft before it is sent; only `send` lets it go, with exactly the text reviewed. */
  readonly review?: (request: ConversationReviewRequest) => Promise<ConversationReviewOutcome> | ConversationReviewOutcome;
  /** Lets drafts carry files, uploaded as they are added and sent as the entry's attachments. */
  readonly files?: ConversationFileOptions;
  /**
   * Holds each sent reply for a few seconds, with Undo, before the adapter
   * sends it. `true` holds for five seconds. Default: replies send at once.
   */
  readonly undoSend?: boolean | ConversationUndoSend;
  /**
   * Receives replies that were held or undone and won't be sent: access to the
   * conversation was withdrawn, or the session was closed. Nothing is sent on
   * the person's behalf.
   */
  readonly onUnsent?: (replies: readonly ConversationUnsentReply[], reason: "withdrawn" | "closed") => void;
}
export type ConversationOperation = "open" | "older" | "newer";

/** How long a sent reply waits, with Undo, before it goes to the adapter. */
export interface ConversationUndoSend {
  /** Milliseconds, from 2000 to 30000. Default 5000. */
  readonly delay?: number;
}

/** A reply taken out of the draft but not yet sent, or not sent at all. */
export interface ConversationUnsentReply {
  readonly id: string;
  readonly text: string;
  readonly format?: "markdown";
  readonly attachments: readonly ConversationAttachment[];
  readonly replyTo?: ConversationReplyTarget;
}

/** A reply waiting to be sent, with Undo. */
export interface ConversationHeldReply extends ConversationUnsentReply {
  /** When it sends, in milliseconds since the epoch; absent once stopped. */
  readonly sendsAt?: number;
  /** Why it won't send by itself: the entry it answers is no longer available. */
  readonly stopped?: "target-gone";
}

/** One bounded conversation window and draft. No DOM or implicit read receipts. */
export class ConversationSession<E extends ConversationEntry = ConversationEntry> {
  readonly lifetime = new Lifetime();
  readonly scope: string;
  readonly title: string;
  readonly adapter: ConversationAdapter<E>;
  readonly maxEntries: number;
  readonly draftFormat: "markdown" | undefined;
  readonly #entries = signal<readonly E[]>([]);
  readonly entries = this.#entries as import("@preact/signals-core").ReadonlySignal<readonly E[]>;
  readonly #busy = signal<ConversationOperation | undefined>(undefined);
  readonly busy = this.#busy as import("@preact/signals-core").ReadonlySignal<ConversationOperation | undefined>;
  readonly #error = signal<string | undefined>(undefined);
  readonly error = this.#error as import("@preact/signals-core").ReadonlySignal<string | undefined>;
  readonly #hasOlder = signal(false);
  readonly hasOlder = this.#hasOlder as import("@preact/signals-core").ReadonlySignal<boolean>;
  readonly #hasNewer = signal(false);
  readonly hasNewer = this.#hasNewer as import("@preact/signals-core").ReadonlySignal<boolean>;
  readonly #sending = signal(false);
  readonly sending = this.#sending as import("@preact/signals-core").ReadonlySignal<boolean>;
  readonly #sendError = signal<string | undefined>(undefined);
  readonly sendError = this.#sendError as import("@preact/signals-core").ReadonlySignal<string | undefined>;
  readonly #arrivals = signal(0);
  /** Newer entries beyond the window when it does not hold the newest, as the adapter reports them. */
  readonly arrivals = this.#arrivals as import("@preact/signals-core").ReadonlySignal<number>;
  readonly #withdrawn = signal(false);
  /** Access was refused while following; nothing from the conversation is held. */
  readonly withdrawn = this.#withdrawn as import("@preact/signals-core").ReadonlySignal<boolean>;
  readonly #withdrawal = signal<ConversationWithdrawal | undefined>(undefined);
  /** Why entries were withdrawn, while they are. */
  readonly withdrawal = this.#withdrawal as import("@preact/signals-core").ReadonlySignal<ConversationWithdrawal | undefined>;
  readonly #interrupted = signal(false);
  /** New entries and changes aren't arriving; the entries shown stay, and the adapter keeps trying. */
  readonly interrupted = this.#interrupted as import("@preact/signals-core").ReadonlySignal<boolean>;
  #resumeFollowing: (() => void) | undefined;
  readonly #sendState = signal<ConversationSendState>("idle");
  readonly sendState = this.#sendState as import("@preact/signals-core").ReadonlySignal<ConversationSendState>;
  readonly #review = signal<Exclude<ConversationReviewOutcome, { action: "send" }> | undefined>(undefined);
  /** The last review that sent the draft back to editing or cancelled the send, until the draft changes or is sent. */
  readonly review = this.#review as import("@preact/signals-core").ReadonlySignal<Exclude<ConversationReviewOutcome, { action: "send" }> | undefined>;
  readonly #reviewer: ConversationSessionOptions["review"];
  #reviewing: AbortController | undefined;
  #key: { text: string; files: string; target: string; key: string } | undefined;
  readonly #replyTarget = signal<ConversationReplyTarget | undefined>(undefined);
  /** The entry the draft answers, until it is sent, cleared or replaced. */
  readonly replyTarget = this.#replyTarget as import("@preact/signals-core").ReadonlySignal<ConversationReplyTarget | undefined>;
  readonly draft = signal("");
  /** The draft's files, when the session takes them. */
  readonly files: ConversationDraftFiles | undefined;
  #following = false;
  readonly #protectors = new Set<() => readonly string[]>();
  #request: AbortController | undefined;
  #generation = 0;
  #retry: { operation: ConversationOperation; at: ConversationTarget; protectedIds: readonly string[] } | undefined;
  #send: Promise<boolean> | undefined;
  #updateKind: "history" | "receive" = "history";
  get updateKind(): "history" | "receive" { return this.#updateKind; }

  readonly #undoDelay: number | undefined;
  readonly #onUnsent: ConversationSessionOptions<E>["onUnsent"];
  readonly #held = signal<readonly (ConversationHeldReply & { readonly key: string })[]>([]);
  /** Replies waiting to be sent, earliest first. Undo and Send now act on one by id. */
  readonly held = computed<readonly ConversationHeldReply[]>(() => this.#held.value.map(({ key: _key, ...reply }) => reply));
  readonly #unsent = signal<readonly ConversationUnsentReply[]>([]);
  /** Undone or failed replies that couldn't go back into a draft that already had something in it. */
  readonly unsent = this.#unsent as import("@preact/signals-core").ReadonlySignal<readonly ConversationUnsentReply[]>;
  readonly #timers = new Map<string, ReturnType<typeof setTimeout>>();
  readonly #lastSent = signal<string | undefined>(undefined);
  /** The id of the last entry a held reply became, so a view can treat it as the person's own reply rather than news. */
  readonly lastSent = this.#lastSent as import("@preact/signals-core").ReadonlySignal<string | undefined>;
  #deliveries: Promise<void> = Promise.resolve();

  constructor(options: ConversationSessionOptions<E>) {
    if (!options.scope.trim()) throw new Error("Conversation scope is required.");
    const maximum = options.maxEntries ?? 120;
    if (!Number.isInteger(maximum) || maximum < 10) throw new Error("maxEntries must be an integer of at least 10.");
    this.scope = options.scope; this.title = options.title; this.adapter = options.adapter; this.maxEntries = maximum;
    this.draftFormat = options.draftFormat;
    this.#reviewer = options.review;
    this.files = options.files ? new ConversationDraftFiles(options.files, options.scope, this.lifetime.signal) : undefined;
    // A review is about one text; editing the draft ends it and clears its message.
    const stop = this.draft.subscribe(text => {
      if (this.#reviewing && text !== this.#reviewText) this.#reviewing.abort();
      if (this.#review.peek() && text !== this.#reviewText) this.#review.value = undefined;
    });
    this.lifetime.defer(stop);
    // And the entry it answers.
    const stopTarget = this.#replyTarget.subscribe(target => {
      if (this.#reviewing && (target?.entryId ?? "") !== this.#reviewTarget) this.#reviewing.abort();
      if (this.#review.peek() && (target?.entryId ?? "") !== this.#reviewTarget) this.#review.value = undefined;
    });
    this.lifetime.defer(stopTarget);
    // So are the files it carries.
    if (this.files) {
      const files = this.files.attachments;
      const stopFiles = files.subscribe(() => {
        const now = fileKey(files.peek());
        if (this.#reviewing && now !== this.#reviewFiles) this.#reviewing.abort();
        if (this.#review.peek() && now !== this.#reviewFiles) this.#review.value = undefined;
      });
      this.lifetime.defer(stopFiles);
    }
    this.lifetime.defer(() => { this.#generation++; this.#request?.abort(); this.#busy.value = undefined; });
    this.#undoDelay = undoDelay(options.undoSend);
    this.#onUnsent = options.onUnsent;
    // Closing never sends a held reply: it goes to the host instead.
    this.lifetime.defer(() => this.#release("closed"));
  }

  open(at: ConversationTarget = "latest"): Promise<boolean> { return this.#load("open", at, []); }
  loadOlder(protectedIds: readonly string[] = []): Promise<boolean> {
    if (!this.#hasOlder.peek() || this.#busy.peek()) return Promise.resolve(false);
    return this.#load("older", "latest", protectedIds);
  }
  loadNewer(protectedIds: readonly string[] = []): Promise<boolean> {
    if (!this.#hasNewer.peek() || this.#busy.peek()) return Promise.resolve(false);
    return this.#load("newer", "latest", protectedIds);
  }
  /** Repeats the failed read, or, while following is interrupted, tries following again. */
  retry(protectedIds?: readonly string[]): Promise<boolean> {
    const attempt = this.#retry;
    if (attempt) return this.#load(attempt.operation, attempt.at, protectedIds ?? attempt.protectedIds);
    if (this.#interrupted.peek() && this.#resumeFollowing) { this.#resumeFollowing(); return Promise.resolve(true); }
    return Promise.resolve(false);
  }

  /** Confirmed updates merge by ID. Older revision conflicts must be resolved by the host. */
  receive(entry: E, protectedIds: readonly string[] = []): boolean {
    if (this.lifetime.disposed) return false;
    validateEntries([entry]);
    const previous = this.#entries.peek();
    const existing = previous.find(item => item.id === entry.id);
    // A notification is not proof that the unloaded gap before it is contiguous.
    if (!existing && this.#hasNewer.peek()) return false;
    const merged = mergeEntries(previous, [entry]);
    const retained = merged.slice(-this.maxEntries);
    if (protectedIds.some(id => merged.some(item => item.id === id) && !retained.some(item => item.id === id))) { this.#hasNewer.value = true; return false; }
    batch(() => {
      this.#updateKind = "receive";
      if (merged.length > retained.length) this.#hasOlder.value = true;
      this.#entries.value = retained;
    });
    return true;
  }

  /**
   * Adds entries a view must keep (the reading anchor, focus, a selection)
   * when followed changes would push entries out; returns a remover.
   */
  protect(provider: () => readonly string[]): () => void {
    this.#protectors.add(provider);
    return () => { this.#protectors.delete(provider); };
  }

  #apply(change: ConversationChange<E>): void {
    if (this.lifetime.disposed || this.#withdrawn.peek()) return;
    const upserted = change.upserted ?? [];
    validateEntries(upserted);
    const gone = new Set(change.removed ?? []);
    const previous = this.#entries.peek();
    const merged = mergeEntries(previous.filter(entry => !gone.has(entry.id)), upserted);
    // At the newest, arrivals push the oldest out; deeper, the reader's place holds and the newest go.
    // Either way, an end holding a protected entry stays and the other end gives way.
    let dropOldest = !this.#hasNewer.peek();
    let retained = merged;
    if (merged.length > this.maxEntries) {
      const kept = [...this.#protectors].flatMap(provider => provider());
      const keeps = (slice: readonly E[]) => kept.every(id => !merged.some(entry => entry.id === id) || slice.some(entry => entry.id === id));
      const slice = (oldest: boolean) => oldest ? merged.slice(-this.maxEntries) : merged.slice(0, this.maxEntries);
      if (!keeps(slice(dropOldest)) && keeps(slice(!dropOldest))) dropOldest = !dropOldest;
      retained = slice(dropOldest);
    }
    const atNewest = !this.#hasNewer.peek() && dropOldest;
    batch(() => {
      this.#updateKind = "receive";
      if (retained !== merged) (dropOldest ? this.#hasOlder : this.#hasNewer).value = true;
      if (upserted.length || gone.size) this.#entries.value = retained;
      this.#targetGone(gone);
      const target = this.#replyTarget.peek(), edited = target && !target.unavailable ? upserted.find(e => e.id === target.entryId) : undefined;
      if (edited) this.#replyTarget.value = targetOf(edited);
      if (upserted.length && this.#held.peek().some(r => r.replyTo && !r.replyTo.unavailable)) {
        this.#held.value = this.#held.peek().map(reply => {
          const entry = reply.replyTo && !reply.replyTo.unavailable ? upserted.find(e => e.id === reply.replyTo!.entryId) : undefined;
          return entry ? { ...reply, replyTo: targetOf(entry) } : reply;
        });
      }
      if (change.arrivals !== undefined) this.#arrivals.value = atNewest ? 0 : change.arrivals;
    });
  }

  #withdraw(reason?: unknown): void {
    if (this.lifetime.disposed) return;
    this.#generation++;
    this.#request?.abort();
    batch(() => {
      this.#entries.value = [];
      this.#hasOlder.value = this.#hasNewer.value = false;
      this.#arrivals.value = 0;
      this.#busy.value = undefined;
      this.#withdrawn.value = true;
      this.#interrupted.value = false;
      const signedOut = signedOutBy(reason);
      this.#withdrawal.value = signedOut ? "signed-out" : "no-access";
      // Nothing from the conversation is held, the entry a reply answers included.
      this.#replyTarget.value = undefined;
      this.#release("withdrawn");
      // The service's own wording may name what the reader can no longer see.
      this.#error.value = signedOut ? "Your sign-in has ended. Sign in again to see this conversation." : "You no longer have access to this conversation.";
    });
    // Retry looks again from the newest, in case access was restored.
    this.#retry = { operation: "open", at: "latest", protectedIds: [] };
  }

  /** Applies a confirmed deletion/access revocation without retaining a hidden copy. */
  remove(entryId: string): void {
    if (this.lifetime.disposed) return;
    const previous = this.#entries.peek();
    const retained = previous.filter(entry => entry.id !== entryId);
    batch(() => {
      if (retained.length !== previous.length) this.#entries.value = retained;
      this.#targetGone([entryId]);
    });
  }

  /**
   * Makes the draft answer an entry it holds; another target is replaced, and the
   * draft's text and files are kept. Only when the adapter takes entry replies.
   */
  replyTo(entryId: string): boolean {
    if (this.adapter.replies !== "entry" || this.lifetime.disposed) return false;
    const entry = this.#entries.peek().find(e => e.id === entryId);
    if (!entry || entry.kind === "event") return false;
    this.#replyTarget.value = targetOf(entry);
    return true;
  }

  /** Stops answering an entry; the draft's text and files are kept. */
  clearReply(): void { this.#replyTarget.value = undefined; }

  /** A deleted or withdrawn target keeps only its id, so nothing of it is retained. */
  #targetGone(ids: Iterable<string>): void {
    const gone = new Set(ids);
    // A held reply to an entry that went away stops: it is never sent without the entry it answers.
    if (this.#held.peek().some(r => r.replyTo && !r.stopped && gone.has(r.replyTo.entryId))) {
      this.#held.value = this.#held.peek().map(reply => {
        if (!reply.replyTo || reply.stopped || !gone.has(reply.replyTo.entryId)) return reply;
        clearTimeout(this.#timers.get(reply.id)); this.#timers.delete(reply.id);
        const { sendsAt: _sendsAt, ...rest } = reply;
        return { ...rest, stopped: "target-gone" as const, replyTo: unavailable(reply.replyTo) };
      });
    }
    const target = this.#replyTarget.peek();
    if (!target || target.unavailable) return;
    if (gone.has(target.entryId)) this.#replyTarget.value = unavailable(target);
  }

  /**
   * Takes a held reply back before it is sent: nothing reaches the adapter.
   * Its uploads aren't touched. It returns to an empty draft exactly, or waits
   * in `unsent` when the draft has something in it.
   */
  undoSend(id: string): boolean {
    const reply = this.#held.peek().find(r => r.id === id);
    if (!reply) return false;
    clearTimeout(this.#timers.get(id)); this.#timers.delete(id);
    batch(() => {
      this.#held.value = this.#held.peek().filter(r => r.id !== id);
      this.#putBack(reply);
      this.#settleState();
    });
    return true;
  }

  /** Sends the earliest held reply without waiting for the rest of its delay. Later ones keep their own timers. */
  sendNow(id: string): boolean {
    const earliest = this.#held.peek().find(r => !r.stopped);
    if (!earliest || earliest.id !== id) return false;
    clearTimeout(this.#timers.get(id)); this.#timers.delete(id);
    this.#dispatch(id);
    return true;
  }

  /** Puts an unsent reply back into the draft, when the draft is empty. */
  editUnsent(id: string): boolean {
    const reply = this.#unsent.peek().find(r => r.id === id);
    if (!reply || !this.#draftEmpty()) return false;
    batch(() => {
      this.#unsent.value = this.#unsent.peek().filter(r => r.id !== id);
      this.#restore(reply);
    });
    return true;
  }

  /** Drops an unsent reply and offers its uploads to the files' `discard`. */
  discardUnsent(id: string): boolean {
    const reply = this.#unsent.peek().find(r => r.id === id);
    if (!reply) return false;
    this.#unsent.value = this.#unsent.peek().filter(r => r.id !== id);
    this.files?.discard(reply.attachments);
    return true;
  }

  #hold(reply: ConversationUnsentReply & { readonly key: string }, files: string): void {
    const delay = this.#undoDelay!;
    batch(() => {
      this.#held.value = [...this.#held.peek(), { ...reply, sendsAt: Date.now() + delay }];
      // The reply has left the draft; its key goes with it.
      this.#key = undefined;
      if (this.draft.peek() === reply.text) this.draft.value = "";
      if (this.files && fileKey(this.files.attachments.peek()) === files) this.files.clear();
      if (reply.replyTo && this.#replyTarget.peek()?.entryId === reply.replyTo.entryId) this.#replyTarget.value = undefined;
    });
    this.#timers.set(reply.id, setTimeout(() => { this.#timers.delete(reply.id); this.#dispatch(reply.id); }, delay));
  }

  /** Held replies go to the adapter one at a time, in the order they were sent. */
  #dispatch(id: string): void {
    const reply = this.#held.peek().find(r => r.id === id);
    if (!reply || reply.stopped) return;
    this.#held.value = this.#held.peek().filter(r => r.id !== id);
    this.#deliveries = this.#deliveries.then(() => this.#deliver(reply));
  }

  async #deliver(reply: ConversationUnsentReply & { readonly key: string }): Promise<void> {
    const send = this.adapter.send;
    if (!send || this.lifetime.disposed) return;
    batch(() => { this.#sending.value = true; this.#sendState.value = "sending"; this.#sendError.value = undefined; });
    try {
      const entry = await Promise.resolve().then(() => send.call(this.adapter, {
        scope: this.scope, text: reply.text, ...(reply.format ? { format: reply.format } : {}), key: reply.key, signal: this.lifetime.signal,
        ...(reply.attachments.length ? { attachments: reply.attachments } : {}), ...(reply.replyTo ? { replyTo: reply.replyTo.entryId } : {}),
      })).catch((error: unknown) => { if (error instanceof ConversationUnshownError) return error; throw error; });
      if (this.lifetime.disposed) return;
      try {
        if (entry instanceof ConversationUnshownError) throw entry.reason;
        batch(() => { this.receive(entry, []); this.#lastSent.value = entry.id; });
      } catch (error) {
        this.#sendError.value = `Your message was sent, but it can't be shown here: ${errorText(error)}`;
      }
    } catch (error) {
      if (this.lifetime.disposed) return;
      batch(() => { this.#sendError.value = errorText(error); this.#putBack(reply); });
    } finally {
      this.#sending.value = false;
      this.#settleState();
    }
  }

  #draftEmpty(): boolean {
    return !this.draft.peek().trim() && !(this.files?.files.peek().length) && !this.#replyTarget.peek();
  }

  /** An unsent reply goes back only into an empty draft; otherwise it waits on its own, never merged. */
  #putBack(reply: ConversationUnsentReply): void {
    const { key: _key, sendsAt: _sendsAt, stopped: _stopped, ...plain } = reply as ConversationHeldReply & { key?: string };
    if (this.#draftEmpty()) this.#restore(plain);
    else this.#unsent.value = [...this.#unsent.peek(), plain];
  }

  #restore(reply: ConversationUnsentReply): void {
    this.draft.value = reply.text;
    if (reply.attachments.length) this.files?.restore(reply.attachments);
    this.#replyTarget.value = reply.replyTo;
  }

  /** Stops every held reply and hands held and unsent replies to the host; nothing is sent or kept. */
  #release(reason: "withdrawn" | "closed"): void {
    for (const timer of this.#timers.values()) clearTimeout(timer);
    this.#timers.clear();
    const replies = [...this.#held.peek().map(({ key: _key, sendsAt: _sendsAt, stopped: _stopped, ...plain }) => plain), ...this.#unsent.peek()];
    if (!replies.length) return;
    batch(() => { this.#held.value = []; this.#unsent.value = []; if (!this.lifetime.disposed) this.#settleState(); });
    try { this.#onUnsent?.(replies, reason); } catch (error) { queueMicrotask(() => { throw error; }); }
  }

  #settleState(): void {
    if (this.#sending.peek() || this.#sendState.peek() === "reviewing") return;
    this.#sendState.value = this.#held.peek().length ? "held" : "idle";
  }

  /** Stops a review in progress; nothing is sent and the draft stays. */
  cancelReview(): void { this.#reviewing?.abort(); }

  /**
   * Reviews the draft, if the session has a reviewer, then sends exactly that
   * text. Concurrent calls share one attempt. The draft stays unless the send
   * is confirmed and the draft is unchanged.
   */
  send(protectedIds: () => readonly string[] = () => []): Promise<boolean> {
    if (this.#send) return this.#send;
    const send = this.adapter.send, text = this.draft.peek();
    const attachments = this.files?.attachments.peek() ?? [];
    if (!send || (!text.trim() && !attachments.length) || this.lifetime.disposed) return Promise.resolve(false);
    // A file still uploading, or one that failed or was refused, would be left out without a word.
    if (this.files && !this.files.settled.peek()) {
      this.#sendError.value = this.files.uploading.peek() ? FILES_UPLOADING : FILES_UNSETTLED;
      return Promise.resolve(false);
    }
    const target = this.#replyTarget.peek();
    if (target?.unavailable) {
      this.#sendError.value = TARGET_GONE;
      return Promise.resolve(false);
    }
    const files = fileKey(attachments), targetId = target?.entryId ?? "";
    if (this.#key?.text !== text || this.#key.files !== files || this.#key.target !== targetId) this.#key = { text, files, target: targetId, key: crypto.randomUUID() };
    const key = this.#key.key;
    const carried = { ...(attachments.length ? { attachments } : {}), ...(target ? { replyTo: target.entryId } : {}) };
    this.#sendError.value = undefined;
    // A held reply settles without awaiting, before `pending` exists; only an unsettled attempt is shared.
    let settled = false;
    const pending = (async () => {
      try {
        if (this.#reviewer && !await this.#reviewed(text, key, carried)) return false;
        if (this.#undoDelay !== undefined) {
          if (this.lifetime.disposed) return false;
          this.#hold({ id: `held:${key}`, key, text, ...(this.draftFormat ? { format: this.draftFormat } : {}), attachments, ...(target ? { replyTo: target } : {}) }, files);
          return true;
        }
        this.#sending.value = true; this.#sendState.value = "sending";
        const entry = await Promise.resolve().then(() => send.call(this.adapter, {
          scope: this.scope, text, ...(this.draftFormat ? { format: this.draftFormat } : {}), key, signal: this.lifetime.signal, ...carried,
        })).catch((error: unknown) => { if (error instanceof ConversationUnshownError) return error; throw error; });
        if (this.lifetime.disposed) return false;
        // The service confirmed the write: the key and the draft are spent, whatever happens to showing it.
        this.#key = undefined;
        if (this.draft.peek() === text) this.draft.value = "";
        if (this.files && fileKey(this.files.attachments.peek()) === files) this.files.clear();
        if (target && this.#replyTarget.peek()?.entryId === target.entryId) this.#replyTarget.value = undefined;
        try {
          if (entry instanceof ConversationUnshownError) throw entry.reason;
          this.receive(entry, protectedIds());
        } catch (error) {
          this.#sendError.value = `Your message was sent, but it can't be shown here: ${errorText(error)}`;
        }
        return true;
      } catch (error) {
        if (!this.lifetime.disposed) this.#sendError.value = errorText(error);
        return false;
      } finally { this.#sending.value = false; this.#settleState(); this.#send = undefined; settled = true; }
    })();
    if (!settled) this.#send = pending;
    return pending;
  }

  #reviewText: string | undefined;
  #reviewFiles: string | undefined;
  #reviewTarget: string | undefined;
  /** True when the review says send and the draft is still the text and files it saw. */
  async #reviewed(text: string, key: string, carried: { attachments?: readonly ConversationAttachment[]; replyTo?: string }): Promise<boolean> {
    const review = new AbortController();
    const close = () => review.abort();
    this.lifetime.signal.addEventListener("abort", close, { once: true });
    this.#reviewing = review; this.#reviewText = text; this.#reviewFiles = fileKey(carried.attachments ?? []); this.#reviewTarget = carried.replyTo ?? "";
    batch(() => { this.#review.value = undefined; this.#sendState.value = "reviewing"; });
    try {
      const outcome = await Promise.race([
        Promise.resolve().then(() => this.#reviewer!({ scope: this.scope, text, ...carried, ...(this.draftFormat ? { format: this.draftFormat } : {}), key, signal: review.signal })),
        new Promise<never>((_, reject) => review.signal.addEventListener("abort", () => reject(review.signal.reason), { once: true })),
      ]);
      if (review.signal.aborted || this.draft.peek() !== text || fileKey(this.files?.attachments.peek() ?? []) !== this.#reviewFiles
        || (this.#replyTarget.peek()?.entryId ?? "") !== this.#reviewTarget) return false;
      if (outcome.action === "send") return true;
      this.#review.value = outcome;
      return false;
    } catch (error) {
      if (!review.signal.aborted && !this.lifetime.disposed) this.#sendError.value = errorText(error);
      return false;
    } finally {
      this.lifetime.signal.removeEventListener("abort", close);
      this.#reviewing = undefined;
      if (this.#sendState.peek() === "reviewing") this.#sendState.value = "idle";
    }
  }

  dispose(): void { this.lifetime.dispose(); }

  async #load(operation: ConversationOperation, at: ConversationTarget, protectedIds: readonly string[]): Promise<boolean> {
    if (this.lifetime.disposed) return false;
    this.#request?.abort();
    const request = new AbortController(), generation = ++this.#generation;
    this.#request = request; this.#busy.value = operation; this.#error.value = undefined;
    const abort = () => request.abort();
    this.lifetime.signal.addEventListener("abort", abort, { once: true });
    try {
      const current = this.#entries.peek();
      let page: ConversationWindow<E>;
      switch (operation) {
        case "open": page = await this.adapter.open({ scope: this.scope, at, signal: request.signal }); break;
        case "older": page = await this.adapter.older({ scope: this.scope, before: current[0]!.cursor, signal: request.signal }); break;
        case "newer": page = await this.adapter.newer({ scope: this.scope, after: current.at(-1)!.cursor, signal: request.signal }); break;
      }
      if (request.signal.aborted || generation !== this.#generation) return false;
      validateEntries(page.entries);
      if (operation === "open" && typeof at === "object" && !page.entries.some(entry => entry.id === at.entryId)) throw new Error("That message is no longer available. Return or open the latest messages.");
      const merged = operation === "open" ? mergeEntries([], page.entries) : mergeEntries(this.#entries.peek(), page.entries);
      let start = operation === "older" || at === "earliest" ? 0 : Math.max(0, merged.length - this.maxEntries);
      if (operation === "open" && typeof at === "object") start = Math.max(0, Math.min(merged.findIndex(entry => entry.id === at.entryId) - Math.floor(this.maxEntries / 2), merged.length - this.maxEntries));
      const retained = merged.slice(start, start + this.maxEntries);
      const trimmedOlder = start > 0, trimmedNewer = start + retained.length < merged.length;
      if (operation !== "open" && page.entries.every(entry => this.#entries.peek().some(existing => existing.id === entry.id)) && (operation === "older" ? page.hasOlder : page.hasNewer)) throw new Error("The history adapter did not advance. Retry after checking its boundary cursor.");
      if (operation !== "open" && protectedIds.some(id => merged.some(entry => entry.id === id) && !retained.some(entry => entry.id === id))) throw new Error("Finish reading or editing this message before loading another window.");
      batch(() => {
        this.#updateKind = "history";
        this.#withdrawn.value = false;
        this.#withdrawal.value = undefined;
        if (operation === "open") this.#arrivals.value = 0;
        this.#entries.value = retained;
        this.#hasOlder.value = operation === "newer" ? this.#hasOlder.peek() || trimmedOlder : page.hasOlder || trimmedOlder;
        this.#hasNewer.value = operation === "older" ? this.#hasNewer.peek() || trimmedNewer : page.hasNewer || trimmedNewer;
      });
      this.#retry = undefined;
      if (!this.#following && this.adapter.follow) {
        this.#following = true;
        this.adapter.follow({ scope: this.scope, signal: this.lifetime.signal }, {
          apply: change => this.#apply(change),
          withdraw: reason => this.#withdraw(reason),
          interrupt: (_reason, retry) => {
            if (this.lifetime.disposed || this.#withdrawn.peek()) return;
            this.#resumeFollowing = retry;
            this.#interrupted.value = true;
          },
          resume: () => { this.#interrupted.value = false; },
        });
      }
      return true;
    } catch (error) {
      if (!request.signal.aborted && generation === this.#generation) {
        this.#error.value = errorText(error); this.#retry = { operation, at, protectedIds };
      }
      return false;
    } finally {
      this.lifetime.signal.removeEventListener("abort", abort);
      if (generation === this.#generation) { this.#busy.value = undefined; this.#request = undefined; }
    }
  }
}

function validateEntries(entries: readonly ConversationEntry[]): void {
  const ids = new Set<string>();
  for (const entry of entries) {
    if (!entry.id || !entry.cursor || !validOrder(entry.order) || typeof entry.text !== "string" || ids.has(entry.id)) throw new Error("Conversation entries require unique IDs, an order of text, finite numbers or bigints, boundary cursors and text.");
    ids.add(entry.id);
  }
}
function mergeEntries<E extends ConversationEntry>(previous: readonly E[], incoming: readonly E[]): readonly E[] {
  const entries = new Map(previous.map(entry => [entry.id, entry]));
  for (const entry of incoming) entries.set(entry.id, entry);
  return [...entries.values()].sort((a, b) => compareOrder(a.order, b.order) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
/** A 401, or an authentication recovery that failed: the reader must sign in again. */
function signedOutBy(reason: unknown): boolean {
  const r = reason as { status?: unknown; name?: unknown } | undefined;
  return r?.status === 401 || r?.name === "AuthenticationError";
}
/** A target that went away keeps only its id, so nothing of it is retained. */
function unavailable(target: ConversationReplyTarget): ConversationReplyTarget {
  return { entryId: target.entryId, author: "", excerpt: "", note: target.note, unavailable: true };
}

function undoDelay(option: boolean | ConversationUndoSend | undefined): number | undefined {
  if (option === undefined || option === false) return undefined;
  if (option === true) return 5000;
  const delay = option.delay ?? 5000;
  if (typeof delay !== "number" || !Number.isFinite(delay) || delay < 2000 || delay > 30000) throw new RangeError("undoSend.delay must be from 2000 to 30000 milliseconds");
  return delay;
}

const TARGET_GONE = "The message you're replying to is no longer available. Remove it from the reply or choose another message.";
const EXCERPT = 140;
/**
 * What the composer shows of the entry a reply answers: its author and the
 * start of its text, without Markdown marks, or its file names when it has no text.
 */
function targetOf(entry: ConversationEntry): ConversationReplyTarget {
  const text = (entry.format === "markdown" ? entry.text.replace(/!?\[([^\]]*)\]\([^)]*\)/gu, "$1").replace(/[*_`#>~|]/gu, "") : entry.text).replace(/\s+/gu, " ").trim();
  const plain = text || (entry.attachments ?? []).map(file => file.name).join(", ");
  const excerpt = plain.length > EXCERPT ? `${plain.slice(0, EXCERPT - 1).trimEnd()}…` : plain;
  return { entryId: entry.id, author: entry.principal?.displayName ?? entry.author, excerpt, note: entry.kind === "note" };
}
const FILES_UPLOADING = "Wait for the files to finish uploading before sending.";
const FILES_UNSETTLED = "Remove or retry the files that couldn't be added before sending.";
/** One draft's files, by what they refer to; a change gives the send a new key. */
const fileKey = (files: readonly ConversationAttachment[]): string => files.map(f => f.reference).join("\n");

function errorText(error: unknown): string { return error instanceof Error ? error.message : "The conversation could not be updated."; }
