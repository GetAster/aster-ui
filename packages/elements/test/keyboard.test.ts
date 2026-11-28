import { describe, expect, test } from "bun:test";
import { obscuredHeight } from "../src/base/keyboard.ts";

const vv = (height: number, offsetTop = 0, scale = 1) => ({ height, offsetTop, scale });
const rect = (top: number, height: number) => ({ top, height, bottom: top + height });

describe("obscuredHeight from the visual viewport", () => {
  test("is the layout viewport height not covered by the visual viewport", () => {
    expect(obscuredHeight({ innerHeight: 800, visualViewport: vv(500) })).toBe(300);
  });

  test("is 0 with no keyboard, with no visual viewport and when the viewport is larger", () => {
    expect(obscuredHeight({ innerHeight: 800, visualViewport: vv(800) })).toBe(0);
    expect(obscuredHeight({ innerHeight: 800 })).toBe(0);
    expect(obscuredHeight({ innerHeight: 800, visualViewport: vv(820) })).toBe(0);
  });

  test("counts the offset of a visual viewport that the page has scrolled under the keyboard", () => {
    expect(obscuredHeight({ innerHeight: 800, visualViewport: vv(400, 100) })).toBe(300);
  });

  test("is 0 while zoomed, because zoom and panning change the same difference", () => {
    expect(obscuredHeight({ innerHeight: 800, visualViewport: vv(500, 0, 2) })).toBe(0);
    expect(obscuredHeight({ innerHeight: 800, visualViewport: vv(500, 0, 0.5) })).toBe(0);
  });

  test("follows a rotation that changes both dimensions", () => {
    expect(obscuredHeight({ innerHeight: 390, visualViewport: vv(200) })).toBe(190);
  });
});

describe("obscuredHeight with the VirtualKeyboard API", () => {
  test("uses the bounding rectangle when the keyboard overlays content", () => {
    expect(obscuredHeight({ innerHeight: 800, virtualKeyboard: { overlaysContent: true, boundingRect: rect(520, 280) }, visualViewport: vv(800) })).toBe(280);
  });

  test("ignores a floating keyboard that does not meet the bottom edge", () => {
    expect(obscuredHeight({ innerHeight: 800, virtualKeyboard: { overlaysContent: true, boundingRect: rect(300, 200) } })).toBe(0);
  });

  test("falls back to the visual viewport when content is not overlaid", () => {
    expect(obscuredHeight({ innerHeight: 800, virtualKeyboard: { overlaysContent: false, boundingRect: rect(0, 0) }, visualViewport: vv(500) })).toBe(300);
  });

  test("an empty rectangle hides nothing", () => {
    expect(obscuredHeight({ innerHeight: 800, virtualKeyboard: { overlaysContent: true, boundingRect: rect(800, 0) } })).toBe(0);
  });
});
