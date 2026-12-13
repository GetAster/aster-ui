import { describe, expect, test } from "bun:test";
import { formatFigure, localFigure } from "../src/format.ts";
import { fieldText } from "../src/field/presentation.ts";

const money = { name: "amount", type: "Edm.Decimal", scale: 2, annotations: {} } as never;
const ratio = { name: "ratio", type: "Edm.Decimal", scale: 4, annotations: {} } as never;
const count = { name: "count", type: "Edm.Int64", annotations: {} } as never;
const plain = (t: string) => t.replace(/[  ]/g, " ");
const DE = { locale: "de-DE", timeZone: "UTC" };
const GB = { locale: "en-GB", timeZone: "UTC" };

describe("regional numbers", () => {
  test("without a page locale the existing text is unchanged", () => {
    expect(formatFigure("1234.5", { style: "currency", currency: "EUR" }, { field: money })).toBe("€1,234.50");
    expect(formatFigure(-5, { style: "currency", currency: "GBP" })).toBe("−£5");
    expect(fieldText(money, "1234.5")).toBe("1234.50");
    expect(fieldText(count, 1234567)).toBe("1234567");
  });

  test("switching locale changes separators and placement but never the currency", () => {
    const eur = { kind: "number", style: "currency", currency: "EUR" } as const;
    const usd = { kind: "number", style: "currency", currency: "USD" } as const;
    expect(fieldText(money, "1234.5", eur, GB)).toBe("€1,234.50");
    expect(plain(fieldText(money, "1234.5", eur, DE))).toBe("1.234,50 €");
    expect(fieldText(money, "1234.5", usd, GB)).toBe("US$1,234.50");
    expect(plain(fieldText(money, "1234.5", usd, DE))).toBe("1.234,50 $");
  });

  test("a negative amount takes the locale's sign position", () => {
    expect(plain(formatFigure("-5.25", { style: "currency", currency: "EUR" }, { field: money, locale: "de-DE" }))).toBe("−5,25 €");
    expect(plain(formatFigure("-5.25", { style: "currency", currency: "EUR" }, { field: money, locale: "fr-CH" }))).toBe("€ −5,25");
    expect(formatFigure("-5.25", { style: "currency", currency: "EUR" }, { field: money })).toBe("−€5.25");
  });

  test("Decimal text keeps every digit and its configured precision", () => {
    const big = "12345678901234567.891";
    expect(plain(formatFigure(big, {}, { field: { ...money as object, scale: 3 } as never, locale: "de-DE" }))).toBe("12.345.678.901.234.567,891");
    expect(plain(localFigure(count, "9007199254740993", "de-DE"))).toBe("9.007.199.254.740.993");
  });

  test("percentages keep their meaning", () => {
    expect(plain(fieldText(ratio, "0.25", { kind: "number", style: "percent" }, DE))).toBe("25 %");
    expect(fieldText(ratio, "0.25", { kind: "number", style: "percent" }, GB)).toBe("25%");
  });

  test("an explicit format locale wins over the page", () => {
    expect(fieldText(money, "1234.5", { kind: "number", style: "currency", currency: "EUR", locale: "en-GB" }, DE)).toBe("€1,234.50");
  });

  test("Arabic-Indic digits appear in both the integer and the fraction", () => {
    const text = fieldText(money, "1234.56", undefined, { locale: "ar-EG", timeZone: "UTC" });
    expect(text).toBe("١٬٢٣٤٫٥٦");
    expect(/\d/.test(formatFigure("1234.5678", { maximumFractionDigits: 4 }, { locale: "ar-EG" }))).toBe(false);
  });

  test("unformatted numbers in a page locale group and keep every digit", () => {
    expect(fieldText(money, "1234.5", undefined, DE)).toBe("1.234,50");
    expect(fieldText(count, 1234567, undefined, GB)).toBe("1,234,567");
    expect(fieldText({ name: "x", type: "Edm.Double", annotations: {} } as never, 0.1 + 0.2, undefined, GB)).toBe("0.30000000000000004");
    const allowed = { name: "level", type: "Edm.Int32", annotations: {}, allowedValues: [{ value: 1, label: "Low" }] } as never;
    expect(fieldText(allowed, 1, undefined, DE)).toBe("Low");
  });
});
