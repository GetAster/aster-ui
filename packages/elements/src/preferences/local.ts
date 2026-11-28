import { Preferences, type SyncPreferenceBackend } from "@getaster/data";

/** A string is stored as itself unless that would read back as something else, in which case as JSON. */
function encode(value: unknown): string {
  if (typeof value !== "string") return JSON.stringify(value);
  try { JSON.parse(value); return JSON.stringify(value); } catch { return value; }
}

function decode(text: string): unknown {
  try { return JSON.parse(text); } catch { return text; }
}

const backend: SyncPreferenceBackend = {
  // Keys are read from storage as they are asked for.
  load: () => ({}),
  read(key) {
    try {
      const text = localStorage.getItem(key);
      return text === null ? undefined : decode(text);
    } catch {
      return undefined;
    }
  },
  save(changes) {
    try {
      for (const [key, value] of Object.entries(changes)) {
        if (value === undefined) localStorage.removeItem(key);
        else localStorage.setItem(key, encode(value));
      }
    } catch (cause) {
      throw new Error("Browser storage is unavailable.", { cause });
    }
  },
};

/**
 * Preferences kept in this browser's `localStorage`, under the exact keys
 * (`aster-grid:…`, `aster-split:…`, …) and value shapes Aster has always used,
 * so state stored before an app adopts `Preferences` is read as it was. A key
 * with no unsaved change reads storage as it is now, so values written by
 * other code or tabs are seen. It never throws: with storage blocked it reads
 * as empty, and saves fail into `error`.
 */
export function localPreferences(): Preferences {
  return Preferences.fromSync(backend);
}

let fallback: Preferences | undefined;

/**
 * The preferences for elements that find none on themselves or an ancestor.
 * Pass `undefined` to return to the browser's storage. For an app without a
 * root to put them on; elsewhere prefer `providePreferences`.
 */
export function setDefaultPreferences(preferences: Preferences | undefined): void {
  fallback = preferences;
}

/** The default set by `setDefaultPreferences`, else this browser's storage (created on first use). */
export function defaultPreferences(): Preferences {
  return fallback ??= localPreferences();
}
