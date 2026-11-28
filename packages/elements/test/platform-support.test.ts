import { describe, expect, test } from "bun:test";
import { checkPlatform, type Probe } from "../src/platform/support.ts";

const full: Probe = { css: () => true, selector: () => true, popover: () => true, layers: () => true };

describe("platform support", () => {
  test("an engine with everything is supported", () => {
    expect(checkPlatform(full)).toEqual({ supported: true, missing: [] });
  });

  test("missing features are named, in a fixed order", () => {
    const old: Probe = {
      ...full,
      css: (property) => property !== "position-area" && property !== "anchor-name",
      popover: () => false,
    };
    expect(checkPlatform(old)).toEqual({ supported: false, missing: ["anchor-name", "position-area", "popover"] });
  });

  test("a check that throws counts as missing", () => {
    const throwing: Probe = {
      ...full,
      selector: () => {
        throw new Error("bad selector");
      },
    };
    expect(checkPlatform(throwing).missing).toEqual(["has"]);
  });
});
