import { describe, expect, test } from "bun:test";
import {
  compareSparklineValues, sparklineGeometry, sparklineText, sparklineTone, validateSparklineLabels, validateSparklineMarks, validateSparklineReference, validateSparklineTone, validateSparklineValues,
} from "../src/sparkline/config.ts";

const subpaths = (d: string) => d.split("M").filter(Boolean).map(s => `M${s}`);

describe("sparkline geometry", () => {
  test("a rising series spans the box, highest at the top", () => {
    const g = sparklineGeometry([1, 2, 3]);
    expect(g.line).toBe("M0 100L50 50L100 0");
    expect([g.first, g.last, g.min, g.max]).toEqual([0, 2, 0, 2]);
  });

  test("a gap breaks the line and the area; it never joins across null", () => {
    const g = sparklineGeometry([1, 3, null, 2, 4]);
    expect(subpaths(g.line)).toEqual(["M0 100L25 33.333", "M75 66.667L100 0"]);
    expect(subpaths(g.area)).toHaveLength(2);
    expect(g.points[2]).toBeUndefined();
  });

  test("a lone value between gaps is a zero-length subpath, drawn as a dot", () => {
    const g = sparklineGeometry([1, null, 2, null, 3]);
    expect(subpaths(g.line)).toContain("M50 50h0");
    expect(g.area).not.toContain("M50 100");
  });

  test("a flat series and a single value sit on the middle line", () => {
    expect(sparklineGeometry([5, 5, 5]).line).toBe("M0 50L50 50L100 50");
    const one = sparklineGeometry([7]);
    expect(one.line).toBe("M50 50h0");
    expect([one.first, one.last]).toEqual([0, 0]);
  });

  test("negative values and a reference outside the data stretch the range", () => {
    const g = sparklineGeometry([-2, 0, 2], 4);
    expect(g.points.map(p => p?.y)).toEqual([100, 66.667, 33.333]);
    expect(g.reference).toBe(0);
  });

  test("no values draws nothing", () => {
    const g = sparklineGeometry([null, null]);
    expect(g).toEqual({ line: "", area: "", points: [undefined, undefined] });
  });

  test("min and max take the first occurrence", () => {
    const g = sparklineGeometry([3, 1, 4, 1, 4]);
    expect([g.min, g.max]).toEqual([1, 2]);
  });

  test("the area closes each run down to the bottom of the box", () => {
    expect(sparklineGeometry([1, 3]).area).toBe("M0 100L0 100L100 0L100 100Z");
  });
});

describe("sparkline tone", () => {
  test("trend follows direction: a fall is good when lower is better", () => {
    expect(sparklineTone("trend", [1, 2])).toBe("positive");
    expect(sparklineTone("trend", [2, 1])).toBe("negative");
    expect(sparklineTone("trend", [1, 2], "lowerIsBetter")).toBe("negative");
    expect(sparklineTone("trend", [2, 1], "lowerIsBetter")).toBe("positive");
  });

  test("trend compares the first and last values present, ignoring gaps and the middle", () => {
    expect(sparklineTone("trend", [null, 5, 100, 4, null])).toBe("negative");
    expect(sparklineTone("trend", [3, 9, 3])).toBe("neutral");
    expect(sparklineTone("trend", [3])).toBe("neutral");
  });

  test("a fixed tone is kept", () => {
    expect(sparklineTone("caution", [1, 2])).toBe("caution");
  });
});

describe("sparkline validation", () => {
  test("values are finite numbers, numeric text or null", () => {
    expect(validateSparklineValues([1, "2.50", null])).toEqual([1, "2.50", null]);
    expect(() => validateSparklineValues("1,2")).toThrow("values must be an array");
    expect(() => validateSparklineValues([1, Number.NaN])).toThrow("values[1]");
    expect(() => validateSparklineValues([Infinity])).toThrow("values[0]");
    expect(() => validateSparklineValues(["abc"])).toThrow("values[0]");
    expect(() => validateSparklineValues([" "])).toThrow("values[0]");
    expect(() => validateSparklineValues([undefined])).toThrow("values[0]");
  });

  test("marks, labels, tone and reference refuse mistakes by name", () => {
    expect(validateSparklineMarks({ last: false, min: true })).toEqual({ last: false, min: true });
    expect(() => validateSparklineMarks({ first: true })).toThrow("marks.first");
    expect(() => validateSparklineMarks({ min: "yes" })).toThrow("marks.min must be a boolean");
    expect(validateSparklineLabels({ empty: "Keine Daten" })).toEqual({ empty: "Keine Daten" });
    expect(() => validateSparklineLabels({ latest: "x" })).toThrow("labels.latest");
    expect(() => validateSparklineTone("accent")).toThrow("tone must be one of");
    expect(() => validateSparklineReference(Number.NaN)).toThrow("reference must be a finite number");
    expect(validateSparklineReference(undefined)).toBeUndefined();
  });

  test("placeholders fill; unknown ones stay as written", () => {
    expect(sparklineText("from {first} to {last} {other}", { first: "1", last: 2 })).toBe("from 1 to 2 {other}");
  });
});

describe("sparkline review regressions", () => {
  test("a sparse array is refused at the hole, not drawn as NaN", () => {
    // eslint-disable-next-line no-sparse-arrays
    expect(() => validateSparklineValues([1, , 2])).toThrow("values[1]");
  });

  test("values at the ends of the double range still draw finite points", () => {
    const g = sparklineGeometry([-1e308, 1e308]);
    expect(g.line).toBe("M0 100L100 0");
    expect(sparklineGeometry([0, 1], 1.7e308).line).not.toContain("NaN");
  });

  test("exact decimals beyond double precision keep their order for extremes and trend", () => {
    const values = ["9007199254740992", "9007199254740993"];
    const g = sparklineGeometry(values);
    expect([g.min, g.max]).toEqual([0, 1]);
    expect(sparklineTone("trend", values)).toBe("positive");
    expect(sparklineTone("trend", ["0.30000000000000001", "0.3"], "lowerIsBetter")).toBe("positive");
    expect(sparklineGeometry(["1e2", "99.5", "-0"]).min).toBe(2);
  });
});

describe("sparkline second review regressions", () => {
  test("a vast exponent compares without building a huge power of ten", () => {
    const tiny = `1e-${"9".repeat(310)}`;
    expect(validateSparklineValues([tiny, 1])).toEqual([tiny, 1]);
    expect(compareSparklineValues(tiny, 1)).toBe(-1);
    expect(compareSparklineValues(tiny, 0)).toBe(1);
    expect(compareSparklineValues(`-${tiny}`, 0)).toBe(-1);
    expect(compareSparklineValues("12.50", "1.25e1")).toBe(0);
    expect(compareSparklineValues("-3", "-20")).toBe(1);
    expect(compareSparklineValues("0.000", "-0")).toBe(0);
  });

  test("a long series (a million points; V8 fails far sooner) is measured without spreading it into Math.min", () => {
    const values = Array.from({ length: 1_000_000 }, (_, i) => i % 97);
    expect(() => sparklineGeometry(values)).not.toThrow();
  });

  test("a tiny nonzero span still draws, halving only on overflow", () => {
    expect(sparklineGeometry([0, Number.MIN_VALUE]).line).toBe("M0 100L100 0");
  });
});

test("two vast exponents that differ still order the values", () => {
  expect(compareSparklineValues(`1e-${"9".repeat(310)}`, `1e-${"9".repeat(309)}`)).toBe(-1);
});
