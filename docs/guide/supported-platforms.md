# Supported platforms

Use this page to choose the browser versions your application supports and to
check a browser at start-up. For a desktop or mobile shell such as
[Tauri](https://tauri.app/), the engine is the system WebView of each target
operating system, so check that WebView as well as the browser versions below.

Selects, pickers, date calendars and menus opened from a control are placed
against it and flipped at the viewport edge by
[CSS anchor positioning](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_anchor_positioning),
and opened with the Popover API. Themes derive their colours with relative
colour syntax (`oklch(from …)`), and layouts use subgrid, container queries,
`:has()` and cascade layers.

## Minimum versions

| Browser or WebView | Minimum |
|---|---|
| Chrome, Edge, WebView2 (Windows), Android WebView | Chromium [129](https://developer.chrome.com/blog/anchor-syntax-changes) |
| Safari | [26](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/) |
| Firefox | [148](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/148) |
| WebKitGTK (Linux WebViews) | 2.50 |

These are the minimum versions for the overlay placement described here.
Firefox enabled anchor positioning in 147, and 148 keeps an anchored overlay
inside the viewport.

When an engine supports popovers but lacks CSS anchor positioning, an anchored
popover opens at its static position. It cannot size itself to its control or
flip at the viewport edge.

## Overlays in macOS 15 WebViews

A WKWebView on macOS 15 (Sequoia) uses the WebKit that shipped with the
system, which has no anchor positioning. In that WebView, a select can open
below its field at its static position, and a menu can overlap its trigger.
Installing a newer Safari does not change the system WebView an application
uses, including a Tauri application.

## Animations, panel corners and text area sizing

Aster UI uses these features where the engine has them:

- View transitions cross-fade a change of view.
- `@starting-style` animates an element as it appears.
- `corner-shape` gives panels their shaped corners; without it they are round.
- Where `field-sizing` is available, a text area grows with its content up to
  its maximum height.

## Right-to-left pages bundled with Bun

Aster mirrors its controls by the direction of the page or container, set with
`dir`. Bun's CSS bundler rewrites direction selectors, `inset-inline-*` and the
logical corner radii into a list of right-to-left languages, with no setting to
turn that off. A page with `lang="en" dir="rtl"`, or a container whose `dir`
differs from its language, then mirrors only in part: arrows, sliders, frozen
grid columns and some menus keep the wrong side. A page whose language and
direction agree is unaffected. Changing your own rules to `[dir="rtl"]` does not
correct Aster's.

If your application sets `dir` separately from the language, add this plugin to
its build as `keep-direction.ts`:

```ts
import { readFileSync, writeFileSync } from "node:fs";

// Bun's CSS bundler rewrites :dir(), inset-inline-* and the logical corner radii
// into :lang() lists, so mirroring follows the page's language, not its direction.
// This hides them while Bun bundles and puts them back in the files it writes.
// The physical and shorthand forms are hidden too, so each rule keeps its order.
const SELECTOR = ":aster-keep-dir(";
const PROPERTY = "--aster-keep-";
const OFFSETS = "inset(?:-(?:block|inline)(?:-start|-end)?)?|top|right|bottom|left";
const RADII = "border-radius|border-(?:top|bottom|start|end)-(?:left|right|start|end)-radius";
const DECLARATIONS = new RegExp(`(?<=[{;(\\s])(${OFFSETS}|${RADII})(?=\\s*:)`, "g");

const keepDirection: Bun.BunPlugin = {
  name: "keep-direction",
  setup(build) {
    if (!build.config.outdir) throw new Error("keep-direction needs outdir: it corrects the stylesheets Bun writes there");
    build.onLoad({ filter: /\.css$/ }, ({ path }) => ({
      contents: readFileSync(path, "utf8").replaceAll(":dir(", SELECTOR).replace(DECLARATIONS, `${PROPERTY}$1`),
      loader: "css",
    }));
    build.onEnd(({ outputs }) => {
      for (const { path } of outputs) {
        if (!path.endsWith(".css")) continue;
        writeFileSync(path, readFileSync(path, "utf8").replaceAll(SELECTOR, ":dir(").replaceAll(PROPERTY, ""));
      }
    });
  },
};
export default keepDirection;
```

```ts
import keepDirection from "./keep-direction.ts";

const built = await Bun.build({
  entrypoints: ["./index.html"],
  outdir: "./dist",
  minify: true,
  plugins: [keepDirection],
});
```

It needs `outdir`, because it corrects the stylesheets after Bun writes them. It
covers linked and imported stylesheets, not CSS imported as text. If another
plugin also loads `.css` files, combine the two, since Bun uses the first that
answers. Test the production build with `dir="rtl"` and an English `lang`. Serving
the stylesheets without bundling them also keeps their direction rules.

With Bun 1.4.4, the plugin does not work in the development server
(`Bun.serve` with `development: true` and imported HTML files). Listed under
`[serve.static]` in `bunfig.toml`, it stops the page from loading with
"keep-direction needs outdir". Leave it out there, and expect the development
page to mirror only in part when `dir` and the language disagree. To check
right-to-left layout while developing, run the build above and serve the files
in `./dist`.

### Element lists in your own rules

In a stylesheet you bundle with Bun, write `.report th, .report td` rather than
`.report :is(th, td)`. Bun 1.4.4 adds a `:-webkit-any()` copy of each `:is()`
list. Chrome and Safari count that copy as a class, so a list of element names
alone becomes stronger in the bundle and can override a rule that was written to
beat it. Aster's stylesheets need no change or plugin for this from 0.8.55.

## Tested platforms

In a 1280 × 820 viewport on 25 November 2026, the overlay placement checks
passed in Playwright's Chromium 156, Firefox 157 and WebKit 27.2. The checks
open a select, picker, menu and date calendar in the bottom-right corner of the
viewport; each overlay opened above its control and stayed inside the
viewport.

The same checks passed on these Linux distributions with their own
`webkit2gtk-4.1` packages, under Xvfb:

| Distribution | WebKitGTK |
|---|---|
| Ubuntu 22.04 | 2.50.4 |
| Ubuntu 24.04 | 2.52.6 |
| Debian 12 | 2.50.6 |
| Debian 13 | 2.54.3 |
| Fedora 42 | 2.52.3 |
| Fedora 43 | 2.54.2 |

## Checking the browser at start-up

Optional: call `platformSupport()` in the browser when your application starts
to log missing features or show your own message. It checks the required CSS
syntax and browser APIs on the first call and reuses that result. It reports
whether each feature is available; test overlay placement in the WebViews your
application uses.

```ts
import { platformSupport } from "@getaster/elements";

const { supported, missing } = platformSupport();
if (!supported) console.warn(`This browser lacks: ${missing.join(", ")}`);
```

The [`platformSupport` reference](../reference/#staticMethod:platformSupport)
lists the feature names.

## Where to go next

[Install the packages](library.md), then follow
[getting started](getting-started.md). The [themes guide](themes.md) explains
the colour tokens that relative colour syntax derives.
