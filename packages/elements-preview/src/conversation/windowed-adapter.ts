// A conversation read from one ordered entity set through a bounded window:
// keyset pages for history, tracked key ranges for what is on screen and for
// counting newer arrivals.
import { effect } from "@preact/signals-core";
import type { Criteria, DataContext, Entity } from "@getaster/data";
import { ConversationUnshownError, type ConversationAdapter, type ConversationEntry, type ConversationOrderPart, type ConversationSink, type ConversationWindow } from "./session.ts";
import { WindowedCollection, type ChangeHints } from "./windowed-collection.ts";

export type { ChangeHints, ChangeWatch } from "./windowed-collection.ts";

/** A `checkSend` answer that found the row of a partly applied send and says the host has reconciled it. */
export interface WindowedReconciledRow {
  readonly row: Entity;
  readonly reconciled: true;
}

export interface WindowedConversationOptions<E extends ConversationEntry = ConversationEntry> {
  /** The entity set holding the entries; scope it with the context's criteria. */
  readonly set: string;
  /**
   * Immutable ordering fields, oldest first; the last is unique (`["seq", "id"]`).
   * Declare them required in the model so the service can use its index.
   * Each is text, a date, an integer, a floating-point number or a Decimal
   * with a fixed scale; other types are refused when the adapter is created.
   */
  readonly order: readonly [string, ...string[]];
  readonly filter?: Criteria;
  readonly select?: readonly string[];
  /**
   * An entity as an entry. Its `id` must be the entity key and `order` must
   * sort as the order fields do: pass `order`, the row's order fields as
   * exactly comparable values (`Edm.Int64` and fixed-scale `Edm.Decimal` as
   * bigints). The adapter sets `cursor` itself.
   */
  readonly entry: (row: Entity, order: readonly ConversationOrderPart[]) => E;
  /**
   * Writes a message and returns the row the service stored. The adapter maps
   * it with `entry`, so a sent message has the same `order` and cursor as one
   * read from the set. `key` is the same for every attempt to send one draft.
   * The request is the session's, without `scope`: with files on the session it
   * carries `attachments` (store their references with the message), and with
   * replies to entries it carries `replyTo`.
   */
  readonly send?: (request: Omit<Parameters<NonNullable<ConversationAdapter["send"]>>[0], "scope">) => Promise<Entity>;
  /**
   * `"entry"` when `send` stores `replyTo`, the id of the entry a reply answers;
   * otherwise replies go to the conversation as a whole. Default `"conversation"`.
   */
  readonly replies?: ConversationAdapter["replies"];
  /**
   * Reads whether the send made with `key` took effect, without changing
   * anything. Resolve to the row it stored, `"not-sent"` only when the service
   * confirms nothing was applied, or `undefined` when it can't tell. For a
   * partly applied send, `{ row, reconciled: true }` also says the host has
   * reconciled it. The adapter maps the row with `entry`; one it can't map
   * leaves the send unresolved.
   */
  readonly checkSend?: (request: { readonly key: string; readonly signal: AbortSignal }) => Promise<Entity | WindowedReconciledRow | "not-sent" | undefined>;
  /** Entries per history read; 40 by default. */
  readonly pageSize?: number;
  /** Entries held at once; match the session's `maxEntries`. 120 by default. */
  readonly maxEntries?: number;
  /** Quiet time after reading before the tracked range moves to the new window; 250 ms by default. */
  readonly settleMs?: number;
  /** Wakes a tracked range when it may have changed, such as `webDataChangeHints`. */
  readonly hints?: ChangeHints;
  /**
   * Pulls every tracked range on this interval, so a lost hint or a missing
   * hint source still converges. 20 s by default with hints, 5 s without;
   * 0 turns it off.
   */
  readonly pollMs?: number;
}

/** A conversation adapter for one session over a bounded, live window of an ordered set. */
export function windowedConversation<E extends ConversationEntry = ConversationEntry>(ctx: DataContext, options: WindowedConversationOptions<E>): ConversationAdapter<E> {
  let following = false;
  let report: ConversationSink<E> | undefined;
  const window = new WindowedCollection(ctx, {
    set: options.set,
    order: options.order,
    pageSize: options.pageSize ?? 40,
    maxEntries: options.maxEntries ?? 120,
    settleMs: options.settleMs ?? 250,
    ...(options.filter ? { filter: options.filter } : {}),
    ...(options.select ? { select: options.select } : {}),
    ...(options.hints ? { watch: options.hints } : {}),
    onChange: ({ upserted, removed }) => report?.apply({ upserted: upserted.map(entry), removed: removed.map(String) }),
    onWithdraw: (error) => report?.withdraw(error),
    onInterrupt: (error) => report?.interrupt?.(error, () => window.resume()),
    onResume: () => report?.resume?.(),
  });
  const unique = options.order.at(-1)!;
  const cursor = (row: Entity) => String(row[unique]);
  const type = ctx.source.schema.set(options.set).type;
  const parts = options.order.map((name) => orderPart(options.set, name, type.field(name)));
  const orderOf = (row: Entity): ConversationOrderPart[] => parts.map((part, i) => part(row[options.order[i]!]));
  const entry = (row: Entity): E => ({ ...options.entry(row, orderOf(row)), cursor: cursor(row) });
  const page = (rows: readonly Entity[], hasOlder: boolean, hasNewer: boolean): ConversationWindow<E> =>
    ({ entries: rows.map(entry), hasOlder, hasNewer });
  const index = (at: string) => window.rows.peek().findIndex((row) => cursor(row) === at);
  /**
   * Rows past the session's boundary. The window may already hold them, as
   * when the session kept a protected entry and gave up the other end; then
   * nothing is read.
   */
  const beyond = async (at: string, side: "before" | "after", signal: AbortSignal): Promise<ConversationWindow<E>> => {
    let rows = window.rows.peek(), i = index(at);
    const held = i < 0 ? 0 : side === "before" ? i : rows.length - i - 1;
    if (held === 0) {
      await (side === "before" ? window.older(signal) : window.newer(signal));
      rows = window.rows.peek(); i = index(at);
    }
    const added = i < 0 ? [] : side === "before" ? rows.slice(0, i) : rows.slice(i + 1);
    return page(added,
      side === "before" ? window.hasOlder.peek() : i > 0 || window.hasOlder.peek(),
      side === "after" ? window.hasNewer.peek() : i < rows.length - 1 || window.hasNewer.peek());
  };
  const { send, checkSend, replies } = options;
  return {
    ...(replies ? { replies } : {}),
    ...(checkSend ? { async checkSend({ key, signal }: Parameters<NonNullable<ConversationAdapter["checkSend"]>>[0]) {
      const found = await checkSend({ key, signal });
      if (!found || found === "not-sent") return found;
      return isReconciled(found) ? { entry: entry(found.row), reconciled: true as const } : entry(found);
    } } : {}),
    ...(send ? { async send({ scope: _scope, ...request }: Parameters<NonNullable<ConversationAdapter["send"]>>[0]) {
      const row = await send(request);
      try { return entry(row); } catch (error) { throw new ConversationUnshownError(error); }
    } } : {}),
    async open({ at, signal }) {
      await (at === "latest" ? window.latest(signal) : at === "earliest" ? window.earliest(signal) : window.around(at.entryId, signal));
      return page(window.rows.peek(), window.hasOlder.peek(), window.hasNewer.peek());
    },
    older: ({ before, signal }) => beyond(before, "before", signal),
    newer: ({ after, signal }) => beyond(after, "after", signal),
    follow({ signal }, sink) {
      if (following) throw new Error("A windowed conversation adapter serves one session.");
      following = true;
      report = sink;
      const stopArrivals = effect(() => sink.apply({ arrivals: window.arrivals.value }));
      const pollMs = options.pollMs ?? (options.hints ? 20_000 : 5_000);
      const poll = pollMs > 0 ? setInterval(() => { if (!window.busy.peek()) void window.refresh().catch(() => {}); }, pollMs) : undefined;
      signal.addEventListener("abort", () => {
        report = undefined;
        stopArrivals();
        clearInterval(poll);
        window.dispose();
      }, { once: true });
    },
  };
}

const isReconciled = (found: Entity | WindowedReconciledRow): found is WindowedReconciledRow =>
  found.reconciled === true && typeof found.row === "object" && found.row !== null;

/**
 * How one order field becomes an exactly comparable part, matching the
 * service's own ordering. Int64 arrives as exact decimal text and becomes a
 * bigint; a Decimal with a declared scale becomes the bigint count of its
 * smallest unit. Types whose text does not sort like their values, and a
 * Decimal without a fixed scale, are refused when the adapter is created.
 * A value that cannot be represented exactly becomes NaN, which the session
 * refuses with its order message.
 */
function orderPart(set: string, name: string, field: { readonly type: string; readonly scale?: number } | undefined): (value: unknown) => ConversationOrderPart {
  const refuse = (why: string) => new Error(`windowedConversation: ${set}.${name} can't order a conversation: ${why}`);
  if (!field) throw refuse("it is not a property of the set");
  switch (field.type) {
    case "Edm.String":
    case "Edm.Date":
      return (value) => (typeof value === "string" ? value : Number.NaN);
    case "Edm.Byte":
    case "Edm.SByte":
    case "Edm.Int16":
    case "Edm.Int32":
    case "Edm.Single":
    case "Edm.Double":
      return (value) => (typeof value === "number" ? value : Number.NaN);
    case "Edm.Int64":
      return (value) => (typeof value === "string" && /^-?\d+$/.test(value)) || (typeof value === "number" && Number.isSafeInteger(value)) ? BigInt(value) : Number.NaN;
    case "Edm.Decimal": {
      const scale = field.scale;
      if (scale === undefined) throw refuse("a Decimal needs a fixed Scale to compare exactly");
      return (value) => scaled(value, scale);
    }
    default:
      throw refuse(`${field.type} values don't compare exactly as text or numbers; order by a sequence or a fixed-scale number`);
  }
}

/** `value` as a bigint count of 10^-scale, or NaN when it has more digits than the scale or is not exact decimal text. */
function scaled(value: unknown, scale: number): ConversationOrderPart {
  const text = typeof value === "number" && Number.isSafeInteger(value) ? String(value) : value;
  const match = typeof text === "string" ? /^(-?)(\d+)(?:\.(\d+))?$/.exec(text) : null;
  if (!match) return Number.NaN;
  const fraction = match[3] ?? "";
  if (fraction.replace(/0+$/, "").length > scale) return Number.NaN;
  const units = BigInt(match[2]! + fraction.padEnd(scale, "0").slice(0, scale));
  return match[1] ? -units : units;
}
