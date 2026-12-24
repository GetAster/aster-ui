# Installation and distribution

Aster UI is available on npm under the **`@getaster` organization**. The **0.5 release line** is published under the default `latest` tag.

The Aster UI packages are released together at one version and pin each other
exactly. Install them at the same version; mixing versions installs two copies
of the data model and its element registrations.

## Install the npm packages

For the data core and UI controls:

```sh
npm install @getaster/data @getaster/elements
```

Add the optional experimental controls or mock service when needed:

```sh
npm install @getaster/elements-preview
npm install --save-dev @getaster/mock
```

The mock includes the WASM binary and license notices; no Rust compiler is
needed. The mock, examples and charting vendor runtime are separate from the
production controls. See [Get started](getting-started.md) for the shared data
model and a working example.

## Use Aster UI with React

React 19 apps can subscribe to Aster data from their existing React controls,
use typed JSX bindings for Aster controls, or embed a complete Aster workspace.
Install `@getaster/react` at the same version as your other Aster UI packages.
Use `@getaster/react/data` for headless hooks and `@getaster/react` for controls
and workspace integration.

The [React guide](https://github.com/GetAster/aster-ui/tree/main/packages/react)
links to the [Vite starter](https://github.com/GetAster/aster-ui/tree/main/apps/react-starter)
with a mock issue tracker and the
[Next.js starter](https://github.com/GetAster/aster-ui/tree/main/apps/react-next)
with a server-rendered shell and browser-side OData connection.

## Coding agents and editor tooling

`@getaster/elements` ships an agent skill and a
[Custom Elements Manifest](https://github.com/webcomponents/custom-elements-manifest).
Place the skill in your project with:

```sh
npx aster-skill          # or bunx; writes .claude/skills/aster-ui and .agents/skills/aster-ui
npx aster-skill check    # exits 1 when a copy is missing or from another version
```

The skill tells Claude Code, Codex and other agents that read those folders to
build every screen through the data layer, including mockups (use the mock
service until a real one exists), to configure elements through properties, and
to run `aster-lint` and the type checker before handing work back. Run it again
after upgrading, or call it from your project's `postinstall` script as the
[consumer template](https://github.com/GetAster/aster-ui-template) does. A
symbolic link at either location is treated as your own copy and left alone.

`custom-elements.json`, named by the package's `customElements` field, lists
every element with its tag, properties and their types and defaults, methods
and events. Editors, Storybook and other tools that read the manifest use it
to describe the elements; it declares no attributes, because Aster elements
are configured through properties.

## Stylesheets

Import one composed theme entry and then your application CSS:

```css
@import "@getaster/elements/styles/theme-lamplight.css";
```

`theme-lamplight.css` and `theme-harbour.css` each compose `base.css`,
`elements.css` and that identity in order. `theme-lamplight.css` also imports
`fonts.css`, which declares the Bricolage Grotesque and Fraunces Latin faces
shipped with the package and the metric-matched local fallbacks that hold
the layout while they download. Import both composed entries only when the
application lets people switch identity.

### Layer order and import order

Aster's rules live in the cascade layers `aster.identity`, `aster.base`,
`aster.elements` and then your `app` layer, in that order of priority. Every
Aster stylesheet (`base.css`, `elements.css` and the two identities) begins with
the same `@layer aster.identity, aster.base, aster.elements, app;` statement, so
the order is fixed by whichever sheet the page loads first, and importing the
sheets in a different order, or wrapping `base.css` in an `@scope` rule, no
longer changes how a button or field looks. Keep your own rules in the `app`
layer, or unlayered, to win over Aster's.

If you pin an earlier release, `elements.css` didn't declare the order: loaded
before `base.css`, it put `aster.base` above `aster.elements` and base's button
reset stripped the primary button's fill and padding. Put
`@layer aster.identity, aster.base, aster.elements, app;` at the top of a
stylesheet that loads first, or import `base.css` before `elements.css`.

### The mock's WASM file

`@getaster/mock` ships its engine at `wasm/odata_mock.wasm` inside the package
and exports that path, so `import.meta.resolve("@getaster/mock/wasm/odata_mock.wasm")`
finds it in Node.js and Bun. A browser page normally asks for the
document-relative URL `new URL("odata_mock.wasm", document.baseURI)`, which means
the server must serve the installed file beside the page when there is no `<base>` element. For example, a page at `/demo/index.html` requests `/demo/odata_mock.wasm`. For a different location, pass `wasm` bytes, a `URL` or a
URL string to `createMockService`; see the
[mock reference](../reference/#attr:MockServiceOptions.wasm).

A dependency cooldown policy delays new package versions for several days, so
installs resolve the previous release for a while and `npm view` may not list
the newest one. That is the policy doing its job: use the release it allows, or
ask whoever owns the policy whether an exception is warranted. You can also
evaluate the browser distribution built from source.

## Show a loading screen

[See the Aster workspace loading screen](https://ui.getaster.now/showcase/?loading). The `?loading` option keeps it on screen so you can watch the mark build up. Remove the option to open the workspace.

Put the loading message in the initial HTML so it can appear while the browser downloads your application. Load the stylesheet from the page head, before the application module. Both [composed themes](#stylesheets) include the loading styles. For a page with its own styles, serve `@getaster/elements/styles/app-loading.css` as a separate stylesheet.

The message alone is enough. To animate a logo, add an inline SVG and give each moving part a step number, starting at zero.

```html
<div id="app">
  <div class="aster-app-loading" role="status">
    <svg class="aster-app-loading-mark" viewBox="0 0 64 64" aria-hidden="true">
      <rect class="aster-app-loading-part" x="8" y="8" width="48" height="20" rx="4" fill="currentColor"
            style="--aster-app-loading-step:0; --aster-app-loading-from:translate(0,-8px)"/>
      <rect class="aster-app-loading-part" x="8" y="36" width="48" height="20" rx="4" fill="currentColor"
            style="--aster-app-loading-step:1; --aster-app-loading-from:translate(0,8px)"/>
    </svg>
    <p>Loading invoices…</p>
  </div>
</div>
```

A strict Content Security Policy blocks `style` attributes. In that case, set the same two properties in your stylesheet, for example `.aster-app-loading-part:nth-child(2) { --aster-app-loading-step: 1; }`.

When the workspace is ready, replace the contents of the mount point. For example, if `workspace` is your application element, use `document.getElementById("app").replaceChildren(workspace)`. If you use Lit’s `render()`, call `replaceChildren()` with no arguments immediately before the first render. Lit keeps existing children by default.


The screen fills the viewport and waits 250 ms before fading in. A fast start skips it entirely. Keep the message visible throughout the animation and hide the decorative mark from screen readers with `aria-hidden="true"`. With reduced motion, the parts stay still and the whole mark pulses gently.

| Custom property | Default | Effect |
| --- | --- | --- |
| `--aster-app-loading-delay` | `250ms` | Time before the screen fades in. |
| `--aster-app-loading-cycle` | `2.4s` | Length of one build, hold and fade. |
| `--aster-app-loading-stagger` | `120ms` | Delay between consecutive steps. |
| `--aster-app-loading-size` | `72px` | Width of the mark. |
| `--aster-app-loading-step` | `0` | A part's position in the sequence. Set it on the part. |
| `--aster-app-loading-from` | `scale(.85)` | The transform a part enters from. Set it on the part. |
| `--aster-app-loading-min-size` | `100dvh` | Minimum height of the screen. Use `100%` when the mount point already fills the page inside a frame or padding. |

Set the delay, cycle, stagger, size and minimum size on `:root` or on the screen itself.

### Report a failed start

The stylesheet cannot detect a failed download, so put the failure in the markup and switch to it from a small inline script. Add an explanation with the `aster-app-loading-failure` class and a native button with the `aster-app-loading-retry` class after the loading message. Both stay hidden until the screen has the `data-failed` attribute. The loading message is then hidden and the mark stops. A screen without this markup keeps its message, so a host that rewrites the message itself still shows it. The button is native because a failed start may have defined no Aster elements. aster-lint accepts it with this class.

```html
<div class="aster-app-loading" role="status">
  <p>Loading invoices…</p>
  <p class="aster-app-loading-failure">Invoices couldn’t start.</p>
  <button type="button" class="aster-app-loading-retry">Try again</button>
</div>
```

Put the script in the head before your application module. Report only failures that stop the app: your entry module, and your own startup code. Don't listen for every script error or unhandled rejection. A blocked analytics or other optional script would then fail a start that is working. A slow start keeps waiting.

```html
<script>
  {
    const fail = () => {
      const screen = document.querySelector(".aster-app-loading");
      if (!screen || screen.hasAttribute("data-failed")) return;
      screen.setAttribute("data-failed", "");
      screen.querySelector(".aster-app-loading-retry").addEventListener("click", () => location.reload());
    };
    addEventListener("error", (event) => {
      const entry = document.querySelector('script[type="module"][src]');
      if (entry && (event.target === entry || event.filename === entry.src)) fail();
    }, true);
    // Your startup code dispatches this when it cannot finish, for example when the first data request fails.
    addEventListener("app-startup-failed", fail, { once: true });
  }
</script>
```

The example treats the first `<script type="module">` with a `src` as your entry module. If another module script comes first, select the entry by an attribute your build keeps, since some bundlers rewrite the entry tag and drop attributes such as `id`.

### Match the application’s colour scheme

To avoid a light flash before a dark workspace opens, set the scheme in the document head before loading the stylesheet. Use the same storage key you pass to [`followScheme`](../reference/#staticMethod:followScheme). This example uses the default key.

```html
<script>
  {
    let saved;
    try {
      saved = sessionStorage.getItem("aster-ui-scheme");
    } catch {
      // Follow the system when storage is unavailable.
    }
    const dark = matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.dataset.scheme =
      saved === "light" || saved === "dark" ? saved : (dark ? "dark" : "light");
  }
</script>
```

If your app lets people choose a theme, set `data-identity` on the same element before the stylesheet loads. Call `followScheme()` when the app starts to keep following system changes.

## Build the browser distribution

Follow [Run it locally](getting-started.md#run-it-locally) to clone the repository
and install its development dependencies.

`bun run site` builds the library beside the demo, in `dist-local/lib/`:

| File | What |
|---|---|
| `aster-ui.js` | The data layer and every element, with lit-html and signals inside: one ES module, no dependencies. |
| `aster-ui.d.ts` | Its types. They name `lit-html` and `@preact/signals-core` for template and signal types, so a TypeScript project installs those two as type dependencies. |
| `aster-ui.css` | The elements' styles. A theme goes before it. |
| `fonts.css`, `fonts/` | Optional Lamplight typefaces and their licence notices. Keep the folder beside the stylesheet. |
| `themes/lamplight.css`, `themes/harbour.css` | The two themes. |
| `aster-ui-preview.js`, `aster-ui-preview.css` | Optional experimental controls; imported separately from the stable module. |
| `aster-ui-mock.js`, `odata_mock.wasm` | The OData mock (aster-odata in WebAssembly), for trying the library without a server. |
| `asset-manifest.json` | The scripts, styles and fonts above with their sizes and hashes. |

## Serve the application

Open the Network panel in your browser and load the application with the cache disabled. Sort by transferred size. If you see `odata_mock.wasm` on a screen that uses your own API, check whether the application still starts the development mock.

- Serve JavaScript, CSS, HTML, JSON and WebAssembly with Brotli compression for browsers that accept it. Offer gzip as a fallback. A CDN can do this at the edge. If you serve precompressed files yourself, negotiate with `Accept-Encoding`, set `Content-Encoding` to `br` or `gzip` and send `Vary: Accept-Encoding`. Keep the original media type, including `application/wasm` for WebAssembly.
- Keep WOFF2 fonts as separate files. They are already compressed. Embedding them as Base64 makes the browser download them every time the stylesheet changes, even if the current theme never uses them. Check the built CSS for `data:font/` URLs.
- Give files with a content hash in the URL `Cache-Control: public, max-age=31536000, immutable`. For the HTML, asset manifest and files you replace at the same URL, such as `lib/aster-ui.js`, use `Cache-Control: no-cache` with an `ETag` so the browser can check for updates without downloading unchanged files again.

Enable the cache and revisit the application in a new tab. Unchanged fingerprinted files should come from the browser cache. A `304 Not Modified` response saves the download but still takes a round trip.

## Precache the distribution

`asset-manifest.json` lists every script, style and font in the directory, so
a service worker can precache one consistent version:

```json
{
  "version": "0.5.0",
  "files": [
    { "path": "aster-ui.js", "bytes": 412873, "sha256": "9f2c…" },
    { "path": "odata_mock.wasm", "bytes": 5214387, "sha256": "41ab…", "optional": true }
  ]
}
```

`version` is the version of the `@getaster` packages the files were built
from. `path` is relative to the manifest. `sha256` is the lowercase hex digest
of the file, and `bytes` is its size. Files marked `optional` are the mock's
WebAssembly module, which production applications leave out. Declarations
(`.d.ts`) and the demo's JSON data are not listed.

Fetch the manifest first, then fetch each listed file and compare its hash
before adding it to the cache. When `version` changes, replace the whole set.

## In a page, with no build

```html
<link rel="stylesheet" href="lib/fonts.css">
<link rel="stylesheet" href="lib/themes/lamplight.css">
<link rel="stylesheet" href="lib/aster-ui.css">
<div id="out"></div>
<script type="module">
  import { DataContext, fetchTransport, html, render } from "./lib/aster-ui.js";

  const ctx = await DataContext.connect(fetchTransport("https://example.com/odata/"));
  render(html`<aster-grid .ctx=${ctx} .set=${"Projects"} .label=${"Projects"}></aster-grid>`,
    document.querySelector("#out"));
</script>
```

Importing the module defines every element. `html` and `render` are lit-html's,
and `signal`, `computed` and `effect` are the signals the data layer uses:
use these, not separate copies, or changes won't reach the elements.

## Names

Everything the stable data and elements packages export, as in the
[API reference](../reference/), with one exception: both have a `Field`. In
`aster-ui.js`, `Field` is the element (`aster-field`) and the metadata type
is `FieldMeta`.

## The playground

`playground/` on the site runs examples against the mock with the demo's
data: a grid, a form and a picker on the same records; page rules; pickers
with columns and chips. The code can be edited and run again (Ctrl+Enter or
Cmd+Enter).

## Browser requirements

For anchored overlays, use Chromium 129 or later, Safari 26 or later, Firefox
148 or later, or WebKitGTK 2.50 or later. For a desktop or mobile shell, check
its system WebView separately. [Supported platforms](supported-platforms.md)
lists the features behind these versions and how to check a browser with
`platformSupport()`.

## Keep development assets optional

The stable browser module contains the data layer and stable controls. It does
not include the mock engine, preview components, showcase fixtures or the ECharts
runtime. Load the mock only during development, and import preview components
explicitly when accepting their experimental contracts. A vendor adapter does not
load the vendor library; the application supplies that runtime. See
[connected charts](connected-charts.md) for the complete ECharts integration.

The `lib/demo/` files are showcase fixtures, not application data or a required
production download. A real application connects its own transport. The bundled
browser entry registers all stable elements. Developers working inside the
repository can select workspace imports in their own build; the supported
standalone evaluation path today is the generated browser distribution. Measure
the output used by your application when setting a download budget.

For unreleased integration checks, see [test a consumer with local packages](local-consumer.md).
