import { describe, expect, test } from "bun:test";
import { computed, effect, signal } from "@preact/signals-core";
import { PageScope, Preferences, type PreferenceBackend } from "@getaster/data";
import { absoluteTime } from "../src/format.ts";
import { formatDate } from "../src/date/dates.ts";
import { fieldText } from "../src/field/presentation.ts";
import { createRegionalFormats } from "../src/regional/regional.ts";

const parts = (text: string) => text.replace(/[  ]/g, " ");
const US_LA = { locale: "en-US", timeZone: "America/Los_Angeles" };
const GB_UTC = { locale: "en-GB", timeZone: "UTC" };
const KIRITIMATI = { locale: "en-GB", timeZone: "Pacific/Kiritimati" };

describe("regional formatting", () => {
  test("without regional formats the existing text is unchanged", () => {
    expect(formatDate("2026-12-07")).toBe("7 Dec 2026");
    expect(formatDate("2026-12-07", "short")).toBe("7 Dec 26");
    expect(absoluteTime("2026-12-07T02:09:00Z", "UTC")).toBe("Mon 7 Dec 2026, 02:09");
    expect(absoluteTime("2026-12-07T02:09:00Z", "America/Los_Angeles")).toBe("Sun 6 Dec 2026, 18:09");
    expect(fieldText({ name: "d", type: "Edm.Date" } as never, "2026-12-07")).toBe("7 Dec 2026");
  });

  test("a calendar date keeps its stored day in every time zone", () => {
    for (const formats of [US_LA, GB_UTC, KIRITIMATI]) {
      const text = formatDate("2026-12-07", "medium", formats);
      expect(text).toMatch(/\b7\b/);
      expect(text).toMatch(/Dec/);
      expect(text).toMatch(/2026/);
    }
    expect(formatDate("2026-12-07", "medium", US_LA)).toBe("Dec 7, 2026");
    expect(formatDate("2026-12-07", "medium", GB_UTC)).toBe("7 Dec 2026");
    expect(formatDate("2026-12-07", "iso", US_LA)).toBe("2026-12-07");
    expect(formatDate("not a date", "medium", US_LA)).toBe("not a date");
  });

  test("a locale with numeric months keeps the named-month style", () => {
    // Without a written month the day and month could be read either way round.
    expect(formatDate("2026-12-07", "medium", { locale: "fi-FI" })).toBe("7 Dec 2026");
    expect(formatDate("2026-12-07", "medium", { locale: "lt-LT" })).toBe("7 Dec 2026");
    expect(formatDate("2026-12-07", "medium", { locale: "ja-JP" })).toBe("2026年12月7日");
    expect(formatDate("2026-12-07", "medium", { locale: "de-DE" })).toBe("7. Dez. 2026");
  });

  test("request timestamps follow the region and time zone", () => {
    const la = parts(absoluteTime("2026-12-07T02:09:00Z", undefined, { formats: US_LA }));
    expect(la).toContain("Dec 6");
    expect(la).toContain("6:09 PM");
    const utc = parts(absoluteTime("2026-12-07T02:09:00Z", undefined, { formats: GB_UTC }));
    expect(utc).toContain("7 Dec");
    expect(utc).toContain("02:09");
  });

  test("daylight saving follows the selected zone", () => {
    const ny = { locale: "en-US", timeZone: "America/New_York" };
    expect(parts(absoluteTime("2026-03-08T06:59:00Z", undefined, { formats: ny }))).toContain("1:59 AM");
    expect(parts(absoluteTime("2026-03-08T07:00:00Z", undefined, { formats: ny }))).toContain("3:00 AM");
  });

  test("an instant shown as a date takes the day in the zone and omits the time", () => {
    const at = "2026-12-07T00:00:00Z";
    expect(absoluteTime(at, undefined, { formats: US_LA, dateOnly: true })).toBe("Dec 6, 2026");
    expect(absoluteTime(at, undefined, { formats: GB_UTC, dateOnly: true })).toBe("7 Dec 2026");
    expect(absoluteTime(at, undefined, { formats: KIRITIMATI, dateOnly: true })).toBe("7 Dec 2026");
  });

  test("an explicit time zone wins over the regional one", () => {
    expect(parts(absoluteTime("2026-12-07T02:09:00Z", "UTC", { formats: US_LA }))).toContain("2:09 AM");
    expect(absoluteTime("not a time", undefined, { formats: US_LA })).toBe("not a time");
  });

  test("an explicit iso date format wins over the region", () => {
    expect(fieldText({ name: "d", type: "Edm.Date" } as never, "2026-12-07", { kind: "date", style: "iso" }, US_LA)).toBe("2026-12-07");
    expect(fieldText({ name: "d", type: "Edm.Date" } as never, "2026-12-07", undefined, US_LA)).toBe("Dec 7, 2026");
  });
});

function memoryBackend(initial: Record<string, unknown> = {}): PreferenceBackend & { saved: Record<string, unknown>; fail: boolean } {
  const saved: Record<string, unknown> = { ...initial };
  const backend = {
    saved,
    fail: false,
    load: () => ({ ...saved }),
    save(changes: Readonly<Record<string, unknown>>) {
      if (backend.fail) throw new Error("offline");
      for (const [k, v] of Object.entries(changes)) {
        if (v === undefined) delete saved[k]; else saved[k] = v;
      }
    },
  };
  return backend;
}

describe("createRegionalFormats", () => {
  const browserZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;

  test("with no defaults or overrides it follows the browser", () => {
    const settings = createRegionalFormats();
    expect(settings.resolved.value.timeZone).toBe(browserZone);
    expect(Intl.getCanonicalLocales(settings.resolved.value.locale)).toHaveLength(1);
  });

  test("overrides, the app default and the browser resolve independently", () => {
    const settings = createRegionalFormats({ defaults: GB_UTC });
    expect(settings.resolved.value).toEqual(GB_UTC);
    settings.setOverrides({ locale: "en-US" });
    expect(settings.resolved.value).toEqual({ locale: "en-US", timeZone: "UTC" });
    settings.setOverrides({ ...settings.overrides.value, timeZone: "browser" });
    expect(settings.resolved.value).toEqual({ locale: "en-US", timeZone: browserZone });
    settings.setOverrides({ locale: "en-US" });
    expect(settings.resolved.value.timeZone).toBe("UTC");
  });

  test("values are canonicalised and an invalid one changes nothing", () => {
    const settings = createRegionalFormats({ defaults: GB_UTC });
    settings.setOverrides({ locale: "EN-us", timeZone: "america/los_angeles" });
    expect(settings.overrides.value).toEqual(US_LA);
    expect(() => settings.setOverrides({ locale: "en-GB", timeZone: "Mars/Olympus" })).toThrow(RangeError);
    expect(() => settings.setOverrides({ locale: "not a locale!" })).toThrow(RangeError);
    expect(settings.resolved.value).toEqual(US_LA);
    expect(() => createRegionalFormats({ defaults: { timeZone: "Nowhere" } })).toThrow(RangeError);
  });

  test("saved overrides are loaded, and a bad saved value falls back on its own", async () => {
    const store = await Preferences.from(memoryBackend({ "regional:a": { locale: "en-US", timeZone: "Bad/Zone" } }));
    const settings = createRegionalFormats({ defaults: GB_UTC, preference: { store, key: "regional:a" } });
    expect(settings.resolved.value).toEqual({ locale: "en-US", timeZone: "UTC" });
  });

  test("accounts keep separate settings, and a late write from one leaves the other intact", async () => {
    const backend = memoryBackend();
    const store = await Preferences.from(backend);
    const a = createRegionalFormats({ defaults: GB_UTC, preference: { store, key: "regional:a" } });
    a.setOverrides(US_LA);
    const b = createRegionalFormats({ defaults: GB_UTC, preference: { store, key: "regional:b" } });
    expect(b.resolved.value).toEqual(GB_UTC);
    await store.flush();
    expect(backend.saved).toEqual({ "regional:a": US_LA });
    const again = createRegionalFormats({ defaults: GB_UTC, preference: { store, key: "regional:a" } });
    expect(again.resolved.value).toEqual(US_LA);
    a.setOverrides({});
    await store.flush();
    expect(backend.saved).toEqual({});
  });

  test("a failed save keeps the new choice and reports through the store", async () => {
    const backend = memoryBackend();
    const store = await Preferences.from(backend);
    const settings = createRegionalFormats({ defaults: GB_UTC, preference: { store, key: "regional:a" } });
    backend.fail = true;
    settings.setOverrides({ locale: "en-US" });
    await expect(store.flush()).rejects.toThrow("offline");
    expect(settings.resolved.value.locale).toBe("en-US");
    expect(store.error.value?.message).toBe("offline");
  });

  test("a stable scope follows the active controller", () => {
    const defaults = createRegionalFormats({ defaults: GB_UTC });
    const active = signal(defaults);
    const scope = new PageScope(undefined, { regional: computed(() => active.value.resolved.value) });
    const child = scope.child();
    const seen: string[] = [];
    const stop = effect(() => { seen.push(child.regional?.value?.locale ?? "legacy"); });
    const account = createRegionalFormats({ defaults: GB_UTC });
    active.value = account;
    account.setOverrides({ locale: "en-US" });
    stop();
    expect(seen[0]).toBe("en-GB");
    expect(seen.at(-1)).toBe("en-US");
    expect(new PageScope().regional).toBeUndefined();
    const own = signal({ locale: "fr-FR", timeZone: "UTC" });
    expect(scope.child({ regional: own }).regional?.value?.locale).toBe("fr-FR");
  });

  test("only the current account load installs its controller", async () => {
    // The host pattern the reference describes: check the account and load generation before installing.
    const defaults = createRegionalFormats({ defaults: GB_UTC });
    const active = signal(defaults);
    const loads: Record<string, Array<() => void>> = { a: [], b: [] };
    const stores: Record<string, Preferences> = {};
    let current = "";
    let generation = 0;
    let installs = 0;
    const activate = (account: string) => {
      current = account;
      const mine = ++generation;
      active.value = defaults;
      return new Promise<void>((done) => {
        loads[account]!.push(() => {
          if (current !== account || generation !== mine) return done();
          active.value = createRegionalFormats({ defaults: GB_UTC, preference: { store: stores[account]!, key: account } });
          installs++;
          done();
        });
      });
    };
    stores.a = await Preferences.from(memoryBackend({ a: { locale: "en-US" } }));
    stores.b = await Preferences.from(memoryBackend({ b: { timeZone: "Asia/Tokyo" } }));
    const firstA = activate("a");
    const b = activate("b");
    loads.a![0]!();
    await firstA;
    expect(active.value.resolved.value).toEqual(GB_UTC);
    const secondA = activate("a");
    loads.b![0]!();
    await b;
    expect(active.value.resolved.value).toEqual(GB_UTC);
    loads.a![1]!();
    await secondA;
    expect(active.value.resolved.value).toEqual({ locale: "en-US", timeZone: "UTC" });
    expect(installs).toBe(1);
  });
});
