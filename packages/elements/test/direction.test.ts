import { expect, test } from "bun:test";
import { inlineSpan, languageDirection } from "../src/base/direction.ts";

test("a language's script sets its direction", () => {
  expect(["ar", "ar-EG", "he", "fa-IR", "ur", "yi", "dv"].map(languageDirection)).toEqual(Array(7).fill("rtl"));
  expect(["en", "de-AT", "ja", "zh-Hant", "az-Latn", "not a tag"].map(languageDirection)).toEqual(Array(6).fill("ltr"));
  expect(languageDirection("az-Arab")).toBe("rtl");
});

test("a span is measured from the inline-start edge in either direction", () => {
  const outer = { left: 100, right: 600 };
  const inner = { left: 150, right: 250 };
  expect(inlineSpan(inner, outer, false)).toEqual({ start: 50, end: 150 });
  expect(inlineSpan(inner, outer, true)).toEqual({ start: 350, end: 450 });
});
