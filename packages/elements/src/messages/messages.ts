import { effect, signal, type ReadonlySignal } from "@preact/signals-core";
import { CRITERIA_MESSAGES, fillMessage, messageText, type MessageParams, type Messages } from "@getaster/data";
import { scopeOf } from "../base/scope.ts";

/** Plural forms of one message, chosen by its `count` with the language's plural rules. */
export interface PluralMessage {
  readonly zero?: string;
  readonly one?: string;
  readonly two?: string;
  readonly few?: string;
  readonly many?: string;
  readonly other: string;
}

/** One language's text, by key: a string with `{name}` placeholders, or plural forms. */
export type MessageCatalog = Readonly<Record<string, string | PluralMessage>>;

export interface MessageOptions {
  /** The message language to show, as a BCP 47 tag. A change loads that language. */
  readonly language: ReadonlySignal<string>;
  /** The app's fallback language, whose catalog fills keys the chosen language lacks. */
  readonly defaultLanguage: string;
  /**
   * The catalog for one language tag, such as `"de-AT"` or `"de"`, or
   * `undefined` when the app has none. May be asynchronous; `signal` aborts
   * when the language changes before it finishes.
   */
  load(language: string, signal: AbortSignal): MessageCatalog | undefined | Promise<MessageCatalog | undefined>;
  /**
   * Called once per key for a key the chosen language's catalogs lack, with
   * the most specific of them that loaded, or the chosen language when none did.
   */
  onMissing?(key: string, language: string): void;
}

/** The reactive text `createMessages` returns. */
export interface MessageSettings {
  /** The current text. Provide it as `PageScope.messages`. */
  readonly messages: ReadonlySignal<Messages>;
  /** Whether a language is still loading; the previous text stays until it is ready. */
  readonly loading: ReadonlySignal<boolean>;
  /** The last load's failure, until a load succeeds. The previous text stays. */
  readonly error: ReadonlySignal<Error | undefined>;
  /** Stops following `language`. */
  dispose(): void;
}

function isPlural(entry: unknown): entry is PluralMessage {
  return !!entry && typeof entry === "object" && typeof (entry as PluralMessage).other === "string";
}

function primary(tag: string): string {
  return tag.split("-")[0]!;
}

/** A loaded catalog with the tag that supplied it, whose plural rules its entries use. */
interface Source {
  readonly catalog: MessageCatalog;
  readonly rules: Intl.PluralRules;
}

function catalogMessages(language: string, requested: string, chain: readonly Source[], own: number, onMissing: MessageOptions["onMissing"]): Messages {
  const reported = new Set<string>();
  const report = (key: string) => {
    if (onMissing && !reported.has(key)) { reported.add(key); onMissing(key, requested); }
  };
  return Object.freeze({
    language,
    lookup(key: string, params?: MessageParams, plural?: number): string | undefined {
      for (let i = 0; i < chain.length; i++) {
        const { catalog, rules } = chain[i]!;
        const entry = catalog[key];
        if (entry === undefined) continue;
        if (i >= own) report(key);
        if (typeof entry === "string") return fillMessage(entry, params);
        if (!isPlural(entry)) continue;
        const count = plural ?? (typeof params?.count === "number" ? params.count : Number(params?.count));
        const form = Number.isFinite(count) ? entry[rules.select(count) as keyof PluralMessage] ?? entry.other : entry.other;
        return fillMessage(form, params);
      }
      report(key);
      return undefined;
    },
  });
}

/**
 * Message catalogs for a page scope. For the chosen language it loads the
 * exact tag, its primary language and the app's default language, and looks
 * a key up in that order; a key none of them has keeps the element's
 * built-in text.
 *
 * Invariants: the text changes only when every catalog of a language has
 * loaded, so a page never shows half a language; a load for a language
 * that has since been replaced, or that finishes after `dispose`, is
 * discarded; a failed load keeps the current text and reports `error`.
 * Each catalog's plurals use the rules of the tag that supplied it.
 */
export function createMessages(options: MessageOptions): MessageSettings {
  const fallback = Intl.getCanonicalLocales(options.defaultLanguage)[0]!;
  const empty = catalogMessages(fallback, fallback, [], 0, undefined);
  const messages = signal<Messages>(empty);
  const loading = signal(false);
  const error = signal<Error | undefined>(undefined);
  // Bumped by each language change and by dispose; a completion from an older generation is dropped.
  let generation = 0;
  let abort: AbortController | undefined;
  const stop = effect(() => {
    const requested = options.language.value;
    const mine = ++generation;
    abort?.abort();
    const controller = abort = new AbortController();
    let language: string;
    try { language = Intl.getCanonicalLocales(requested)[0]!; } catch {
      loading.value = false;
      error.value = new RangeError(`${JSON.stringify(requested)} is not a language tag`);
      return;
    }
    const tags = [...new Set([language, primary(language), fallback, primary(fallback)])];
    const results = tags.map(tag => {
      try { return options.load(tag, controller.signal); } catch (cause) { return Promise.reject(cause); }
    });
    // The chosen language's own catalogs come first; keys found only after them are missing.
    const own = (tag: string) => tag === language || tag === primary(language);
    const apply = (catalogs: ReadonlyArray<MessageCatalog | undefined>) => {
      if (mine !== generation) return;
      const chain: Source[] = [];
      let ownLength = 0;
      tags.forEach((tag, i) => {
        const catalog = catalogs[i];
        if (!catalog) return;
        chain.push({ catalog, rules: new Intl.PluralRules(tag) });
        if (own(tag)) ownLength = chain.length;
      });
      const found = tags.find((tag, i) => own(tag) && catalogs[i]);
      // Missing keys belong to the catalog a translator would add to: the one found, else the requested language.
      messages.value = catalogMessages(found ?? fallback, found ?? language, chain, ownLength, options.onMissing);
      loading.value = false;
      error.value = undefined;
    };
    if (results.every(r => !(r instanceof Promise))) { apply(results as Array<MessageCatalog | undefined>); return; }
    loading.value = true;
    void Promise.all(results).then(apply, (cause: unknown) => {
      if (mine !== generation) return;
      loading.value = false;
      error.value = cause instanceof Error ? cause : new Error(String(cause));
    });
  });
  return {
    messages,
    loading,
    error,
    dispose() {
      stop();
      generation++;
      abort?.abort();
      loading.value = false;
    },
  };
}

const REGISTRY = new Map<string, string>();

/** Every built-in message Aster registers, by key: the English source catalog for translators. */
export function asterMessages(): MessageCatalog {
  return Object.freeze(Object.fromEntries([...REGISTRY].sort(([a], [b]) => a.localeCompare(b))));
}

/** A component's built-in text, looked up in the page's messages by `prefix.key`. */
export interface MessageTable<K extends string> {
  /**
   * The text for `key` in `el`'s page scope, read so a language change
   * re-renders. `plural` chooses the plural form when `params` hold a
   * formatted count.
   */
  text(el: Element, key: K, params?: MessageParams, plural?: number): string;
  /** The text for `key` from `messages`, for code outside an element. */
  in(messages: Messages | undefined, key: K, params?: MessageParams, plural?: number): string;
  readonly defaults: Readonly<Record<K, string>>;
}

/** Registers a component's English text under `prefix` and returns its lookup. */
export function defineMessages<K extends string>(prefix: string, defaults: Readonly<Record<K, string>>): MessageTable<K> {
  for (const [key, text] of Object.entries(defaults)) REGISTRY.set(`${prefix}.${key}`, text as string);
  const frozen = Object.freeze({ ...defaults });
  return {
    defaults: frozen,
    in: (messages, key, params, plural) => messageText(messages, `${prefix}.${key}`, frozen[key], params, plural),
    text: (el, key, params, plural) => messageText(messagesOf(el), `${prefix}.${key}`, frozen[key], params, plural),
  };
}

/** The messages for `el`'s page scope, if any; reading it follows a language change. */
export function messagesOf(el: Element): Messages | undefined {
  return scopeOf(el)?.messages?.value;
}

// The data layer's filter descriptions read these keys; listing them here puts them in the source catalog.
defineMessages("aster.criteria", CRITERIA_MESSAGES);
