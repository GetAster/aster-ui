import { computed, signal, type ReadonlySignal, type Signal } from "@preact/signals-core";
import type { Preferences, RegionalFormats } from "@getaster/data";

/**
 * A person's choices, each a value or `"browser"`. A missing setting follows
 * the app default, then the browser.
 */
export interface RegionalFormatOverrides {
  /** A BCP 47 formatting locale, or `"browser"`. */
  readonly locale?: string;
  /** An IANA time zone, or `"browser"`. */
  readonly timeZone?: string;
}

/** The reactive settings `createRegionalFormats` returns. */
export interface RegionalFormatSettings {
  readonly overrides: ReadonlySignal<RegionalFormatOverrides>;
  readonly resolved: ReadonlySignal<RegionalFormats>;
  /** Replaces the overrides. Throws, changing nothing, when a value isn't a usable locale or time zone. */
  setOverrides(overrides: RegionalFormatOverrides): void;
}

export interface RegionalFormatOptions {
  /** The app's defaults; a setting left out follows the browser. */
  readonly defaults?: Partial<RegionalFormats>;
  /** Where the overrides are kept, under an account-specific key. */
  readonly preference?: { readonly store: Preferences; readonly key: string };
}

const BROWSER = "browser";

function canonicalLocale(tag: unknown): string | undefined {
  if (typeof tag !== "string" || tag === "") return undefined;
  try {
    const [canonical] = Intl.getCanonicalLocales(tag);
    return canonical && Intl.DateTimeFormat.supportedLocalesOf(canonical).length ? canonical : undefined;
  } catch {
    return undefined;
  }
}

function canonicalZone(zone: unknown): string | undefined {
  if (typeof zone !== "string" || zone === "") return undefined;
  try {
    return new Intl.DateTimeFormat("en", { timeZone: zone }).resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

function browserLocale(): string {
  const languages = typeof navigator === "undefined" ? [] : navigator.languages ?? [navigator.language];
  for (const tag of languages) {
    const canonical = canonicalLocale(tag);
    if (canonical) return canonical;
  }
  return new Intl.DateTimeFormat().resolvedOptions().locale;
}

function browserZone(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

let languages: Signal<number> | undefined;
/** Bumps when the browser's languages change, for every controller on the page. */
function languageChanges(): ReadonlySignal<number> {
  if (!languages) {
    languages = signal<number>(0);
    const bump = languages;
    globalThis.addEventListener?.("languagechange", () => { bump.value++; });
  }
  return languages;
}

function checked(overrides: RegionalFormatOverrides, strict: boolean): RegionalFormatOverrides {
  const out: { locale?: string; timeZone?: string } = {};
  if (overrides.locale !== undefined) {
    const locale = overrides.locale === BROWSER ? BROWSER : canonicalLocale(overrides.locale);
    if (locale) out.locale = locale;
    else if (strict) throw new RangeError(`${JSON.stringify(overrides.locale)} is not a usable locale`);
  }
  if (overrides.timeZone !== undefined) {
    const timeZone = overrides.timeZone === BROWSER ? BROWSER : canonicalZone(overrides.timeZone);
    if (timeZone) out.timeZone = timeZone;
    else if (strict) throw new RangeError(`${JSON.stringify(overrides.timeZone)} is not a time zone`);
  }
  return Object.freeze(out);
}

function stored(value: unknown): RegionalFormatOverrides {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const { locale, timeZone } = value as Record<string, unknown>;
  return checked({
    ...(typeof locale === "string" ? { locale } : {}),
    ...(typeof timeZone === "string" ? { timeZone } : {}),
  }, false);
}

/**
 * Regional date and time settings for a page scope: a formatting locale and
 * a time zone, each resolved from the person's override, then the app
 * default, then the browser. Provide `resolved` as `PageScope.regional`.
 *
 * Invariants: the two settings resolve independently; `"browser"` means the
 * browser even when the app has a default; a stored value that is no longer
 * usable is ignored on its own; a rejected `setOverrides` changes nothing.
 * Saving goes through the store, whose `error` reports failures while the
 * new choice stays in effect.
 */
export function createRegionalFormats(options: RegionalFormatOptions = {}): RegionalFormatSettings {
  const defaults = options.defaults ?? {};
  const defaultLocale = defaults.locale === undefined ? undefined : canonicalLocale(defaults.locale);
  if (defaults.locale !== undefined && !defaultLocale) throw new RangeError(`${JSON.stringify(defaults.locale)} is not a usable locale`);
  const defaultZone = defaults.timeZone === undefined ? undefined : canonicalZone(defaults.timeZone);
  if (defaults.timeZone !== undefined && !defaultZone) throw new RangeError(`${JSON.stringify(defaults.timeZone)} is not a time zone`);
  const preference = options.preference;
  const overrides = signal<RegionalFormatOverrides>(preference ? stored(preference.store.get(preference.key)) : Object.freeze({}));
  const browserLanguages = languageChanges();
  let last: RegionalFormats | undefined;
  const resolved = computed<RegionalFormats>(() => {
    const own = overrides.value;
    const locale = own.locale === BROWSER || (own.locale === undefined && !defaultLocale)
      ? (browserLanguages.value, browserLocale())
      : own.locale ?? defaultLocale!;
    const timeZone = own.timeZone === BROWSER || (own.timeZone === undefined && !defaultZone)
      ? browserZone()
      : own.timeZone ?? defaultZone!;
    // The same settings keep the same object, so nothing re-renders for them.
    if (last?.locale !== locale || last.timeZone !== timeZone) last = Object.freeze({ locale, timeZone });
    return last;
  });
  return {
    overrides,
    resolved,
    setOverrides(next) {
      const value = checked(next, true);
      overrides.value = value;
      if (!preference) return;
      if (Object.keys(value).length) preference.store.set(preference.key, value);
      else preference.store.remove(preference.key);
    },
  };
}
