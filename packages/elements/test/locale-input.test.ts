import { describe, expect, test } from "bun:test";
import { readDate, readNumber, weekStart, writeDate, writeNumber } from "../src/regional/input.ts";

describe("numbers", () => {
  test("each locale reads its own separators, with or without grouping", () => {
    expect(readNumber("1,234.5", "en-GB")).toBe("1234.5");
    expect(readNumber("1234.5", "en-GB")).toBe("1234.5");
    expect(readNumber("1.234,5", "de-DE")).toBe("1234.5");
    expect(readNumber("1234,5", "de-DE")).toBe("1234.5");
    expect(readNumber("-0,25", "de-DE")).toBe("-0.25");
    expect(readNumber("−1 234,5", "fr-FR")).toBe("-1234.5");
    expect(readNumber("12,34,567.5", "en-IN")).toBe("1234567.5");
    expect(readNumber("١٬٢٣٤٫٥", "ar-EG")).toBe("1234.5");
  });

  test("punctuation that can't be read one way is refused", () => {
    expect(readNumber("1,5", "en-GB")).toBeUndefined();
    expect(readNumber("1.5", "de-DE")).toBeUndefined();
    expect(readNumber("1,2,3", "en-GB")).toBeUndefined();
    expect(readNumber("1.234.5", "en-GB")).toBeUndefined();
    expect(readNumber("1,234,5", "de-DE")).toBeUndefined();
    expect(readNumber("12a", "en-GB")).toBeUndefined();
    expect(readNumber("", "en-GB")).toBeUndefined();
    expect(readNumber("-", "en-GB")).toBeUndefined();
  });

  test("exact text round-trips through editing", () => {
    for (const locale of ["en-GB", "de-DE", "fr-FR", "ar-EG", "en-IN"]) {
      for (const value of ["12345678901234567890.123456789", "-0.50", "7"]) {
        expect(readNumber(writeNumber(value, locale), locale)).toBe(value);
      }
    }
    expect(writeNumber("-1234.50", "de-DE")).toBe("-1234,50");
  });
});

describe("dates", () => {
  test("numbers follow the locale's order and the ISO form always works", () => {
    expect(readDate("23/11/2006", "en-GB", 2026)).toBe("2006-11-23");
    expect(readDate("11/23/2006", "en-US", 2026)).toBe("2006-11-23");
    expect(readDate("23.11.2006", "de-DE", 2026)).toBe("2006-11-23");
    expect(readDate("2006/11/23", "ja-JP", 2026)).toBe("2006-11-23");
    expect(readDate("2006-11-23", "en-US", 2026)).toBe("2006-11-23");
    expect(readDate("23.11.", "de-DE", 2026)).toBe("2026-11-23");
    expect(readDate("23/11/06", "en-GB", 2026)).toBe("2006-11-23");
    expect(readDate("9/12/99", "en-GB", 2026)).toBe("1999-12-09");
    expect(readDate("5/5/45", "en-GB", 2026)).toBe("2045-05-05");
  });

  test("a month name of several words or with a number is read whole", () => {
    expect(readDate("٣ كانون ٢، ٢٠٢٦", "ar-LB", 2026)).toBe("2026-01-03");
    expect(readDate("٣ كانون ١، ٢٠٢٦", "ar-LB", 2026)).toBe("2026-12-03");
    expect(readDate("٣ تشرين الثاني ٢٠٢٦", "ar-IQ", 2026)).toBe("2026-11-03");
    expect(readDate("3 มี.ค. 2026", "th-TH", 2026)).toBe("2026-03-03");
    expect(readDate("٣ی ئازاری ٢٠٢٦", "ckb", 2026)).toBe("2026-03-03");
    // One word of a two-word name belongs to two months, so it names neither.
    expect(readDate("٣ كانون ٢٠٢٦", "ar-IQ", 2026)).toBeUndefined();
  });

  test("month names in the locale's language or English, either order", () => {
    expect(readDate("23 Nov 2006", "en-GB", 2026)).toBe("2006-11-23");
    expect(readDate("Nov 23, 2006", "en-US", 2026)).toBe("2006-11-23");
    expect(readDate("23. März 2006", "de-DE", 2026)).toBe("2006-03-23");
    expect(readDate("23 mars", "fr-FR", 2026)).toBe("2026-03-23");
    expect(readDate("23 March 2006", "de-DE", 2026)).toBe("2006-03-23");
  });

  test("dates that aren't real or can't be read are refused", () => {
    expect(readDate("11/23/2006", "en-GB", 2026)).toBeUndefined();
    expect(readDate("31.02.2006", "de-DE", 2026)).toBeUndefined();
    expect(readDate("23/11/206", "en-GB", 2026)).toBeUndefined();
    expect(readDate("Nov Dec 2006", "en-GB", 2026)).toBeUndefined();
    expect(readDate("tomorrow", "en-GB", 2026)).toBeUndefined();
  });

  test("editing text round-trips", () => {
    for (const locale of ["en-GB", "en-US", "de-DE", "ja-JP", "fr-FR", "ar-EG", "ko-KR"]) {
      expect(readDate(writeDate("2006-11-03", locale), locale, 2026)).toBe("2006-11-03");
    }
    expect(writeDate("2006-11-03", "de-DE")).toBe("03.11.2006");
    expect(writeDate("2006-11-03", "en-US")).toBe("11/03/2006");
  });

  test("week start follows the region", () => {
    expect(weekStart("en-GB")).toBe(1);
    expect(weekStart("en-US")).toBe(7);
    expect(weekStart("ar-EG")).toBe(6);
  });
});

test("whatever a locale displays or edits, it reads back", () => {
  const { formatDate } = require("../src/date/dates.ts") as typeof import("../src/date/dates.ts");
  // Levantine, Iraqi and Kurdish month names have several words or a number; Thai abbreviations put a full stop after a vowel sign.
  const locales = ["en-GB", "en-US", "de-DE", "fr-FR", "ja-JP", "ar-EG", "ar-LB", "ar-IQ", "ar-SY", "ar-JO", "ar-SA", "ckb", "ko-KR", "zh-CN", "zh-TW", "pl-PL", "he-IL", "ru-RU", "uk-UA", "th-TH", "fa-IR", "ps", "sv-SE", "hu-HU", "cs-CZ", "fi-FI", "pt-BR", "es-ES", "ca-ES", "vi-VN", "lt-LT", "lv-LV", "hr-HR", "ur-PK", "hi-IN", "bn-BD", "el-GR", "ka-GE", "hy-AM", "kk-KZ", "mn-MN", "my-MM", "km-KH", "lo-LA", "am-ET", "ga-IE", "cy-GB", "eu-ES", "tr-TR", "id-ID"];
  const dates = Array.from({ length: 12 }, (_, m) => [`2026-${String(m + 1).padStart(2, "0")}-03`, `1999-${String(m + 1).padStart(2, "0")}-28`]).flat();
  const misread: string[] = [];
  for (const locale of locales) {
    for (const date of dates) {
      for (const text of [formatDate(date, "short", { locale }), formatDate(date, "medium", { locale }), writeDate(date, locale)]) {
        if (readDate(text, locale, 2026) !== date) misread.push(`${locale} ${JSON.stringify(text)}`);
      }
    }
  }
  expect(misread).toEqual([]);
});
