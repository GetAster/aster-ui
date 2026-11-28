# Title bar

`TitleBar` from `@getaster/elements-preview` is the title bar for a frameless
window or an installed app that draws its own. It lays out a leading View, a
centred title and trailing actions, marks the parts of the bar that drag the
window, and reports its height so dialogs, windows and toasts stay below it.
Load an Aster theme and the title bar stylesheet. Set the element's JavaScript
properties as shown below.

```ts
import { html } from "lit-html";
import { TitleBar } from "@getaster/elements-preview";
import "@getaster/elements-preview/styles/title-bar.css";

const bar = document.createElement(TitleBar.tag) as TitleBar;
bar.title = "Invoices";
bar.content = html`<aster-button .label=${"Menu"} .labelled=${false} .icon=${menuIcon}></aster-button>`;
bar.actions = html`<aster-button .label=${"Search"} .labelled=${false} .icon=${searchIcon}></aster-button>`;
document.body.prepend(bar);
```

| Property | Meaning |
|---|---|
| `title` | The centred title. It also names the bar for assistive technology. |
| `content` | A View shown at the start, such as a menu button or a back button. |
| `actions` | A View shown at the end, such as toolbar buttons. |
| `chrome` | `{ title?: boolean }`. Presentational chrome; omitted fields keep their defaults. |
| `showTitle` | Sugar for `chrome.title`. Default `true`. A hidden title still names the bar. |

[Try the title bar](../playground/title-bar.html).

## Drag regions

The bar's background and its title carry `data-tauri-drag-region`, `app-region:
drag` and `-webkit-app-region: drag`. Tauri applies
[`data-tauri-drag-region`](https://v2.tauri.app/learn/window-customization/)
only to the element that carries it, so the attribute is never placed on the
bar itself or on the groups that hold `content` and `actions`. Buttons, links,
inputs, anything with a `tabindex` and the common ARIA widget roles inside
those groups get `app-region: no-drag`, and gaps and plain text in them fall
through to the drag region beneath. The `app-region` properties drag a
[Window Controls Overlay](https://developer.mozilla.org/docs/Web/API/Window_Controls_Overlay_API)
window in an installed app.

The bar draws no minimise, maximise or close buttons. Native window controls
and the permissions that let the page drag the window belong to the host
application.

## Reserved space

A host that draws controls over the page, such as the macOS traffic lights,
tells the bar how much room to leave. Set the properties on the bar or an
ancestor; both default to `0px`.

```css
aster-title-bar {
  --aster-title-bar-inset-start: 72px;
  --aster-title-bar-inset-end: 0px;
}
```

The properties are logical: start is the left edge in a left-to-right page.

## Window Controls Overlay

While `navigator.windowControlsOverlay.visible` is true the bar is fixed to
`env(titlebar-area-x)`, `env(titlebar-area-y)`, `env(titlebar-area-width)` and
`env(titlebar-area-height)`. The bar updates on the overlay's `geometrychange`
event. Those values reset when the overlay is hidden, so the bar returns to
normal flow.

## Top inset

A bar that is `position: fixed` or `sticky` with a `top` offset publishes its
bottom edge, in viewport pixels, as `--aster-measured-title-bar`.
The edge already includes any safe area above the bar, so `--aster-inset-top`
is the larger of the two, and dialogs, windows, menus and toasts clear the bar
(see [viewport insets](elements.md)). The bar is
sticky at the top by default. Set `position: static` for a bar that scrolls
away with the page; it publishes nothing. The bar re-measures when it resizes,
when the window resizes and on `geometrychange`, and removes the value when it
leaves the document.

A host that sets `--aster-host-inset-top` replaces the computed edge.

## YAML composition

Register `compositeElement(TitleBar)` in the host registry. Its props are
`title` (string), `content` and `actions` (Views, bound from the app's model)
and `chrome` (`{ title: boolean }`); unknown properties and wrong types are
rejected with the file, line and column of the YAML.

```yaml
children:
  titleBar:
    type: TitleBar
    props:
      title: Invoices
      chrome: { title: true }
```
