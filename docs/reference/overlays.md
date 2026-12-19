# Menus, windows, dialogs, tabs, toasts, tooltips and buttons

The elements for things that float above the page, switch it, or answer a
person's action:

| Element | Class | For |
|---|---|---|
| `aster-menu` | [[class:Menu]] | A context menu at a point, or a menu under a button, with check, radio, group and submenu items. |
| `aster-window` | [[class:Window]] | A non-modal, movable, resizable window beside the page, such as a debug or help panel. |
| `aster-dialog` | [[class:Dialog]] | A modal dialog that makes the rest of the page inert. |
| `aster-tabs` | [[class:Tabs]] | A tab bar that picks which panel the page shows. |
| `aster-steps` | [[class:Steps]] | The steps of a wizard in order, with the current one and any problems a save found on each. |
| `aster-toaster` | [[class:Toaster]] | Short messages after an action or while work runs: variants, update in place, progress, a small stack. |
| (function) | [[staticMethod:announce]] | Telling screen readers about a result, with nothing on screen. |
| `aster-tooltip` | [[class:Tooltip]] | A short hint for one control or value that hover, keyboard focus and touch all reach. |
| `aster-button` | [[class:Button]] | A button with busy, confirmation and "can't act now" states that never change its width. |

Tabs and the button aren't overlays; they are here because the page drives them
the same way as the others: it holds the state and the element reports what the
person did.

### How the overlays are placed

Menus, windows and the pickers' lists (see [[group:fields]]) are popovers: they
live in the browser's top layer (the Popover API), so no scroll container, clipped
section or `overflow: hidden` ancestor can cut them off. They are `popover="manual"`.
The owner decides when each closes: a press outside, focus leaving, Escape or a
choice. An automatic popover opened from a `contextmenu` event can be dismissed
by the pointer-up of the same click in some engines, which is why they are manual.

Where a popover goes is decided by CSS anchor positioning, not measured in
JavaScript:

- The anchor element gets `anchor-name: --<id>` and the popover gets
  `position-anchor: --<id>`. JavaScript only names the anchor, and opens or closes
  the popover to match.
- The `.aster-popover` styles put the popover below its anchor and let it extend
  to the right (`position-area: bottom span-right`), with fallbacks that flip it
  above, to the left, or both when there is no room.
- A menu opened at a point ([[method:Menu.openAt]]) isn't anchored: it writes only
  the point, as `--menu-x` and `--menu-y`. A menu opened against an element
  ([[method:Menu.openFrom]]) is anchored, and so is every submenu (to the right of
  its item, flipping to the left).
- A window isn't anchored after it opens, because the person moves it: its place
  is `--window-x` and `--window-y`, written by JavaScript, and clamped to the
  viewport with an 8 px margin.

The helpers that do this (`anchorStyle`, `placeStyle` and `openWhen`) are internal
to the package and aren't exported. The page uses the elements, not the helpers.
The elements need a browser with the Popover API and CSS anchor positioning; there
is no fallback placement.

### Who holds the state

None of these elements keeps state the page depends on. A menu's items are given
to it each time it opens; the page decides what a choice does. A tab bar's
`value` is the page's, and the bar only fires `change`. A dialog and a window
report closing with a `close` event, and the page decides what that means. A
toaster shows what it is told. This keeps one source of truth: the page's own
signals.

All the elements fire their events with `bubbles: true`. Use a window's
`beforeClose` guard to prevent closing; cancelling event dispatch does not stop it.

### Example

A page with a tab bar, a menu on a button, a modal confirmation and a toast
with Undo.

```ts
import { signal } from "@preact/signals-core";
import { html, render } from "lit-html";
import type { Dialog, Menu, Toaster } from "@getaster/elements";
import "@getaster/elements";

const tab = signal("open");
const busy = signal(false);

const page = () => html`
  <aster-tabs .label=${"Filter tasks"} .controls=${"task-list"}
    .items=${[{ value: "open", label: "Open" }, { value: "done", label: "Done" }]}
    .value=${tab.value} @change=${(e: CustomEvent<string>) => (tab.value = e.detail)}></aster-tabs>
  <div id="task-list" role="tabpanel" aria-label="Tasks">Tasks that are ${tab.value}</div>

  <aster-button .label=${"Actions"} .variant=${"secondary"}
    @click=${(e: MouseEvent) => openMenu(e.currentTarget as HTMLElement)}></aster-button>
  <aster-button .label=${"Archive"} .busyLabel=${"Archiving…"} .busy=${busy} .variant=${"primary"}
    @click=${() => void archive()}></aster-button>

  <aster-menu></aster-menu>
  <aster-dialog .labelledBy=${"confirm-title"}
    .content=${html`<h2 id="confirm-title">Archive this project?</h2>
      <button type="button" @click=${() => document.querySelector<Dialog>("aster-dialog")!.close()}>Cancel</button>`}></aster-dialog>
  <aster-toaster></aster-toaster>`;

render(page(), document.body);

function openMenu(anchor: HTMLElement): void {
  document.querySelector<Menu>("aster-menu")!.openFrom(anchor, [
    { label: "Rename", run: () => console.log("rename") },
    { kind: "separator" },
    { label: "Delete", disabled: "Only the owner can delete.", run: () => {} },
  ], "Project actions");
}

async function archive(): Promise<void> {
  busy.value = true;
  await new Promise((r) => setTimeout(r, 500));
  busy.value = false;
  document.querySelector<Toaster>("aster-toaster")!.show("Archived", {
    label: "Undo",
    run: () => console.log("undone"),
  });
}
```

### Limits

- Menus, windows and dialogs need Popover API, `<dialog>` and CSS anchor
  positioning support from the browser, and have no fallbacks.
- One menu element holds one open menu. Opening it again replaces the menu that
  was open; [[method:Menu.replaceItems]] changes its items in place.
- A menu never extends past the viewport. One opened from an element opens on
  the side with more room, and a menu taller than its space scrolls, including
  after [[method:Menu.replaceItems]] adds items while it is showing.
- A toaster shows up to [[attr:Toaster.maxVisible]] toasts and queues the rest. A
  toast that times out does so after a fixed time (see [[class:Toaster]]). Don't put
  anything the person must read or act on only in a toast; an error toast stays.
- Button names, key help and announcements are in English.

## class:Menu

Tag: `aster-menu`. Put one in the page, empty, and call [[method:Menu.openAt]] or
[[method:Menu.openFrom]] with the items each time. It draws nothing while closed
and has no events: a choice calls the item's own `run`.

Everything about a menu opens with the first item focused, and follows the
WAI-ARIA menu pattern. Items are `role="menuitem"`, `menuitemcheckbox` or
`menuitemradio` buttons in a `role="menu"` that is named by the `label` given on
opening. A submenu's label is its parent item's.

| Key or pointer | Effect |
|---|---|
| Down and Up | Move to the next and previous item, wrapping. |
| Home and End | Go to the first and last item. |
| A printable character | Moves to the next item whose label starts with it, wrapping. One character only; there is no typed buffer. |
| Right, Enter or Space on a submenu item | Opens the submenu and focuses its first item. |
| Enter or Space on another item | Chooses it. Right does nothing on an item that isn't a submenu. |
| Left | Closes the submenu and returns to its parent item. At the top level it does nothing. |
| Escape | Closes one level; at the top level, closes the menu. The key doesn't reach the page, so it won't also close a dialog or window beneath. |
| Tab | Closes the menu. |
| Click on an item | Chooses it. |
| Pointing at an item | Focuses it. On a submenu item, opens the submenu beside it; on another item, closes submenus deeper than it. |
| A press outside, or focus leaving | Closes the whole menu. |

Choosing an action closes the menu and then calls `run`. Choosing a `check` or
`radio` item calls `run` and leaves the menu open, with the mark changed in
place. The items you passed aren't changed, and the marks are forgotten when the
menu next opens, so the page keeps the real state and passes it as `checked` the
next time. Choosing a radio item clears the other radio items in the same list (the same
group, submenu or top level). A disabled action stays focusable, has `aria-disabled` and shows its reason as
its `title`, and does nothing when chosen.

When the menu closes, focus returns to the `opener` it was given, unless the
person has already moved focus somewhere else on purpose.

```ts
const menu = document.querySelector<Menu>("aster-menu")!;
menu.openAt({ x: 320, y: 180 }, [
  { label: "Open", run: () => console.log("open") },
  { kind: "check", label: "Pinned", checked: true, run: () => console.log("toggle pin") },
  { kind: "submenu", label: "Move to", items: [{ label: "Archive", run: () => console.log("archive") }] },
], "Project actions", document.activeElement as HTMLElement);
```

## method:Menu.openAt

Opens the menu at a point, as for a right-click.

- `point`: `{ x, y }` in viewport pixels, such as a mouse event's `clientX` and
  `clientY`. A [[object:RowMenuDetail]] fits. The menu's top-left corner goes
  there, pulled back if needed to stay 8 px inside the right and bottom edges.
- `items`: the menu's [[type:MenuItem]]s.
- `label`: the menu's accessible name.
- `opener`: the element to give focus back to on close, or `null` to leave focus
  where it is.

Returns nothing. The first item is focused once the menu has opened. If a menu is
already open it is replaced.

## method:Menu.openFrom

Opens the menu against an element, below it and flipping at the viewport's edges.

- `anchor`: the element to open under, such as the button that was pressed. It
  gets an `anchor-name` style, which stays on it.
- `items`: the menu's [[type:MenuItem]]s.
- `label`: the menu's accessible name.
- `opener`: the element to give focus back to on close. Default `anchor`.

Returns nothing. If a menu is already open it is replaced.

## method:Menu.replaceItems

Replaces the items of the open menu without reopening it, for a menu whose
items arrive after it opens.

- `items`: the new [[type:MenuItem]]s.
- `label`: the menu's new accessible name. Default: the current one.

Focus stays on the item that had it if the same item object is among the new
items, even at a different position. Otherwise focus moves to the menu itself,
from where Down, Up, Home and End reach the items. A submenu stays open while
its item is among the new items. Check and radio marks changed since opening
are kept.

Returns nothing. Does nothing when the menu is closed, so results that arrive
after the person has closed the menu don't reopen it. Calling
[[method:Menu.openAt]] or [[method:Menu.openFrom]] again instead would reopen
the menu with its first item focused, so a person pressing Enter could choose
an item they never moved to.

### Items that load after the menu opens

Open the menu at once with the items you have, a disabled item that says what
is loading, and the items that don't depend on the result. Keep each item that
stays in a constant, so it is the same object in both lists, then replace the
items when the result arrives.

```ts
const menu = document.querySelector<Menu>("aster-menu")!;
const cancel: MenuItem = { label: "Cancel", run: () => {} };
const loading: MenuItem = { label: "Loading sources", run: () => {}, disabled: "Sources are loading" };

menu.openFrom(button, [loading, cancel], "Connect");
const sources = await loadSources();
menu.replaceItems([
  ...sources.map((s): MenuItem => ({ label: s.name, run: () => connect(s) })),
  { kind: "separator" },
  cancel,
]);
```

If the person moved to Cancel while the sources loaded, Cancel stays focused.
If they were on the loading item, focus moves to the menu, and nothing is
chosen until they move to an item.

## attr:Menu.opened

A read-only signal of whether the menu is open: `true` from the moment
[[method:Menu.openAt]] or [[method:Menu.openFrom]] is called until it closes by
any route (a choice, Escape, a press outside, [[method:Menu.close]]). The menu
never writes into its opener; the opener follows the signal. Bind it to a
button's [[attr:Button.expanded]] so a screen reader hears the state.

The signal belongs to the menu, not to an opener. Give each trigger its own
`aster-menu` when it binds `expanded`; a menu shared by several openers would
mark them all expanded.

```ts
import type { Button, Menu } from "@getaster/elements";

const menu = document.querySelector<Menu>("aster-menu")!;
const add = document.querySelector<Button>("#add")!;
add.popup = "menu";
add.disclosure = true;
add.expanded = menu.opened;
add.addEventListener("click", () =>
  menu.openFrom(add.querySelector("button")!, [{ label: "Text field", run: () => console.log("text") }], "Add field"));
```

## method:Menu.close

No parameters. Closes the menu and any open submenus, and returns focus to the
opener as described for [[class:Menu]]. Does nothing when closed. Returns nothing.
Call it when the page moves on while a menu is open, such as when another menu
or a route change takes over.

## type:MenuItem

One entry of a menu: a union of shapes told apart by `kind` (`"check"` and
`"radio"` share one).

| `kind` | Other fields | Behaviour |
|---|---|---|
| none, or `"action"` | `label`, `run`, optional `disabled`, `icon`, `shortcut` | Runs and closes the menu, unless [[attr:Menu.autoDismiss]] is false. `disabled` is a reason, not a flag: set, the item stays focusable with `aria-disabled` and the reason as its `title`, and does nothing. |
| `"check"` | `label`, `checked`, `run`, optional `icon`, `shortcut` | A `menuitemcheckbox`, marked with a check. Runs and leaves the menu open. |
| `"radio"` | `label`, `checked`, `run`, optional `icon`, `shortcut` | A `menuitemradio`, marked with a dot. Choosing one marks it and clears the other radios in the same list. |
| `"submenu"` | `label`, `items`, optional `icon`, `shortcut` | Opens a menu beside the item. Has `aria-haspopup="menu"` and `aria-expanded`. |
| `"group"` | `label`, `items` | A heading and a `role="group"` around its items. Not focusable itself. Its items count in the keyboard order with their neighbours. |
| `"separator"` | none | A rule. Not focusable. |

`run` takes no arguments and returns nothing. A check or radio's `checked` is
read when the menu opens; the mark then follows the person's choices in place
until it closes.

`icon` is a [[type:View]] drawn before the label and hidden from assistive
technology. When any item in a level has one, every item reserves the icon
cell so labels line up; [[attr:Menu.showIcons]] removes the cell. `shortcut` is
a human hint such as `"Ctrl+R"` or `"⌘K"`; it is drawn on the trailing edge and
[[attr:Menu.showShortcuts]] hides it. When the text is a shortcut
`aria-keyshortcuts` can carry, the item also gets the attribute in its
standard spelling (`Control+R`, `Meta+K`); symbols, modifier names and key
names it cannot express are drawn but not announced as a shortcut. `Left` and
`Right` (or `ArrowLeft` and `ArrowRight`) name the physical arrow keys.
`ArrowStart` and `ArrowEnd` follow the reading direction at the menu: in a
right-to-left page `ArrowStart` is the Right key. A bare `End` stays the End
key; the logical names always carry `Arrow`.

```ts
const items: MenuItem[] = [
  { label: "Rename", run: () => rename() },
  { label: "Delete", disabled: "Archived projects can't be deleted.", run: () => {} },
  { kind: "separator" },
  { kind: "group", label: "Sort by", items: [
    { kind: "radio", label: "Name", checked: true, run: () => sortBy("name") },
    { kind: "radio", label: "Date", checked: false, run: () => sortBy("date") },
  ] },
];
declare function rename(): void;
declare function sortBy(field: string): void;
```

## attr:Menu.showIcons

Whether items with an `icon` draw it. Default `true`. With no icons in the
menu, nothing changes. Set `false` to remove the icon cell entirely; labels
close up. An icon is decorative, so the item's label is still its accessible
name. Reactive: applies to the next render of an open menu.

## attr:Menu.showShortcuts

Whether items with a `shortcut` show the hint. Default `true`. Set `false` to
remove both the visible hint and the matching `aria-keyshortcuts` attribute.
Reactive.

## attr:Menu.submenuDirection

Where a submenu opens relative to its item: `"auto"` (default) lets CSS
position it at the inline end and flip to the start when there is no room;
`"end"` fixes it at the inline end; `"start"` fixes it at the inline start.
The vertical flip at the viewport's edges still applies. A fixed side does not
wrap, so choose it when the menu's place on the page is known. Reactive.

## attr:Menu.autoDismiss

Whether choosing an action or link closes the menu. Default `true`. With
`false` the action still runs, the menu stays open and focus stays on its
item. Check and radio items always stay open so several can be changed;
Escape, Tab, a press outside and focus leaving always close the menu
regardless. Reactive.

## attr:Menu.emptyMessage

Text drawn when a menu has nothing to choose, such as when its item list
filters to nothing. Default `""`: nothing is drawn. The empty surface is not a
`role="menu"` (a menu must own items); it is a focusable panel that reads the
message and keeps Escape working. Reactive.

## class:Window

Tag: `aster-window`. Set `heading` and `content`, then call
[[method:Window.show]], [[method:Window.close]] or [[method:Window.toggle]]. It
draws nothing while closed.

The window is a `role="dialog"` named by its heading, in the top layer. The page
stays usable and isn't made inert unless [[attr:Window.modal]] is true, in which
case a native modal `<dialog>` wraps the window and supplies inertness and focus
containment. The first time it opens it sits beside its opener, above it, or
below when there isn't room (centred if there is no opener, or when
[[attr:Window.autoCenter]] is set); after that it opens where it was left.
Opening focuses the window itself, not a control in it.

[[attr:Window.chrome]] chooses which parts are drawn: the title bar, heading,
Close, Minimize, Maximize, resizer, footer and status bar. Every part keeps its
old default, so an unconfigured window draws exactly what it did before;
`footer` and `status` are content set on the window, and each turns its region
on. Move and resize are in the title bar, so hiding the header removes their
keyboard controls; [[attr:Window.showResizer]] false also turns off pointer
resizing. Minimize and Maximize remain managed-window chrome unless a chrome
switch says otherwise.

`chrome.fold` adds a Collapse/Expand control that folds the window to its title
bar, as a section folds. Folded, the content stays mounted but hidden, the
window can't be resized and still moves, and it unfolds to the size it had.
[[attr:Window.folded]] sets the same state from the host, with or without the
control, and the fold is part of the window's [[object:WindowPlacement]].

By default content exists only while open. Set `preserveContent = true` to keep
its DOM between openings, including native input values and borrowed child models.
Minimize always preserves content. The host owns models and explicitly releases
its acquisitions when disposing the page.

| Input | Effect |
|---|---|
| Drag the title bar | Moves the window. Presses on its buttons don't start a drag. |
| Move button, then arrow keys or a direction in the panel | Moves it 16 px a press, 64 with Shift on the keyboard, the way the arrow points on screen, in either reading direction. |
| Drag the bottom-right corner | Resizes it (CSS `resize: both`), from 340 by 420 px, down to 240 by 160. |
| Resize button, then arrow keys or a size adjustment in the panel | Resizes it 16 px a press, 64 with Shift on the keyboard, within CSS minimum and viewport limits. |
| Managed Minimize / Maximize / Restore | Hides without losing content, fills the viewport, or restores normal bounds. |
| Escape inside it, or the Close button | Requests guarded close, returns focus to the opener on success, and fires `close`. Nested pickers consume their own Escape first. |

Selecting **Move** or **Resize** outlines the focused button and opens an
anchored panel with instructions and tap controls. Press Escape to close
the panel before closing the window. Tabbing away or
clicking or tapping outside also dismisses it.

Horizontal positions count from the inline-start edge of the viewport: the left
edge in a left-to-right page and the right edge in a right-to-left one. A saved
`x` of 40 therefore sits 40 px from the left in LTR and 40 px from the right in
RTL, so the same saved layout reopens mirrored when the page's `dir` changes, and
a window that is open moves to the mirrored side when `dir` changes, without
remounting. Existing saved values need no migration; in a left-to-right page
nothing changes. Dragging and the arrow keys move the window on screen
regardless of direction. Anchors use the same logical sides (`start` and `end`),
and `y` still counts from the top.

Moving and viewport changes keep it reachable with an 8 px margin. CSS limits
size to the viewport, including viewports smaller than the desktop minimum.

A window can be anchored to the edges of its area: its parent with
[[attr:Window.keepInParentRect]], otherwise the viewport. An anchored window
keeps to those edges, flush or at an inset, when the area resizes, so a minimap
parked in a chart's top-right corner keeps to that corner as the chart widens.
Set the anchor in an [[object:WindowPlacement]], or let people make it: with
[[attr:Window.snapDistance]], a window dragged or moved near an edge snaps flush
against it and anchors there. Inside its parent, a window placed anywhere else
anchors to the parent's start edges at its current distance, so it moves with
the parent; in the viewport, it is free.

```ts
minimap.keepInParentRect = true;
minimap.snapDistance = 24;
minimap.initialPlacement = { state: "normal", anchor: { x: "end", y: "start" } };
```

Size the chrome of one window with the window
component variables ([[constant:COMPONENT_VARS]]) on the element: the
title bar's height, heading size and button size, the side inset shared by
the title and body, and the body's own padding. The body's side padding
follows the inset unless you set it, such as `0` for a map or canvas that
runs to the window's edges. A
small tool window, for example:

```css
aster-window.minimap {
  --aster-window-header-height: 30px;
  --aster-window-title-size: 12.5px;
  --aster-window-control-size: 22px;
  --aster-window-inset: 8px;
  --aster-window-body-padding-block: 6px;
  --aster-window-body-padding-inline: 0;
}
```

On a coarse pointer the title bar buttons stay 44 px, so they remain easy to
tap.

```ts
const win = document.querySelector<Window>("aster-window")!;
win.heading = "Help";
win.content = html`<p>Keyboard shortcuts…</p>`;
helpButton.addEventListener("click", () => win.toggle(helpButton));
declare const helpButton: HTMLElement;
```

## method:Window.show

Opens the window and focuses it.

- `opener`: the element it opens beside the first time, and the element focus
  returns to on close. Default: the focused element at the time of the call.

If the window is already open, it only focuses it (and keeps its place). Returns
nothing. The window is placed on the next animation frame, so it isn't at its
final place the instant the call returns.

## method:Window.close

No parameters. Returns `Promise<boolean>`, true when closed. Runs `beforeClose`
when configured; false or rejection keeps the window open. Concurrent requests
share one decision. Rejection fires `closeerror` with the error as detail.
Without `beforeClose`, a window whose own forms hold unsaved edits asks first
(see [[attr:Window.unsaved]]) and resolves false.
On success, hides the window, returns focus to its opener and fires `close`.
Content is removed unless `preserveContent` is true. Already closed resolves true.

## method:Window.toggle

Requests close if visible, otherwise opens it or restores it from minimized.

- `opener`: as for [[method:Window.show]]. Passed through only when it opens.
  Default: the focused element.

Returns nothing.

## attr:Window.density

This container's own density, as `"dense"`, `"standard"`, `"comfortable"` or
`"consumer"` (`"compact"` still means `"dense"`). It reflects to
`data-density` on the host, so everything inside follows it until a nearer
scope sets another. `undefined`, the default, inherits. It never changes the
saved workspace preference. Any other value throws a `RangeError`; YAML
composition rejects it with the same list of choices.

```ts
window.density = "comfortable";
```

## attr:Window.heading

The window's title, shown in its title bar and used to name the window and its
Move and Close buttons ("Move Help", "Close Help"). Default `""`. Reactive.

## attr:Window.content

The window's body, a [[type:View]]. Default `nothing`. Rendered while open, or
retained after its first opening when `preserveContent` is true. Reactive.

## attr:Window.open

Whether the window is open. Read-only: there is no setter, so open and close it
with the methods. Reactive. Opening and closing by the person, with the Close
button or Escape, changes it too.

## event:Window.close

Fires whenever the window closes, by [[method:Window.close]], Escape, the Close
button or [[method:Window.toggle]]. No `detail`. It bubbles. By the time it
fires, [[attr:Window.open]] is `false` and focus has gone back to the opener.

## attr:Window.managed

Boolean, default false. Shows Minimize and Maximize/Restore actions. The host
must provide a task-list action to reopen minimized windows.

## attr:Window.preserveContent

Boolean, default false. Retains mounted content after close. Minimize always
retains it. The host still owns model disposal and removal of the window element.

## attr:Window.state

Read-only reactive `"normal" | "maximized" | "minimized"`. Minimized windows
remain `open` but are not visible or focusable.

## attr:Window.active

Read-only reactive boolean. `Workspace` coordinates active chrome across windows.

## attr:Window.closing

Read-only reactive boolean while an asynchronous close guard is pending.

## attr:Window.beforeClose

Optional `() => boolean | Promise<boolean>`. Return true to close, false to keep
editing. A rejection emits `closeerror` and keeps content. The application owns
confirmation UI, saving and error messages. Disconnection invalidates decisions.

## attr:Window.unsaved

`"ask"` (default) or `"allow"`. With `"ask"` and no [[attr:Window.beforeClose]],
closing a window while an `aster-form` in its own content has unsaved edits
shows a question in the window's footer, in place of the footer: **Keep
editing** (focused) and **Discard changes**. Keep editing, or Escape, puts
focus back where it was with the values unchanged. Discard changes reverts
those forms' models, then closes. While a form is saving, the question says so
and offers no discard; it goes once the save succeeds. A form in a dialog or
window nested inside belongs to that one. A clean, reverted or saved form
closes without asking.
Use `"allow"` when the application keeps drafts across reopening, and
`beforeClose` for its own confirmation, which replaces this question. Reactive.

## object:WindowChrome

The plain-data chrome object behind [[attr:Window.chrome]]. Every field is
optional, and an omitted field keeps its default.

| Field | Default | Effect |
|---|---|---|
| `header` | `true` | Draw the title bar: heading, Move, window controls. Without it the window has no bar and no pointer drag. |
| `title` | `true` | Draw the heading as visible text. A hidden heading still names the dialog and its controls. |
| `close` | `true` | Draw the Close button. Escape still closes when [[attr:Window.dismissOnEscape]] permits it. |
| `minimize` | managed | Draw the Minimize button. An unmanaged window shows none unless this is `true`. |
| `maximize` | managed | Draw the Maximize/Restore button, with the same default. |
| `resizer` | `true` | Allow pointer resizing from the corner and draw the keyboard Resize control. |
| `fold` | `false` | Draw the Collapse/Expand control that folds the window to its title bar. |
| `footer` | `false` | Draw the footer region filled by [[attr:Window.footer]]. Setting `footer` turns it on. |
| `statusBar` | `false` | Draw the status region filled by [[attr:Window.status]]. Setting `status` turns it on. |

Because it is plain data, the YAML composition catalog accepts the same shape:
`chrome: { header: false, close: false, footer: true }`.

## attr:Window.chrome

Which parts of the window's chrome it draws. Default `{}`. See
[[object:WindowChrome]] for the fields and defaults. Reactive: assign a new
object; the stored object is a copy, so mutate by replacing it.

## attr:Window.showHeader

Sugar for `chrome.header`. Default `true`.

## attr:Window.showTitle

Sugar for `chrome.title`. Default `true`. `false` keeps the heading in the
accessibility tree, so the dialog is still named, but takes it out of view.

## attr:Window.showCloseButton

Sugar for `chrome.close`. Default `true`. Hiding the button never disables
[[attr:Window.dismissOnEscape]].

## attr:Window.showMinimizeButton

Sugar for `chrome.minimize`. Default: the window's `managed` value, preserving
the original managed-only chrome.

## attr:Window.showMaximizeButton

Sugar for `chrome.maximize`. Default: the window's `managed` value.

## attr:Window.showResizer

Sugar for `chrome.resizer`. Default `true`. `false` removes the keyboard Resize
control and turns off CSS pointer resizing.

## attr:Window.showFoldButton

Sugar for `chrome.fold`. Default `false`.

## attr:Window.folded

Whether the window is folded to its title bar. Default `false`. Reactive.

Folding hides the body, footer and status bar without unmounting them, so
drafts and scroll positions survive, and turns resizing off. If focus was in
the hidden content, it moves to the Expand control, or to the window. Unfolding
restores the height the window had. The fold shows only while the window is
`normal` and has a header; maximizing shows the whole window, and restoring
folds it again. Setting it fires `placementchange` while the window is open.

```ts
minimap.chrome = { fold: true };
minimap.addEventListener("placementchange", (e) => save((e as CustomEvent<WindowPlacement>).detail));
declare const minimap: Window;
declare function save(placement: WindowPlacement): void;
```

## attr:Window.showFooter

Sugar for `chrome.footer`. Default `false`. It does not clear
[[attr:Window.footer]]; set that to `nothing` to drop the content too.

## attr:Window.showStatusBar

Sugar for `chrome.statusBar`. Default `false`.

## attr:Window.footer

The footer's contents, a [[type:View]], drawn below the body and outside its
scroll area. Default `nothing`. Setting it is sugar for `chrome.footer = true`
plus the content; setting it to `nothing` turns the region off. Reactive.

## attr:Window.status

The status bar's contents, a [[type:View]], drawn at the bottom in a
`role="status"` region. Default `nothing`. Setting it is sugar for
`chrome.statusBar = true` plus the content; setting it to `nothing` turns the
region off. Reactive.

## attr:Window.initialPlacement

A [[object:WindowPlacement]] used when the window first opens. Default
`undefined`. It supplies the state and normal bounds; an explicit
[[method:Window.setPlacement]] call, or a placement already captured by an
earlier opening, wins over it. Setting it while open does not move the window.
Invalid states and bounds throw `TypeError` as [[method:Window.setPlacement]]
does. Reactive only between construction and the first opening.

## attr:Window.modal

Whether the open window makes the rest of the page inert, with focus
contained, by wrapping it in a native modal `<dialog>`. Default `false`, which
keeps the original non-modal popover. A minimized modal window releases the
page until it is restored. The change takes effect on the next open. Reactive.

## attr:Window.dismissOnEscape

Whether Escape inside the window closes it. Default `true`. `false` still
consumes the key, so it cannot also dismiss a dialog or page beneath. Reactive.

## attr:Window.keepInParentRect

Whether moving and resizing keep the window inside its parent element's
rectangle, intersected with the viewport's 8 px margin. Default `false`, which
uses the viewport alone. The parent's size also becomes the window's maximum
size while this is on. The window's position is relative to the parent: an
axis with no anchor of its own anchors to the parent's start edge at the
window's current distance from it. When the parent resizes, the window follows
its anchored edges, staying inside; it fires `placementchange` if it moved. A parent that moves without resizing, such as by scrolling, isn't
followed. Reactive.

## attr:Window.snapDistance

How near, in pixels, a dragged or keyboard-moved window must come to an edge of
its area to snap flush against it. The window then anchors to that edge, or to
two at a corner, and the anchor is part of its [[object:WindowPlacement]].
Moving it out of reach clears the anchor, or, inside the parent, anchors it to
the start edges at its new distance; with the keyboard, a move along one axis
keeps the other axis's anchor. Default `0`, no snapping, and any move clears an
anchor the same way. Snapping happens live, while the pointer moves;
`placementchange` still fires once, on the drop. Reactive.

## attr:Window.autoCenter

Whether the first opening centres the window in the viewport instead of placing
it beside its opener. Default `false`. Applied only while no placement has been
captured, so a later opening returns to where the window was left. Reactive.

## method:Window.activate

`activate(focus = true)` raises the visible window and optionally restores its
last focused descendant, or focuses the panel. Does nothing while a native modal
is open. Activation fires `activate`; no content is recreated.

## method:Window.deactivate

Clears active chrome without hiding or moving focus. Normally used by Workspace.

## method:Window.minimize

Hides the open window without destroying content, remembers maximized state and
returns focus. Fires `statechange` with the new state and `placementchange`.

## method:Window.maximize

Fills the viewport through CSS, keeping normal bounds for restore. Fires
`statechange` and `placementchange`. Does nothing while closed.

## method:Window.restore

Restores a maximized window to normal bounds, or a minimized window to its prior
normal/maximized state, and activates it. Fires `statechange` and `placementchange`.

## method:Window.placement

Returns a copied [[object:WindowPlacement]], suitable for JSON serialization.

## method:Window.setPlacement

Applies a [[object:WindowPlacement]]. Rejects unknown states and non-finite or
non-positive dimensions with TypeError. CSS clamps sizes; position recovers to
viewport margins. Does not itself open the window.

## object:WindowBounds

`{ x: number; y: number; width: number; height: number }`, viewport pixels. `x`
counts from the viewport's inline-start edge, `y` from the top.

## object:WindowPlacement

`{ state: "normal" | "maximized" | "minimized"; bounds?: WindowBounds;
restoreMaximized?: boolean; folded?: boolean; anchor?: WindowAnchor }`.
Bounds describe the normal, restored size, unfolded. With an `anchor`, the
anchored axes take their position from the area's edges instead of `bounds`;
`bounds` still reports where the window is.

## object:WindowAnchor

`{ x?: WindowSide; y?: WindowSide; inset?: { x?: number; y?: number } }`: the
edges of its area a window keeps to. Both axes make a corner, one an edge; an
omitted axis is free. See [[attr:Window.snapDistance]].

```ts
// 120 px from the chart's start edge and 40 px from its top, as it resizes.
minimap.setPlacement({ state: "normal", anchor: { x: "start", y: "start", inset: { x: 120, y: 40 } } });
```

## type:WindowSide

`"start" | "end"`. Vertically, `start` is the top. Horizontally, `start` and
`end` follow text direction, so `start` is the right edge in right-to-left
text.

## class:Workspace

A controller, not an element. Register existing windows with stable IDs, bind a
task list to `entries`, `active.value` and each window's `open`/`state`, then call
`show` from its buttons. The controller borrows windows and never owns their data.

```ts
import { Workspace } from "@getaster/elements";
const workspace = new Workspace();
const unregister = workspace.register("help", document.querySelector<Window>("aster-window")!);
workspace.show("help", helpButton);
// When removing the window: unregister(). On page disposal: workspace.dispose().
declare const helpButton: HTMLElement;
```

## attr:Workspace.entries

Reactive readonly array of `{ id: string; window: Window }`, back-to-front order.
Read in a signal effect for a task list. Also read window open/state/heading there.

## attr:Workspace.active

ReadonlySignal of the active registered ID, or null. Hidden windows are excluded
from active fallback and cycling.

## method:Workspace.register

`register(id, window)` registers a stable non-empty ID and returns an unregister
function. Duplicate IDs/elements throw. Unregister before removing a window.
Unregister never closes or destroys it; another visible window may activate.

## method:Workspace.show

`show(id, opener?)` opens, restores or activates the registered window. Unknown
IDs throw. Does nothing while a native modal is open.

## method:Workspace.cycle

`cycle(backwards = false)` activates another visible window, ordered by stable
ID. Hosts choose a shortcut; the example uses F6/Shift+F6. Modals block cycling.

## method:Workspace.snapshot

Returns version 1 JSON-safe `{ version, windows: [{ id, open, placement }], active }`.
Entries are in stacking order; no data records or content are serialized.

## method:Workspace.restore

`restore(snapshot)` validates known entries, ignores unknown IDs, restores their
placements and opens saved-open windows in saved stacking order. Restores the
active visible window. Saved-closed entries do not close currently open windows;
explicit replacement must run their close guards. The host owns storage.

## method:Workspace.dispose

Releases subscriptions and registration. Does not remove or close borrowed windows.

## event:Window.placementchange

Bubbles with a copied [[object:WindowPlacement]] when a drag ends, and after
keyboard movement, resizing, folding, a state action or a parent resize that
moved it. Hosts decide when and where to persist it.

## event:Window.statechange

Bubbles with the current [[type:WindowState]] after show, minimize, maximize or
restore. Closing uses the separate `close` event.

## event:Window.activate

Bubbles when inactive chrome becomes active. Workspace listens to coordinate
other registered windows and its active ID.

## event:Window.closeerror

Bubbles with the rejected close guard's error as detail. The window remains open;
the host supplies an accessible error message and recovery action.

## type:WindowState

`"normal" | "maximized" | "minimized"`. Minimized windows may still be open.

## attr:WindowBounds.x

Normal window offset from the viewport's inline-start edge in pixels: the left
edge in left-to-right pages, the right edge in right-to-left pages, so a saved
layout mirrors with the page. Negative saved values recover to the visible
viewport margin.

## attr:WindowBounds.y

Normal window top edge in viewport pixels, recovered to the viewport margin.

## attr:WindowBounds.width

Positive finite normal width in pixels. CSS applies desktop minimum and viewport
maximum constraints.

## attr:WindowBounds.height

Positive finite normal height in pixels, constrained by CSS to the viewport.

## attr:WindowPlacement.state

The [[type:WindowState]] to restore.

## attr:WindowPlacement.bounds

Optional [[object:WindowBounds]] for normal geometry. Maximizing retains these
bounds for later restore.

## attr:WindowPlacement.restoreMaximized

Optional boolean. A minimized window with true reopens maximized.

## attr:WindowPlacement.folded

Optional boolean. True restores the window folded to its title bar
([[attr:Window.folded]]); omitted means unfolded.

## attr:WindowPlacement.anchor

Optional [[object:WindowAnchor]]: the edges the window keeps flush against as
its area resizes. Omitted, the window is free and `bounds` places it.

## attr:WindowAnchor.x

Optional [[type:WindowSide]]: the horizontal edge, following text direction.
Omitted, the window's horizontal position is free.

## attr:WindowAnchor.y

Optional [[type:WindowSide]]: `start` for the top edge, `end` for the bottom.
Omitted, the window's vertical position is free.

## attr:WindowAnchor.inset

Optional `{ x?: number; y?: number }`: how far, in pixels, the window sits
inward from each anchored edge. Nonnegative; default `0`, flush. An inset for
an axis without an anchor is ignored, and a reported anchor omits zero insets.

## object:WorkspaceEntry

A borrowed registered window: `{ id: string; window: Window }`.

## attr:WorkspaceEntry.id

Stable, unique, non-empty application ID used by task actions and snapshots.

## attr:WorkspaceEntry.window

The existing [[class:Window]] element. Its content and models belong to the host.

## object:WorkspaceSnapshot

JSON-safe versioned layout: `{ version: 1; windows: { id: string; open: boolean;
placement: WindowPlacement }[]; active: string | null }`.

## attr:WorkspaceSnapshot.version

The literal 1. Unknown versions are rejected before restore changes windows.

## attr:WorkspaceSnapshot.windows

Registered IDs, saved open flags and placements in back-to-front order. Unknown
IDs are ignored; saved-closed entries never close currently open dirty content.

## attr:WorkspaceSnapshot.active

The saved active window's ID, or null. Restore focuses it only if registered,
open and visible.

## class:Dialog

Load this control on demand with `const { Dialog } = await import("@getaster/elements/dialog")`. If the page also uses the main package, bundle both imports together so they share one custom element registration.

Tag: `aster-dialog`. Put one in the page with `content`, and call
[[method:Dialog.show]] to open it. By default it is a native modal `<dialog>`:
the rest of the page is inert and focus is kept inside. With
[[attr:Dialog.modal]] false it uses `dialog.show()` instead, so the page stays
usable. Escape and a backdrop press dismiss it unless
[[attr:Dialog.dismissOnEscape]] or [[attr:Dialog.dismissOnBackdrop]] turns
those off. Focus returns to the opener on close, and `close` fires. Before
closing over unsaved edits in its own forms it asks, in place
([[attr:Dialog.unsaved]]); [[attr:Dialog.beforeClose]] lets the application
decide instead.

[[attr:Dialog.title]] adds a header with that heading;
[[attr:Dialog.showCloseButton]] adds a Close control to it;
[[attr:Dialog.footer]] adds an action row below the content. Set `title` for a
built-in heading, or place a heading in `content` and pass its ID to
[[attr:Dialog.labelledBy]].
The body is padded by default and aligns with the built-in heading and footer.
Set [[attr:Dialog.bodyLayout]] to `"edge-to-edge"` when the body owns its spacing
or needs to reach the panel edges.

A modal dialog is centred in the usable rectangle: the viewport minus the
[viewport insets](elements.md), so it stays clear of a title bar and the
on-screen keyboard. A dialog taller than that rectangle keeps its header and
footer in view and scrolls its body. When the rectangle shrinks (the keyboard
opens, the device rotates or the browser's toolbars change), the body scrolls
just enough to keep a focused field in it in view; the page does not move. A
sheet that nobody moved but that stopped short of open, as when a field takes
focus while it rises, goes back to open. While any modal dialog is open, the page
behind it does not scroll, and elastic overscroll is suppressed in the body and
behind the backdrop. The dialog reserves the space previously occupied by the
page scrollbar and removes that adjustment when the last modal closes or is
removed.

The contents are drawn whether the dialog is open or not; the browser just hides
them while it is closed. So `content` is usually a template that reads the page's
current view, and what you put in is kept between openings. This differs from
[[class:Window]], whose content is removed on close.

Name the dialog with `title`, or set `labelledBy` to the id of a custom heading
inside `content`. For a dialog with more than one step, use [[method:Dialog.showView]]
to change the view inside the same panel.

```ts
const dialog = document.querySelector<Dialog>("aster-dialog")!;
dialog.title = "Invite someone";
dialog.content = html`<label>Email <input name="email" type="email"></label>`;
dialog.footer = html`<button type="button" @click=${() => dialog.close()}>Cancel</button>`;
dialog.show(button, () => dialog.querySelector<HTMLElement>("input"));
declare const button: HTMLElement;
```

## method:Dialog.show

Opens the dialog, modally unless [[attr:Dialog.modal]] is false.

- `opener`: the element focus returns to when it closes. Default: the focused
  element at the time of the call.
- `focus`: optional function returning the element to focus once it is open.
  Called right after opening. It wins over [[attr:Dialog.initialFocus]]; when it
  returns `null`, the `initialFocus` policy decides.

Returns nothing. Does nothing if the dialog is already open, or hasn't rendered
yet (call it after the element is connected).

## method:Dialog.close

No parameters. Returns `Promise<boolean>`, true when the dialog closes. Runs
[[attr:Dialog.beforeClose]] when set; otherwise asks about unsaved edits as
[[attr:Dialog.unsaved]] describes. Without either, it closes before returning.
Closing returns focus to the opener and fires `close`. A sheet in view leaves
the screen first, so both happen once it has gone (see
[[attr:Dialog.presentation]]). Escape, a backdrop press, the Close control, a
sheet's handle and a swipe to the closed position all close through this
method. Already closed resolves true; already leaving resolves false.

## method:Dialog.showView

Changes what the dialog shows in the same panel, instead of opening a second dialog.

- `change`: a function that does the change, such as setting a signal the
  `content` template reads. It is called once, at once.

Returns nothing. The new view is committed immediately, so focus and input
go to it straight away. Then, when motion is on (see
[[staticMethod:motionAt]]), the panel grows from its old bounds and the
new contents ink in. Nothing blocks input meanwhile.

```ts
dialog.showView(() => (step.value = "done"));
declare const step: { value: string };
```

## attr:Dialog.content

What is inside the dialog's panel, a [[type:View]]. Default `nothing`. Reactive.
It is rendered even while the dialog is closed.

## attr:Dialog.bodyLayout

Controls padding around the dialog body. `"padded"` (default) gives content room on
all sides. `"edge-to-edge"` removes the body padding so a custom layout can own
its spacing. Built-in headers and footers keep their spacing in either mode.
Both strings are accepted in JavaScript and YAML composition. Reactive.

Before 0.5 the body had no padding of its own. If your content supplies its
own padding, set `"edge-to-edge"`; if you padded `.aster-dialog-panel` to
compensate, remove that padding.

## attr:Dialog.presentation

How the dialog is presented: `"dialog"` (default) centres the panel, and
`"sheet"` presents the same native `<dialog>` from an edge, the bottom unless
[[attr:Dialog.edge]] says otherwise. A sheet
keeps the dialog's content, footer, naming, focus handling, Escape, `close`
event, [[method:Dialog.showView]] and dismissal. Both strings are accepted in
JavaScript and YAML composition; any other value throws a `TypeError`.
Reactive.

A sheet has one detent: the height of its content, capped at the usable
rectangle, which is the viewport minus `--aster-inset-top`,
`--aster-inset-right`, `--aster-inset-bottom` and `--aster-inset-left` (each
`0px` when unset). The body scrolls inside the sheet, and a downward drag from
the top of the body moves the sheet.

The panel sits in a scroll container with snap positions for open and, when
the dialog can be dismissed, closed, so dragging the sheet is native scrolling.
Below its content the panel carries a viewport's height more of its own
background, off screen, so a drag or bounce past open shows more sheet rather
than the page. The backdrop's opacity follows the fraction of the sheet in
view. A slow release snaps to the nearer position, so a sheet let go below
half its height dismisses, and a flick down dismisses it from anywhere. A
sheet can be dismissed when
[[attr:Dialog.dismissOnEscape]] is true, or when the dialog is modal and
[[attr:Dialog.dismissOnBackdrop]] is true. Dismissal is decided only when
scrolling has settled at the closed position: on `scrollend`, or after 150 ms
without a scroll event where `scrollend` is absent. A sheet that cannot be
dismissed has no closed position and no handle, so give it
[[attr:Dialog.showCloseButton]] or a footer action that calls
[[method:Dialog.close]].

A dismissible sheet draws a handle, a button named "Close sheet" that closes
it for keyboard and switch users. As on iOS, it does not respond to a tap: a
press there starts a drag of the sheet. Focus goes to the first control in the
content rather than the handle unless [[attr:Dialog.initialFocus]] says
otherwise. Opening scrolls to the detent smoothly, or at once under
`prefers-reduced-motion: reduce`.

Closing a sheet that is in view, by Escape, the handle, the Close button, a
backdrop press or [[method:Dialog.close]], scrolls it to its closed position
over 250 ms while the backdrop fades; a sheet released while moving down keeps
its speed and leaves within 250 ms. [[attr:Dialog.open]] stays true and
[[event:Dialog.close]] fires once it has gone. A sheet with no closed position
slides out instead. A sheet dragged to its closed position, or one closed under
`prefers-reduced-motion: reduce`, closes at once.

Changing `presentation` while the dialog is open keeps the content, what has
been typed into it and focus; a dialog that becomes a sheet rises to its
detent.

```ts
dialog.presentation = "sheet";
dialog.title = "Share";
dialog.showCloseButton = true;
```

## attr:Dialog.edge

The edge a sheet comes from: `"bottom"` (default), `"top"`, `"left"` or
`"right"`. Only a sheet ([[attr:Dialog.presentation]] `"sheet"`) reads it; a
centred dialog ignores it. Any other value throws a `TypeError`. Both
JavaScript and YAML composition accept the four strings. Reactive: changing it
while the sheet is open keeps the content, what has been typed into it and
focus, and the sheet rises again from the new edge.

```ts
dialog.presentation = "sheet";
dialog.edge = "left"; // a phone's navigation menu
```

```yaml
Dialog:
  presentation: sheet
  edge: left
```

Everything described for the bottom sheet holds from every edge: the backdrop,
Escape, the Close control, the handle, [[attr:Dialog.dismissOnBackdrop]],
[[attr:Dialog.beforeClose]], the unsaved-edits question
([[attr:Dialog.unsaved]]), focus moving in on open and returning to the opener
on close, and the on-screen keyboard.

The swipe that dismisses a sheet is toward the edge it came from, and nothing
else is configured: a bottom sheet swipes down, a top sheet up, a left sheet
left and a right sheet right. A swipe the other way, or along the other axis,
does not dismiss; neither does scrolling content inside the sheet.
Scrolling is native, so a scrollable area inside the sheet scrolls first and
only hands the gesture to the sheet once it can scroll no further in that
direction.

A pull toward the closing edge that starts in a scrollable area already at its
limit moves the sheet, and a long one dismisses it, as on iOS. Safari on iOS
chooses one scroller when a gesture starts. A swipe that starts with a small
movement toward the closing edge, or starts while the sheet is still settling,
can move the sheet even after the finger turns back. Where a list should keep
its gestures, contain its overscroll on the dismissal axis:

```css
.ticket-files { overflow-y: auto; overscroll-behavior-y: contain; }
```

The sheet then no longer moves from inside that list. The handle, the title
and the rest of the sheet still drag it, and Escape, the handle button and
the backdrop still close it.

A top sheet is as tall as its content, capped at the usable rectangle, and
centred up to 640px wide. A left or right sheet is as tall as the usable
rectangle and as wide as `--dialog-width` (default `20rem`), never wider than
the viewport less `3rem`, which keeps part of the backdrop to press. Its
body scrolls vertically. Only the corners facing the screen's centre are
rounded. The handle is a short bar on the inner edge of a side sheet and
below a top sheet.

`"left"` and `"right"` are the screen's physical edges, as the words say, and
do not mirror in right-to-left text: a left sheet still comes from the left.
The panel's own content reads in the document's direction, so an application
that wants its menu at the start edge sets `edge` from the direction (`"right"`
for right-to-left). Safe-area and keyboard insets
(`--aster-inset-*`) apply to the physical side they name. Toasts raised while
a top or side sheet is open appear in their usual place above it; only a
bottom sheet lifts them clear of itself.

A navigation menu is a left sheet whose content is a [[class:Sidebar]]; the
Sidebar stays navigation and the dialog supplies the scrim, focus and swipe.
The app shell example shows it. It suits deeper or longer navigation. For a
few top-level sections that fit one row, [[attr:Sidebar.orientation]] `"auto"`
is a scrolling row on a phone and needs no sheet; see
[navigation on a narrow screen](../guide/app-shells.md#navigation-on-a-narrow-screen).

## attr:Dialog.labelledBy

The ID of the element that supplies the dialog's accessible name, usually a
heading inside `content`, used as the `aria-labelledby` of the `<dialog>`. When
set, it takes precedence over [[attr:Dialog.title]]. Default `undefined`, which
uses `title` as the name when set. Reactive.

## attr:Dialog.open

Whether the dialog is open. Read-only. It reads the native `<dialog>`'s state
when asked and isn't a signal, so it doesn't re-render anything when it changes:
listen for `close`, and note when you call [[method:Dialog.show]].

## attr:Dialog.density

This container's own density, as `"dense"`, `"standard"`, `"comfortable"` or
`"consumer"` (`"compact"` still means `"dense"`). It reflects to
`data-density` on the host, so everything inside follows it until a nearer
scope sets another. `undefined`, the default, inherits. It never changes the
saved workspace preference. Any other value throws a `RangeError`; YAML
composition rejects it with the same list of choices.

```ts
dialog.density = "comfortable";
```

## attr:Dialog.title

The dialog's heading, as plain text. Default `""`, which draws no header. A
title draws a header with an `h2` named by this text, and that heading becomes
the dialog's accessible name unless [[attr:Dialog.labelledBy]] names another
element. With the header hidden by [[attr:Dialog.header]], the title still
names the dialog through `aria-label`. Reactive.

## attr:Dialog.header

Whether the header bar is drawn. Default: shown when [[attr:Dialog.title]] is
non-empty. `true` draws an empty header when there is no title, which is useful
only together with [[attr:Dialog.showCloseButton]]. Reactive.

## attr:Dialog.footer

The footer's contents, a [[type:View]], drawn below `content` with a separating
rule. Default `nothing`, which draws no footer. Reactive.

When the primary action is waiting for required input, give its button a
[[attr:Button.reason]], so people can focus it and learn what is missing.

## attr:Dialog.showCloseButton

Whether the header carries a Close button. Default `false`, preserving the
original dialogs, which had no close control. It has no effect without a
header. The button closes the dialog through [[method:Dialog.close]] and then
fires [[event:Dialog.close]] like every other close. Reactive.

## attr:Dialog.modal

Whether the dialog is opened with `showModal()`. Default `true`: the page is
inert and focus is contained. `false` opens it with `show()`, so the rest of
the page stays usable and focus can leave it; Escape still closes when
[[attr:Dialog.dismissOnEscape]] permits it. The change applies to the next
[[method:Dialog.show]]. Reactive.

## attr:Dialog.dismissOnEscape

Whether Escape closes the dialog. Default `true`. When `false`, Escape is
prevented from reaching the browser's own modal dismissal, so the dialog stays
open. Reactive.

## attr:Dialog.dismissOnBackdrop

Whether a press on a modal dialog's backdrop closes it. Default `true`. It has
no effect for a non-modal dialog, which has no backdrop. Only a press that
starts and ends on the backdrop counts, so selecting text in the dialog and
letting go outside it keeps it open. Reactive.

## attr:Dialog.beforeClose

Optional `() => boolean | Promise<boolean>`. Every way of closing runs it:
[[method:Dialog.close]], Escape, a backdrop press, the Close control, a sheet's
handle and a swipe. Return true to close, false to stay. While a decision is
pending, further attempts share it, so the application's question shows once.
A refused sheet returns to its open position. A rejection keeps the dialog
open and fires [[event:Dialog.closeerror]]. Setting it replaces the built-in
question about unsaved edits.

## attr:Dialog.unsaved

`"ask"` (default) or `"allow"`. With `"ask"` and no [[attr:Dialog.beforeClose]],
closing while an `aster-form` in the dialog's own content has unsaved edits
asks first, in the dialog's action area and in place of its footer: **Keep
editing** (focused) and **Discard changes**. Nothing else opens on top. A
second Escape, Keep editing, or moving into the form goes back to editing,
with values, scroll and focus unchanged. Discard changes reverts those forms'
models, then closes. While a form is saving, the question says so and offers
no discard; it goes once the save succeeds. A swiped sheet settles back at its
open position first.
A clean, reverted or saved form closes without asking. A form in a dialog or
window nested inside belongs to that one. Use `"allow"` when the application
keeps drafts across reopening. Reactive.

If a custom action saves the form, the model still sees the edits as unsaved.
Once the action confirms the save, call [[method:EditModel.accept]] on the
form's model before `dialog.close()`. Keep the dialog open if the action fails
or the result is uncertain.

## attr:Dialog.initialFocus

Where focus goes on open when [[method:Dialog.show]] is given no `focus`
function: `"first"` (default) focuses an `[autofocus]` element, else the first
focusable control in the content, else the first elsewhere (such as Close or a
footer button), else the dialog itself; `"dialog"` focuses the dialog panel
itself; `"none"` leaves focus where it is for a non-modal dialog, and focuses
the panel for a modal one, which must contain focus; a function returns the
element to focus. Hidden and disabled elements are skipped, and focus that an
`open` listener moves into the dialog stands. Content that renders after
`show()`, such as a form whose model is still loading, gets focus when its
first field appears if `"first"` could only find a fallback, unless the person
has moved focus or the dialog has closed by then. JavaScript configuration only for
the function form; the YAML catalog can carry the three strings. Reactive.

## event:Dialog.close

Fires after the dialog has closed, whether by [[method:Dialog.close]], the
Close button, Escape or a press on the backdrop. The last two only apply when
[[attr:Dialog.dismissOnEscape]] and [[attr:Dialog.dismissOnBackdrop]] permit
them. No `detail`. It bubbles, so a handler on the `aster-dialog` element or an
ancestor hears it. Focus has already returned to the opener. Use it to reset
the dialog's state, so the next opening starts clean.

## event:Dialog.closeerror

Bubbles with the rejected [[attr:Dialog.beforeClose]] error as detail. The
dialog stays open; the application reports the error.

## event:Dialog.open

Fires after the dialog has opened, by [[method:Dialog.show]]. No `detail`. It
bubbles and is not cancelable. Pairs with [[event:Dialog.close]]; a
[[class:Toaster]] listens to both to decide where its toasts are drawn and
whether a modal dialog covers them.

## class:Tabs

Tag: `aster-tabs`. Bind it with `items` and `value`, and set `value` yourself
when `change` fires. It keeps no selection of its own: a press on a tab fires
`change`, and the selected tab changes only when the page sets `value`. Where
`value` matches no item, or is `undefined`, the first enabled tab is the selected one.

It draws a `role="tablist"` named by `label`, in an `aster-caret-group` (see
[[class:CaretGroup]]) so a bar slides under the selected tab. Each tab is a
`role="tab"` button with `aria-selected`. The selected tab is the only one in
the tab order (roving `tabindex`); activation is automatic by default. Disabled
tabs are skipped. Left and Right follow the writing direction. A selected tab's
optional close button is also keyboard reachable. Closable strips use `aria-owns`
to associate the tablist with tabs while keeping close buttons outside its owned
children, as permitted by [WAI-ARIA](https://www.w3.org/TR/wai-aria-1.2/#tab).

| Key | Effect |
|---|---|
| Left and Right | Move to the previous or next tab, wrapping, focus it and select it. |
| Home and End | Select the first and last tab. |

Up and Down do nothing. A press on a tab selects it, and does nothing if it is
already the selected one. In manual activation mode, arrows move focus only; Enter or Space selects. Delete requests closing a closable tab.

With `renderPanel` unset, give the external panel `role="tabpanel"` and an id, and set
that id as `controls` so each tab has `aria-controls`. Each tab button has a
unique `id`, and the tabs set `aria-labelledby` on the panel to the selected
tab's id each time they render, so the panel is named by its tab. The panel
must exist when the tabs render, and the attribute is removed when `controls`
changes or the tabs leave the page.

```ts
html`<aster-tabs .label=${"Project sections"} .controls=${"project-panel"}
    .items=${[{ value: "details", label: "Details" }, { value: "tasks", label: "Tasks" }]}
    .value=${tab.value} @change=${(e: CustomEvent<string>) => (tab.value = e.detail)}></aster-tabs>
  <div id="project-panel" role="tabpanel">…</div>`;
```

With [[attr:Tabs.renderPanel]], Tabs owns one labelled `tabpanel` per item.
Only the selected panel is visible; its content is first rendered on activation
and retained while inactive. Removing an item removes its panel. Templates must
read reactive data for updates; keep loading and resource ownership in your
application or a lifecycle-aware child component. The callback is synchronous:
return a loading view while an application-owned asynchronous request runs.

Tabs accepts a signal of descriptors, so additions, removals, renamed labels and
query results update the strip without a separate tabs data store. Use stable,
unique values. The strip scrolls horizontally when space is limited, with touch
scrolling and backward/forward buttons. Selection and keyboard focus reveal the
target without animated scrolling. Coarse pointers receive 44px targets.

```ts
html`<aster-tabs .label=${"Open devices"} .items=${deviceTabs} .value=${selected}
  .renderPanel=${(item: TabItem) => html`<device-editor .deviceId=${item.value}></device-editor>`}
  @change=${(e: CustomEvent<string>) => { if (e.target === e.currentTarget) selected.value = e.detail; }}
  @close=${(e: CustomEvent<string>) => { if (e.target === e.currentTarget) requestClose(e.detail); }}></aster-tabs>`;
```

## attr:Tabs.renderPanel

Optional `(item: TabItem) => View` callback. Default `undefined`, preserving the
external `controls` panel mode. When set, Tabs owns labelled panels and ignores
`controls`. Content is lazy on first activation and retained until removal.
The callback runs reactively for visited items; it is a template renderer, not
a one-time resource factory. Use child component lifecycle hooks for cleanup.

## attr:Tabs.activation

`"automatic"` (default) selects when arrows move focus. `"manual"` moves focus
without selecting until Enter or Space. Prefer manual activation for panels
whose first render needs a network request. Clicking always selects.

## event:Tabs.close

Close request with the tab value as string `detail`, from its close button or
Delete on a closable, enabled tab. It bubbles. Tabs never removes items itself.
The owner may confirm unsaved work before removing the item from `items` and
setting the desired adjacent selection. For asynchronous confirmation, restore
focus to the selected tab after removal. Synchronous removal recovers focus
automatically when focus was within Tabs. Closing the final tab leaves an empty
strip; the owner should provide an Add/Open action as a focus destination.

## attr:Tabs.items

The tabs, as [[object:TabItem]]s in order: an array, or a signal of one. Default
`[]`. Reactive; a signal is read while the tabs render, so they follow it. Use it
for a count in a label, such as "Tasks 12".

## attr:Tabs.value

The `value` of the selected tab: a string, or a signal of one. Default
`undefined`, which selects the first enabled tab. Reactive. The page sets it from
`change`; it never changes by itself.

## attr:Tabs.label

The tab list's accessible name, as `aria-label`. Default `""`. Name what is being
chosen, such as "Project sections". Reactive.

## attr:Tabs.controls

The id of the panel the tabs control, set as `aria-controls` on every tab.
Default `undefined`: no external `aria-controls`. Ignored when `renderPanel` is set. Reactive.

## event:Tabs.change

Fires when the person chooses a tab other than the selected one, by a press or by
the arrow, Home or End keys. The `detail` is the chosen tab's `value` (a string).
It bubbles. It doesn't fire when the page changes `value`, or when the chosen tab
is the selected one. With automatic activation, a key press moves focus and
fires it together. Manual activation waits for Enter or Space.

With [[attr:Tabs.renderPanel]], the panels are inside the element, so a `change`
from a control in a panel (an input, an `aster-choice`) bubbles through it too.
Check `event.target === event.currentTarget` before treating a `change` (or
`close`) as the tabs' own. Tabs doesn't stop those events, because forms and
other ancestors rely on them.

```ts
tabs.addEventListener("change", (e) => {
  if (e.target === e.currentTarget) tab.value = (e as CustomEvent<string>).detail;
});
```

## object:TabItem

One tab of an [[class:Tabs]].

```ts
const items: TabItem[] = [{ value: "details", label: "Details" }, { value: "tasks", label: "Tasks 12" }];
```

## attr:TabItem.value

The tab's identity: what [[attr:Tabs.value]] holds and what `change` carries. Use
a short, stable string; values should be unique within one `items`. It is also
written as the tab's `data-value`.

## attr:TabItem.label

The text shown on the tab, and its accessible name. Plain text.

## attr:TabItem.closable

Optional boolean, default `false`. Shows a labelled close button for the active,
hovered or keyboard-focused tab, and enables Delete to emit [[event:Tabs.close]].
The button keeps its space while hidden so labels do not shift. On touch devices,
select a tab to reveal its close action. It does not mutate `items`.

## attr:TabItem.disabled

Optional boolean, default `false`. Disables selection and closing, and skips the
tab during keyboard navigation. If the selected tab becomes disabled, the first
enabled item is displayed. With no enabled items, no panel is shown.

## attr:TabItem.problems

Optional number. Problems a failed save found on this tab, such as the count
from [[method:Problems.marks]] for its id. Shown as a count after the label and
read with the tab's name: "Address, 2 problems". Zero or unset shows nothing.

```ts
const items = computed(() => sections.map(s => ({ value: s.id, label: s.title, problems: problems.marks().get(s.id) })));
```

## class:Steps

Load this control on demand with `const { Steps } = await import("@getaster/elements/steps")`. If the page also uses the main package, bundle both imports together so they share one custom element registration.

Tag: `aster-steps`. The steps of a wizard, in order, with the current one
marked. Bind `items` and `value`, and set `value` yourself when `change` fires,
as with [[class:Tabs]]. The page decides whether the person may go to a step;
disable the ones they can't reach yet.

It draws a `nav` named by `label`, holding an ordered list of buttons. The
current step has `aria-current="step"`; a step marked `done` shows a check in
place of its number and is read as done. Steps wrap onto further lines when
space runs out, and coarse pointers get 44px targets.

Give it the wizard's [[class:Problems]] element as `problems` and each step
whose `value` is a destination id shows how many problems the save found there,
read with its name: "Category, 1 problem". The count follows the outcome, so
fixing the field and saving again clears it.

```ts
html`<aster-steps .label=${"Raise a request"} .items=${steps} .value=${step}
  .problems=${document.querySelector("aster-problems")}
  @change=${(e: CustomEvent<string>) => go(e.detail)}></aster-steps>`;
```

`items` may be a signal, so a step that exists only for some data (an
Organization step for a person in more than one organisation) comes and goes
with it.

## attr:Steps.items

The steps, as [[object:StepItem]]s in order: an array, or a signal of one.
Default `[]`.

## attr:Steps.value

The current step's `value`, or a signal of it. Default `undefined`: no step is
current.

## attr:Steps.label

The navigation's accessible name, such as the wizard's title.

## attr:Steps.problems

Optional. An [[class:Problems]] element, or any object with a `marks()` method
returning counts by id. Its counts add to each step's own `problems`.

## event:Steps.change

Fired with the pressed step's `value` as string `detail` when it isn't the
current one. It bubbles. Steps never changes `value` itself.

## object:StepItem

One step of an [[class:Steps]]: `value` (its identity, a short stable string),
`label` (plain text), and optionally `disabled`, `done` and `problems` (a count
added to what [[attr:Steps.problems]] gives).

## class:Toaster

Load this control on demand with `const { Toaster } = await import("@getaster/elements/toaster")`. If the page also uses the main package, bundle both imports together so they share one custom element registration.

Tag: `aster-toaster`. Put one in the page and call [[method:Toaster.show]] on it.
Toasts stack at a logical edge of the viewport, drawn above the page's content,
and several can show at once ([[attr:Toaster.maxVisible]], default 3; more queue).
Nothing moves focus to a toast, so an Undo button on one is reached by Tab only
while it is showing; offer the same action somewhere else too, when it matters.

While a sheet ([[attr:Dialog.presentation]] `"sheet"`) is open, the toaster
draws its stack inside the sheet's `<dialog>`, just above the part of the
viewport the sheet covers. The toasts follow the sheet as it is dragged or
slides away, and their buttons stay usable although the page behind a modal
sheet is inert. A centred modal dialog covers the toasts instead: they stay
behind it and their timers wait until it closes.

A toast fits a result with no place of its own on screen, such as "Created Brand
refresh", an action that can be undone, or work still running. For a result that
has a visible place, show it there. For one with nothing to show, use
[[staticMethod:announce]]. Don't put anything the person must read or act on only
in a toast: the exception is an error toast, which stays until dismissed.

Each toast has a [[type:ToastVariant]]. `error` toasts are `role="alert"` (assertive)
and stay until dismissed; `loading` toasts are polite and stay until updated or
dismissed; `info`, `success` and `warning` are polite and time out. The polite ones
share one persistent `role="status"` region with `aria-atomic="false"`, so a toast
that changes does not re-read the others. Each variant has its own icon shape as
well as its own colour.

Timing follows WCAG 2.2.1 (Timing Adjustable). A toast stays [[attr:Toaster.duration]]
(6 s), or [[attr:Toaster.actionDuration]] (10 s) with an action: long enough to
read about twenty words, or to notice the toast and reach its button. Hovering
the stack, focusing inside it, a centred modal dialog over it or [[method:Toaster.pause]]
holds every timer, and a held toast keeps at least two more seconds once released.
`policy.autoDismiss = false` turns timeouts off for hosts that serve people who
need more time, and each toast can set its own `duration`.

Escape dismisses the toast that has focus, or else the newest one showing, but only
when focus is inside the toaster or nowhere in particular. With focus in another
control (an open picker, a text box) Escape is left to that control, even if it does
not cancel the key, and the toast stays. A toast that does not time out always has a
dismiss button.

```ts
const toaster = document.querySelector<Toaster>("aster-toaster")!;
toaster.show("Moved to Archive", { label: "Undo", run: () => undoMove() });
declare function undoMove(): void;
```

An export that reports its progress. [[staticMethod:exportCsv]]'s `onProgress`
gives the number of records read and no total, so a percentage needs a total you
already have, such as the selection's length. Without one, put the count in the
message and leave the bar out.

```ts
declare function exportRows(options: { onProgress(read: number): void }): Promise<{ rows: number }>;
declare const selected: number;
const id = toaster.show("Exporting…", { variant: "loading", progress: 0 });
const done = await exportRows({ onProgress: (read) => toaster.update(id, { progress: read / selected }) });
toaster.update(id, { message: `Exported ${done.rows} rows`, variant: "success", progress: null });
```

For work whose duration is not known up front, [[method:Toaster.promise]] does the
whole sequence and applies the progress policy, so a fast operation shows only its
result (see [[staticMethod:progressPolicy]] and [[class:ProgressState]] for the
timing rules it reuses).

```ts
declare function save(): Promise<number>;
await toaster.promise(save(), {
  loading: "Saving…",
  success: (n) => `Saved ${n} changes`,
  error: (e) => `Could not save: ${e instanceof Error ? e.message : String(e)}`,
});
```

The toaster follows the host-configuration split. [[attr:Toaster.policy]] says what
may happen, [[attr:Toaster.features]] how, and [[attr:Toaster.chrome]] what shows.

| Sugar | Sets |
|---|---|
| `toaster.maxVisible = 1` | `{ kind: "stack", max: 1 }` in `features` |

The same values work in a composition catalog; callbacks and the methods are
JavaScript only.

```yaml
children:
  toasts:
    type: Toaster
    props:
      maxVisible: 2
      policy: { dismissOnEscape: false }
      features:
        - { kind: hold, while: [focus] }
      chrome:
        position: { block: start, inline: end }
```

## attr:Toaster.duration

How long a toast with no action stays, in milliseconds. Default `6000`. Applies to
`info`, `success` and `warning` toasts; `error` and `loading` stay until dismissed.
Read when a toast is shown or updated, so a change applies to the next toast.

## attr:Toaster.actionDuration

How long a toast with an action stays, in milliseconds. Default `10000`. Read when
a toast is shown or updated.

## attr:Toaster.policy

What the host permits, as a [[object:ToasterPolicy]]. Default `{}`. Policy can only
restrict: with `autoDismiss: false` no toast times out, whatever its own
`duration` says. Reactive; invalid keys or values throw.

## attr:Toaster.features

An array of [[type:ToasterFeature]] descriptors: `{ kind: "stack", max }` sets how
many toasts show at once, and `{ kind: "hold", while }` lists which of `"hover"`,
`"focus"` and `"modal"` hold the timers (default all three). A kind appears at most
once. [[method:Toaster.pause]] always holds. Default `[]`. Reactive; unknown kinds
and options throw.

## attr:Toaster.chrome

What shows, as a [[object:ToasterChrome]]. Default `{}`. Reactive; unknown keys throw.

## attr:Toaster.maxVisible

Sugar for `{ kind: "stack", max }` in [[attr:Toaster.features]]. Default `3`. A toast
beyond it waits, and starts its timer only once it shows, so every toast is
visible for its whole time. A toast that does not time out keeps its place, but at
most `maxVisible - 1` of them do: one place is always left for a toast that times
out, such as an Undo, and a further error or loading toast queues until one is
dismissed. With `maxVisible` of 1 there is no spare place and the first toast keeps it.

## attr:Toaster.progressPolicy

The `delayMs` and `minVisibleMs` [[method:Toaster.promise]] uses for its loading
toast, merged over any [[staticMethod:provideProgressPolicy]] above the toaster.
Default `{}`, which inherits the page's.

## method:Toaster.show

Shows a message and returns its toast's id.

- `message`: the text.
- `actionOrOptions`: an [[object:ToastAction]] (the existing form), or
  [[object:ToastOptions]]. An action adds a button with its `label`; pressing it
  dismisses the toast, then calls `run`.

Returns the id. Showing an `id` that exists replaces that toast's message, variant,
action and progress in place and restarts its timer, so the toast does not
jump or re-appear. With `dedupe`, a showing toast with the same message and
variant is reused instead of stacked. `show` throws on an invalid variant,
duration or progress.

## method:Toaster.update

Changes a toast in place.

- `id`: the id `show` returned.
- `patch`: a [[object:ToastPatch]].

Returns `true`, or `false` when no toast has that id (it was dismissed or timed
out). A patch of `progress` alone leaves the timer and the announcement alone;
anything else restarts the timer. A patch can turn a `loading` toast into a
`success` one.

## method:Toaster.promise

Shows a `loading` toast while a promise runs, then its result in the same toast.

- `promise`: the work.
- `messages`: `loading`, and `success` and `error` as text or functions of the
  value or the reason.
- `options`: an optional `id`, and for the result an `action`, `duration` and
  `onDismiss`.

Returns the original promise, unchanged: a rejection still rejects for the caller.
The loading toast appears after the progress policy's `delayMs` and the result
only once `minVisibleMs` has passed, so work that finishes at once shows only its
result. If the person dismissed the loading toast, the result still appears.

## method:Toaster.dismiss

Dismisses the toast with this `id`, or the newest showing one when none is given,
and reports the reason `"api"`. Returns nothing. Does nothing for an unknown id.

## method:Toaster.dismissAll

Dismisses every toast, showing or queued, each with the reason `"api"`. Returns
nothing.

## method:Toaster.pause

Holds every timer until [[method:Toaster.resume]], whatever else holds or releases.
Use it when something else owns the person's attention. Open modal dialogs hold
without it. Returns nothing.

## method:Toaster.resume

Releases the host's hold. Timers restart once nothing else holds them, with at
least two seconds left. Returns nothing.

## event:Toaster.toast-change

Fires after a toast is shown, updated in place or dismissed. `detail` is
`{ id, change, message, variant, reason? }`: `change` is `"shown"`, `"updated"` or
`"dismissed"`, and `reason` is one of `"timeout"`, `"button"`, `"escape"`, `"api"`
and `"action"` (its action was pressed) for a dismissal. Not cancelable; it bubbles.
For one toast, `onDismiss` in its options reports the same reason.

## type:ToastVariant

`"info"` (default), `"success"`, `"warning"`, `"error"` or `"loading"`. `error` is
assertive and stays until dismissed; `loading` stays until updated or dismissed.

## type:ToastDismissReason

Why a toast left: `"timeout"`, `"button"` (its dismiss button), `"escape"`, `"api"`
(`dismiss`, `dismissAll`) or `"action"` (its action was pressed).

## object:ToastOptions

The second argument of [[method:Toaster.show]] for anything beyond an action.

```ts
const options: ToastOptions = { id: "export", variant: "loading", progress: 0.4 };
```

## attr:ToastOptions.id

A string. Showing an id that exists updates that toast. Default: generated.

## attr:ToastOptions.variant

A [[type:ToastVariant]]. Default `"info"`.

## attr:ToastOptions.action

An [[object:ToastAction]].

## attr:ToastOptions.duration

Milliseconds, or `null` for until dismissed. Default by variant and action. The
host's `autoDismiss: false` overrides it.

## attr:ToastOptions.progress

A number from 0 to 1. Draws a progress bar and a percentage. The bar and number
change silently; the message is what is announced.

## attr:ToastOptions.deadline

When something happens on its own, in `Date.now()` milliseconds, such as a held
message being sent. A thin bar along the toast shrinks towards it from the
real time, and is read as a progress bar valued in seconds left ("4 seconds
left"), silently. It moves steadily with motion and steps each second without.
Holding the toaster (hover, focus, a modal dialog, `pause()`) delays only the
toast's dismissal, never the deadline, so give such a toast `duration: null`
and dismiss it yourself when the deadline passes.

```ts
toaster.show("Sending…", { id: `held:${id}`, duration: null, deadline: sendsAt, action: { label: "Undo", run: undo } });
```

## attr:ToastOptions.dedupe

Boolean. Reuse a showing toast with the same message and variant, and restart its
timer. Default `false`.

## attr:ToastOptions.onDismiss

A function called once with the [[type:ToastDismissReason]].

## object:ToastPatch

What [[method:Toaster.update]] changes. Every key is optional; `null` clears the
`action` or the `progress` bar.

## attr:ToastPatch.message

The new text. Restarts the timer.

## attr:ToastPatch.variant

A new [[type:ToastVariant]], such as `"success"` once work finishes. Restarts the
timer.

## attr:ToastPatch.action

An [[object:ToastAction]], or `null` to remove it. Restarts the timer.

## attr:ToastPatch.duration

Milliseconds, or `null` for until dismissed. Restarts the timer.

## attr:ToastPatch.progress

A number from 0 to 1, or `null` to remove the bar. The only key that does not
restart the timer.

## object:ToasterPolicy

What a host permits of toasts.

## attr:ToasterPolicy.autoDismiss

Boolean. Default `true`. `false` keeps every toast until it is dismissed.

## attr:ToasterPolicy.dismissOnEscape

Boolean. Default `true`.

## type:ToasterFeature

`{ kind: "stack"; max?: number }` or `{ kind: "hold"; while?: ToastHoldSource[] }`.
`max` is a positive integer, default 3. `while` lists `"hover"`, `"focus"` and
`"modal"`; the default is all three. A kind appears once per list.

## object:ToasterChrome

What a toaster shows. Hiding never changes what the policy allows.

## attr:ToasterChrome.position

`{ block?: "start" | "end"; inline?: "start" | "center" | "end" }`. Default
`{ block: "end", inline: "center" }`. The values are logical, so `inline: "end"` is
the left edge in right-to-left text. Toasts grow away from the edge, so the oldest
keeps its place; error toasts sit nearest the edge.

## attr:ToasterChrome.icon

Boolean. Default `true`. A variant icon on each toast.

## attr:ToasterChrome.dismissButton

Boolean. Default `false`: a dismiss button on every toast. A toast that does not
time out always has one.

## staticMethod:announce

Tells screen readers about a result, with nothing shown. It is a plain function,
not a method.

- `text`: the message, in plain text.

Returns nothing. The first call adds one visually hidden `aria-live="polite"`
paragraph to the end of `<body>`; later calls reuse it. It is cleared and filled
on the next animation frame, so repeating the same text is announced again. It is
polite: it waits for the reader to finish what it is saying. It works without a
toaster, and is what [[class:Slicer]] uses for its removals.

```ts
import { announce } from "@getaster/elements";

announce("Pinned Brand refresh");
```

## object:ToastAction

The button on a toast, passed as the second argument of [[method:Toaster.show]].

```ts
const undo: ToastAction = { label: "Undo", run: () => void ctx.undo(saved) };
```

## attr:ToastAction.label

The button's text. Keep it to a word or two, such as "Undo".

## attr:ToastAction.run

A function called, with no arguments, when the button is pressed. The toast is
dismissed first. Its return value is ignored: for an async action, start it with
`void` and report any failure with a new toast.

## class:Tooltip

Tag: `aster-tooltip`. A short, non-interactive hint for one trigger: the first
element inside it. Use it where the hint says something found nowhere else on
screen, such as why a control can't act, what a column means or why a value is
flagged. It shows on hover after [[attr:Tooltip.delayMs]], at once on keyboard
focus, and on a long press on touch; a tap still activates the trigger. It stays
open while the pointer is over it (WCAG 1.4.13), follows its trigger when the page
scrolls, and closes on Escape, blur or a tap elsewhere. Inside a dialog the first
Escape closes only the hint.

```ts
html`<aster-tooltip .text=${"Actual less budget, in thousands"}>
  <span class="figure">−12</span>
</aster-tooltip>`;
```

The hint is the trigger's accessible description (`aria-describedby`), so screen
reader and keyboard users get it without hovering. One tooltip is open at a time,
and after one closes a neighbour shows without the delay. Where the native `title`
would only repeat a name the control already has, such as on an icon button, keep
the `title`; the library does the same.

The tooltip wraps markup, which YAML composition does not author, so it has no
composition entry. Plain data reaches it instead: a grid column's `hint`
([[type:ColumnPresentation]]), a value map's `reason` ([[type:ValueMapValue]]) and a
[[attr:StatusIcon.reason]].

## attr:Tooltip.text

The hint as plain text. An empty hint shows nothing and describes nothing. A trigger whose `aria-label` is already this text is not also described by it. Default `""`.

## attr:Tooltip.content

The hint as non-interactive markup: a function returning a [[type:View]].
JavaScript only. It outranks [[attr:Tooltip.text]]. Put links and buttons in a
popover or dialog instead.

## attr:Tooltip.placement

`"top"` (default), `"bottom"`, `"start"` or `"end"`. It flips at the viewport
edge and shifts to stay on screen.

## attr:Tooltip.delayMs

Milliseconds of hovering before the hint shows. Default `400`. Keyboard focus
and a long press do not wait.

## attr:Tooltip.groupDelayMs

Within this many milliseconds of another hint closing, the next shows at once, so
moving along a row of flagged cells does not wait each time. Default `300`.

## attr:Tooltip.focusable

Makes a trigger that cannot take focus (a span of text, an icon) focusable while
the tooltip has something to say, so keyboard users can reach the hint. Default
`false`. Prefer a trigger that is already a button or link.

## attr:Tooltip.disabled

The tooltip never shows and describes nothing. Default `false`.

## method:Tooltip.show

Shows the hint now, closing any other. Does nothing without a hint.

## method:Tooltip.hide

Hides the hint.

## type:TooltipPlacement

`"top" | "bottom" | "start" | "end"`; see [[attr:Tooltip.placement]].

## class:Button

Prefer icons for familiar repeated toolbar and row actions. Use `actionIcons`
(`copy`, `refresh`, `columns`, `edit`, `remove`) with `labelled=false` and a
non-empty `label`; the label remains the accessible name and hover text. Keep
visible text for decisions, outcomes and dialog confirmations. Choose Save
presentation for its context rather than converting every action to an icon.

Tag: `aster-button`. It draws one native `<button class="aster-button">` and
adds the states a button needs: rest, hover, pressed, focus, busy and "can't act
now". Listen for `click` on the element, as with any button. A button of `type`
`"submit"` inside a `<form>` submits it.

All of its labels (`label`, `busyLabel` and `confirmLabel`) share one centered
label area sized to the widest label. Swapping labels keeps the button width
stable. Only the active label is visible and read by screen readers.
A busy label, when there is one, takes precedence over the confirmation.

Clicks are swallowed, before any listener on the element sees them, while the
button is busy or has a `reason`. A submit button doesn't submit then either.
While busy, `aria-busy="true"` is set. The label change is not announced by the
button itself; announce an outcome that matters with [[staticMethod:announce]].

Prefer `reason` for an advisory refusal: the button stays focusable and in the
tab order, so a keyboard or screen-reader user can find it and read why it can't
act. [[attr:Button.disabled]] is the native state for a button that truly isn't
available: it leaves the tab order and no click or submit fires.

```ts
import { signal } from "@preact/signals-core";

const saving = signal(false);
html`<aster-button .label=${"Save"} .busyLabel=${"Saving…"} .confirmLabel=${"Saved"}
  .variant=${"primary"} .busy=${saving} .reason=${dirty ? undefined : "No changes to save."}
  @click=${() => void save()}></aster-button>`;
declare const dirty: boolean;
declare function save(): Promise<void>;
```

## method:Button.confirm

Shows the confirm label in place of the label for a moment.

- `ms`: how long to show it, in milliseconds. Default `1600`.

Returns nothing. Calling it again restarts the timer. With no `confirmLabel`,
nothing visible changes. A busy button keeps showing its busy label until it
isn't busy.

```ts
await navigator.clipboard.writeText(link);
copyButton.confirm();
declare const copyButton: Button;
declare const link: string;
```

## method:Button.focus

- `options`: the usual `FocusOptions`.

Focuses the native button inside, not the host element. A button that has a
`reason` can be focused.

## attr:Button.label

The button's text, shown at rest. Default `""`. Reactive.

## attr:Button.accessibleLabel

An optional accessible name for the button while its rest label is showing.
Use it to distinguish repeated actions. Keep the visible label's wording in
the accessible name so people can use the words on screen to activate it.
The visible label and hover text keep their usual behaviour. When a busy or
confirmation label is showing, that label supplies the accessible name.
An empty or whitespace-only value uses the normal name. Default `undefined`.
The same property is available in YAML composition.

```ts
button.label = "Manage";
button.accessibleLabel = "Manage Alex Morgan";
```

## attr:Button.labelled

Whether the label is drawn beside the icon. Default `true`. Reactive.

Set it `false` on a button with an [[attr:Button.icon]] to draw the icon alone,
in a square button. The label supplies its hover text and the default accessible
name, so give every icon-only button a label. While busy or confirming,
the busy or confirm label is the name and hover text instead, and a `reason`
replaces the hover text. A button without an icon always shows its label.

```ts
html`<aster-button .label=${"Zoom in"} .labelled=${false} .size=${"sm"}
  .icon=${html`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>`}
  @click=${() => chart.zoomIn()}></aster-button>`;
declare const chart: { zoomIn(): void };
```

## attr:Button.busyLabel

The text shown while `busy` is true, such as "Saving…". Default `undefined`: the
label stays while busy. Reactive.

## attr:Button.confirmLabel

The text [[method:Button.confirm]] shows for a moment, such as "Copied". Default
`undefined`. Reactive.

## attr:Button.busy

Whether an action is in progress: a boolean, or a signal of one. Default `false`.
While true the button shows `busyLabel`, has `aria-busy`, and swallows clicks.
Passing a signal keeps the button in step with it without re-setting the
property. Reactive.

## attr:Button.popup

What the button opens, as `aria-haspopup` on the native button: `"menu"`,
`"dialog"` or `"listbox"`. Default `undefined`: no attribute. Reactive.

## attr:Button.disclosure

Draws a chevron at the end of the button, the same glyph as a picker's, so a
menu button reads as one. It applies when [[attr:Button.popup]] is `"menu"` or
`"listbox"` and the layout is inline; otherwise nothing is drawn. Opt in per
button: an icon-only trigger such as "…" stays as it is unless you set it. The
chevron follows the control's size and text colour, stays visible in forced
colours, and doesn't turn when the menu opens above. It's decorative: the
accessible name and `aria-expanded` are unchanged. Default `false`. Reactive.

```ts
add.label = "Add field";
add.popup = "menu";
add.disclosure = true;
add.expanded = menu.opened;
declare const add: Button;
declare const menu: Menu;
```

## attr:Button.expanded

Whether what the button opens is showing, as `aria-expanded` on the native
button: a boolean, or a signal of one such as [[attr:Menu.opened]]. Default
`undefined`: no attribute, which is right for a button that doesn't open
anything. Reactive. Set it together with [[attr:Button.popup]].

```ts
add.popup = "menu";
add.expanded = menu.opened;
declare const add: Button;
declare const menu: Menu;
```

## attr:Button.pressed

Makes the button a toggle button: whether it's on, as `aria-pressed` on the
native button, drawn pressed in with the accent's soft fill. A boolean, or a
signal of one. Default `undefined`: an ordinary button with no attribute.
Reactive. The button doesn't flip it; the page does, on `click`, so a
toggle that's refused stays as it was. Use it for a choice that's on or off
in place, such as Bold in a toolbar or a filter chip. For a setting, use a
[[class:Switch]] or a [[class:Check]]. The pressed look applies to the
secondary tone.

```ts
import { signal } from "@preact/signals-core";

const bold = signal(false);
html`<aster-button .label=${"Bold"} .pressed=${bold} @click=${() => (bold.value = !bold.value)}></aster-button>`;
```

## attr:Button.variant

Sugar for [[attr:Button.tone]]: `"secondary"` (the default) or `"primary"`.
Reading it back from a `"danger"` tone gives `"secondary"`. Reactive.

## attr:Button.tone

The button's visual weight, as [[type:ButtonTone]]: `"secondary"` (the
default), `"primary"`, `"danger"` or `"quiet"`. Use one primary button per view,
`"danger"` for a destructive action, and `"quiet"` where a row of frames would
be noise, such as a sidebar footer or a dense toolbar: it has no frame at
rest, a soft fill on hover, and pressed it takes the accent's soft fill.
[[attr:Button.variant]] is sugar for the primary/secondary pair.

```ts
html`<aster-button .label=${"Delete"} .tone=${"danger"} @click=${() => void remove()}></aster-button>`;
```

## attr:Button.size

The button's size on the density scale, as [[type:ButtonSize]]: `"sm"`,
`"md"` (the default) or `"lg"`. Sizes come from the control-height tokens, so
they follow [[constant:DENSITIES]]. Reactive.

## attr:Button.layout

Where the label sits against the icon, as [[type:ButtonLayout]]: `"inline"`
(the default) puts it beside the icon, `"stacked"` puts a small label under the
icon, as an item in a phone's tab bar. A stacked button is at least 44px tall,
grows to a taller host, and is the target as a whole. It needs an icon and
[[attr:Button.labelled]]; otherwise the layout has no effect. Reactive.

```ts
html`<aster-button .tone=${"quiet"} .layout=${"stacked"} .icon=${icons.theme} .label=${"Theme"}></aster-button>`;
```

## attr:Button.disabled

The native disabled state. Default `false`. A disabled button leaves the tab
order, is dimmed, and neither a click nor a submit fires. It takes precedence
over [[attr:Button.reason]] for interaction; the reason is still its tooltip.

```ts
html`<aster-button .label=${"Save"} .disabled=${!dirty}></aster-button>`;
```

## type:ButtonTone

`"secondary" | "primary" | "danger" | "quiet"`: the button's visual weight.

## type:ButtonSize

`"sm" | "md" | "lg"`: the button's size on the density scale.

## attr:Button.type

`"button"` (the default) or `"submit"`. A submit button submits the enclosing
form. Reactive.

## attr:Button.icon

A [[type:View]] drawn before the label, such as an inline SVG with
`aria-hidden="true"`. Default `nothing`. Reactive.

## attr:Button.reason

Why the button can't act now: a string, or `undefined`. Set, the button has
`aria-disabled="true"`, shows the reason as its [[class:Tooltip]] (on hover,
keyboard focus or a long press) and accessible description, and swallows clicks, but
stays focusable. Cleared (`undefined`), it acts. Default `undefined`. An empty
string counts as no reason. Reactive.

For a dialog action that needs both a person and a role, set the reason from
the current inputs and leave `disabled` at its default `false`, so the button
stays in the tab order. While the reason is set, the button doesn't submit its
form.

```ts
inviteButton.reason = personKey === undefined ? "Choose a person."
  : roleKey === undefined ? "Choose a role."
  : undefined;
```
