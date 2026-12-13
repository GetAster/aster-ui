import { expect, test } from "bun:test";
import { gridKey } from "../src/date/calendar.ts";

const key = (k: string) => ({ key: k, shiftKey: false });

test("in right-to-left text with a Sunday week, arrows follow the reading direction and Home and End the week", () => {
  // Thursday 10 December 2026; its Sunday-to-Saturday week runs 6 to 12 December.
  expect(gridKey(key("ArrowLeft"), "2026-12-10", 7, true)).toBe("2026-12-11");
  expect(gridKey(key("ArrowRight"), "2026-12-10", 7, true)).toBe("2026-12-09");
  expect(gridKey(key("Home"), "2026-12-10", 7, true)).toBe("2026-12-06");
  expect(gridKey(key("End"), "2026-12-10", 7, true)).toBe("2026-12-12");
  expect(gridKey(key("ArrowUp"), "2026-12-10", 7, true)).toBe("2026-12-03");
});

test("in left-to-right text with a Monday week, the same keys keep their usual meaning", () => {
  expect(gridKey(key("ArrowLeft"), "2026-12-10", 1, false)).toBe("2026-12-09");
  expect(gridKey(key("ArrowRight"), "2026-12-10", 1, false)).toBe("2026-12-11");
  expect(gridKey(key("Home"), "2026-12-10", 1, false)).toBe("2026-12-07");
  expect(gridKey(key("End"), "2026-12-10", 1, false)).toBe("2026-12-13");
});
