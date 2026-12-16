import { readFileSync, writeFileSync } from "node:fs";

// Bun's CSS bundler targets old browsers and exposes no setting for that. It
// lowers `:dir(rtl)`, `inset-inline-*` and the logical corner radii into
// `:lang()` lists of right-to-left languages, which would tie mirroring to the
// language instead of the direction. The plugin hides those constructs behind
// names Bun leaves alone, and `restoreDirSelectors` puts them back in the
// emitted stylesheets. Bun emits hidden declarations ahead of the rest of a
// rule, so every property that overlaps them (the physical and shorthand
// offsets and radii) is hidden too, which keeps their order within the rule.
const HIDDEN_SELECTOR = ":aster-keep-dir(";
const HIDDEN_PROPERTY = "--aster-keep-";
const OFFSETS = "inset(?:-(?:block|inline)(?:-start|-end)?)?|top|right|bottom|left";
const RADII = "border-radius|border-(?:top|bottom|start|end)-(?:left|right|start|end)-radius";
const OVERLAPPING = new RegExp(`(?<=[{;(\\s])(${OFFSETS}|${RADII})(?=\\s*:)`, "g");

export const keepDirSelectors: Bun.BunPlugin = {
  name: "aster-keep-dir-selectors",
  setup(build) {
    build.onLoad({ filter: /\.css$/ }, ({ path }) => ({
      contents: readFileSync(path, "utf8").replaceAll(":dir(", HIDDEN_SELECTOR).replace(OVERLAPPING, `${HIDDEN_PROPERTY}$1`),
      loader: "css",
    }));
  },
};

/** Put the hidden selectors and properties back in one stylesheet's text. */
export function restoreDirSelectorsInCss(css: string): string {
  return css.replaceAll(HIDDEN_SELECTOR, ":dir(").replaceAll(HIDDEN_PROPERTY, "");
}

/** Rewrite the stylesheets of a finished build. */
export function restoreDirSelectors(outputs: readonly Bun.BuildArtifact[]): void {
  for (const output of outputs) {
    if (!output.path.endsWith(".css")) continue;
    const css = readFileSync(output.path, "utf8");
    if (!css.includes(HIDDEN_SELECTOR) && !css.includes(HIDDEN_PROPERTY)) continue;
    writeFileSync(output.path, restoreDirSelectorsInCss(css));
  }
}
