/** The checks `platformSupport` runs, so a test can substitute an engine. */
export interface Probe {
  css(property: string, value: string): boolean;
  selector(selector: string): boolean;
  popover(): boolean;
  layers(): boolean;
}

export interface PlatformSupport {
  /** Whether every feature the elements need is present. */
  readonly supported: boolean;
  /** Names of the missing features, in a fixed order; empty when supported. */
  readonly missing: readonly string[];
}

/** Stable feature names with the exact check for each. */
const FEATURES: readonly (readonly [string, (probe: Probe) => boolean])[] = [
  ["anchor-name", (p) => p.css("anchor-name", "--a")],
  ["position-anchor", (p) => p.css("position-anchor", "--a")],
  ["position-area", (p) => p.css("position-area", "bottom")],
  ["position-try-fallbacks", (p) => p.css("position-try-fallbacks", "flip-block")],
  ["popover", (p) => p.popover()],
  ["relative-color", (p) => p.css("color", "oklch(from red l c h)")],
  ["subgrid", (p) => p.css("grid-template-columns", "subgrid")],
  ["container-queries", (p) => p.css("container-type", "inline-size")],
  ["has", (p) => p.selector(":has(a)")],
  ["cascade-layers", (p) => p.layers()],
];

export function checkPlatform(probe: Probe): PlatformSupport {
  const missing: string[] = [];
  for (const [name, check] of FEATURES) {
    let ok = false;
    try {
      ok = check(probe);
    } catch {
      // A check that throws counts as missing.
    }
    if (!ok) missing.push(name);
  }
  return { supported: missing.length === 0, missing };
}

const browser: Probe = {
  css: (property, value) => typeof CSS !== "undefined" && CSS.supports(property, value),
  selector: (selector) => typeof CSS !== "undefined" && CSS.supports(`selector(${selector})`),
  popover: () => typeof HTMLElement !== "undefined" && typeof HTMLElement.prototype.showPopover === "function",
  layers: () => typeof CSSLayerBlockRule !== "undefined",
};

let cached: PlatformSupport | undefined;

/**
 * Reports which features the elements need that this engine lacks. Exact
 * syntax and API checks, run once; later calls return the same result. Elements
 * never call it; an app calls it at start-up to log or show its own message.
 */
export function platformSupport(): PlatformSupport {
  cached ??= checkPlatform(browser);
  return cached;
}
