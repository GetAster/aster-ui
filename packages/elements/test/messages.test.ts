import { describe, expect, test } from "bun:test";
import { signal } from "@preact/signals-core";
import { messageText } from "@getaster/data";
import { asterMessages, createMessages, defineMessages, type MessageCatalog } from "../src/messages/messages.ts";
import { labelText } from "../src/grid/appearance.ts";

const CATALOGS: Record<string, MessageCatalog> = {
  en: { "app.files": { one: "{count} file", other: "{count} files" }, "app.only.en": "Only in English" },
  de: { "app.files": { one: "{count} Datei", other: "{count} Dateien" }, "aster.grid.sort": "Sortieren" },
  pl: { "app.files": { one: "{count} plik", few: "{count} pliki", many: "{count} plików", other: "{count} pliku" } },
};

describe("createMessages", () => {
  test("plural chooses the form when the count is display text", () => {
    const { messages } = createMessages({ language: signal("pl"), defaultLanguage: "en", load: tag => CATALOGS[tag] });
    expect(messageText(messages.value, "app.files", "", { count: "1.002" }, 1002)).toBe("1.002 pliki");
    expect(messageText(messages.value, "app.files", "", { count: "1,005" }, 1005)).toBe("1,005 plików");
  });

  test("a fallback catalog's plurals use the rules of the language that supplied it", () => {
    const catalogs: Record<string, MessageCatalog> = {
      fr: { "app.title": "Fichiers" },
      en: { "app.files": { one: "{count} file", other: "{count} files" } },
      "pt-BR": { "app.title": "Arquivos" },
      pt: { "app.files": { one: "{count} arquivo", other: "{count} arquivos" } },
    };
    const language = signal("fr");
    const { messages } = createMessages({ language, defaultLanguage: "en", load: tag => catalogs[tag] });
    // French treats 0 as singular; English does not.
    expect(messageText(messages.value, "app.files", "", { count: 0 })).toBe("0 files");
    language.value = "pt-BR";
    expect(messageText(messages.value, "app.files", "", { count: 0 })).toBe("0 arquivo");
  });

  test("switching from a pending load to an invalid tag stops loading", async () => {
    const language = signal("en");
    const settings = createMessages({ language, defaultLanguage: "en", load: tag => tag === "fr" ? new Promise(() => {}) : CATALOGS[tag] });
    language.value = "fr";
    expect(settings.loading.value).toBe(true);
    language.value = "bad_tag";
    expect(settings.loading.value).toBe(false);
    expect(settings.error.value).toBeInstanceOf(RangeError);
  });

  test("a load that finishes after dispose publishes nothing", async () => {
    const language = signal("en");
    let finish: (c: MessageCatalog) => void = () => {};
    const settings = createMessages({ language, defaultLanguage: "en",
      load: tag => tag === "fr" ? new Promise<MessageCatalog>(resolve => { finish = resolve; }) : CATALOGS[tag] });
    language.value = "fr";
    settings.dispose();
    expect(settings.loading.value).toBe(false);
    finish({ "app.title": "Fichiers" });
    await Promise.resolve(); await Promise.resolve();
    expect(settings.messages.value.language).toBe("en");
    expect(settings.messages.value.lookup("app.title")).toBeUndefined();
  });

  test("onMissing names the requested language when it has no catalog", () => {
    const missing: string[] = [];
    const language = signal("fr");
    const { messages } = createMessages({ language, defaultLanguage: "en", load: tag => CATALOGS[tag], onMissing: (key, lang) => missing.push(`${lang}:${key}`) });
    expect(messageText(messages.value, "app.only.en", "")).toBe("Only in English");
    messageText(messages.value, "app.nowhere", "x");
    expect(missing).toEqual(["fr:app.only.en", "fr:app.nowhere"]);
  });

  test("plural forms follow each language's rules", () => {
    const language = signal("en");
    const { messages } = createMessages({ language, defaultLanguage: "en", load: tag => CATALOGS[tag] });
    const files = (n: number) => messageText(messages.value, "app.files", "{count} files", { count: n });
    expect([files(1), files(3)]).toEqual(["1 file", "3 files"]);
    language.value = "pl";
    expect([files(1), files(3), files(5), files(22), files(1.5)]).toEqual(["1 plik", "3 pliki", "5 plików", "22 pliki", "1.5 pliku"]);
  });

  test("a regional tag falls back to its language, then to the default language", () => {
    const missing: string[] = [];
    const { messages } = createMessages({ language: signal("de-AT"), defaultLanguage: "en", load: tag => CATALOGS[tag], onMissing: (key, lang) => missing.push(`${lang}:${key}`) });
    expect(messages.value.language).toBe("de");
    expect(messages.value.lookup("app.files", { count: 2 })).toBe("2 Dateien");
    expect(messages.value.lookup("app.only.en")).toBe("Only in English");
    expect(messages.value.lookup("app.nowhere")).toBeUndefined();
    expect(messageText(messages.value, "app.nowhere", "Literal {x}", { x: 1 })).toBe("Literal 1");
    messages.value.lookup("app.only.en");
    expect(missing).toEqual(["de:app.only.en", "de:app.nowhere"]);
  });

  test("the previous language stays until the new one has loaded, and a stale load is discarded", async () => {
    const pending: Record<string, (c: MessageCatalog | undefined) => void> = {};
    const aborted: string[] = [];
    const language = signal("en");
    const settings = createMessages({ language, defaultLanguage: "en", load: (tag, abort) => {
      if (tag === "en") return CATALOGS.en;
      abort.addEventListener("abort", () => aborted.push(tag));
      return new Promise(resolve => { pending[tag] = resolve; });
    } });
    language.value = "de";
    expect(settings.loading.value).toBe(true);
    expect(settings.messages.value.language).toBe("en");
    language.value = "pl";
    expect(aborted).toContain("de");
    pending.de!(CATALOGS.de);
    await Promise.resolve(); await Promise.resolve();
    expect(settings.messages.value.language).toBe("en");
    pending.pl!(CATALOGS.pl);
    await new Promise(r => setTimeout(r, 0));
    expect(settings.messages.value.language).toBe("pl");
    expect(settings.loading.value).toBe(false);
  });

  test("a failed load keeps the current text and reports it", async () => {
    const language = signal("en");
    const settings = createMessages({ language, defaultLanguage: "en", load: tag => tag === "en" ? CATALOGS.en : Promise.reject(new Error("offline")) });
    language.value = "de";
    await new Promise(r => setTimeout(r, 0));
    expect(settings.messages.value.language).toBe("en");
    expect(settings.error.value?.message).toBe("offline");
    settings.dispose();
  });

  test("a host's label wins over the page's messages", () => {
    const { messages } = createMessages({ language: signal("de"), defaultLanguage: "en", load: tag => CATALOGS[tag] });
    expect(labelText({}, "sort", undefined, messages.value)).toBe("Sortieren");
    expect(labelText({ sort: "Order" }, "sort", undefined, messages.value)).toBe("Order");
    expect(labelText({}, "sort")).toBe("Sort");
    expect(labelText({}, "rows", { count: 4 }, messages.value)).toBe("4 rows");
  });

  test("the source catalog lists every registered message", () => {
    const table = defineMessages("test.sample", { hello: "Hello {name}" });
    expect(asterMessages()["test.sample.hello"]).toBe("Hello {name}");
    expect(asterMessages()["aster.grid.sort"]).toBe("Sort");
    expect(table.in(undefined, "hello", { name: "Ada" })).toBe("Hello Ada");
  });
});
