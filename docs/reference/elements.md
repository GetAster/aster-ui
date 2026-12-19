# Elements and the base

`@getaster/elements` is a set of custom elements (`aster-field`,
`aster-picker`, `aster-grid`, `aster-menu` and the rest) and the base class
they share. This page covers that base: how an element renders and updates,
how you configure one, how it finds the page it belongs to, and the style
contract (tokens, identities and density) every element is drawn with. It
also covers the small formatting and motion helpers the elements use and an
app can use too.

### How an element works

Every element extends [[class:AsterElement]]. It renders into itself (light
DOM, no shadow root) with [lit-html](https://lit.dev/docs/libraries/standalone-templates/),
and keeps its state in signals from
[@preact/signals-core](https://github.com/preactjs/signals). `render()` runs
inside a signals `computed`, so every signal it reads, whether the element's
own properties, a collection's `items`, a record in the store or a field's
state, becomes a dependency. When one changes the template is rebuilt at
once and committed to the DOM in the next microtask, so a burst of changes
costs one DOM update. Nothing subscribes or unsubscribes by hand; removing
the element from the document disposes everything.

Because the DOM is light, page CSS, the token contract and screen readers all
see one tree. Element styles are kept apart by an `aster-` class prefix and a
cascade layer.

### Configuring an element: properties, not attributes

Elements are configured through JavaScript properties. None of them observe
HTML attributes, so `<aster-button label="Save">` does nothing; set
`button.label = "Save"`, or bind it with lit-html's property syntax:

```ts
import { html, render } from "lit-html";
import "@getaster/elements";

render(
  html`<aster-button .label=${"Save"} .variant=${"primary"} @click=${() => save()}></aster-button>`,
  document.querySelector("#toolbar")!,
);
```

Every property is backed by a signal, so setting it re-renders the element.
Some properties are [[type:Bindable]]: they accept a plain value or a signal
of one, and follow the signal when given one ([[attr:Button.busy]],
[[attr:Tabs.value]]).

Events are `CustomEvent`s that bubble and can be cancelled, with what
changed in `detail`, such as [[event:Tabs.change]] and
[[event:Picker.change]]. Controls bound to an edit model raise no events of
their own: they write to the model, and you read the model.

If you load `aster-ui.js` rather than the packages, import `html`, `render`,
`signal`, `computed` and `effect` from it instead of separate copies of
lit-html and the signals library; a second copy of the signals library
doesn't share dependency tracking with the elements, so changes made through
it don't reach them.

### The page scope

A page's rules and publications live in a `PageScope` (see
[[class:PageScope]]). Elements that publish into it or read from it, such as
a listbox that publishes its selection, find it through the DOM:
[[staticMethod:provideScope]] attaches a scope to an element, and
[[staticMethod:scopeOf]] finds the nearest one at or above an element. A page
usually takes its parent's scope, makes a child, and provides that:

```ts
import { AsterElement, define, provideScope, scopeOf, type View } from "@getaster/elements";
import type { PageScope } from "@getaster/data";
import { html } from "lit-html";

class ReportsPage extends AsterElement {
  #scope: PageScope | undefined;

  override connectedCallback(): void {
    const parent = this.parentElement ? scopeOf(this.parentElement) : undefined;
    if (parent) {
      this.#scope = parent.child();
      provideScope(this, this.#scope);
    }
    super.connectedCallback();
  }

  protected render(): View {
    // Elements in here that look for a scope find this page's.
    return html`<aster-listbox .label=${"Reports"} .publish=${"report"}></aster-listbox>`;
  }
}
define("reports-page", ReportsPage);
```

### Styles: tokens, identities, density

Elements style themselves only through `--aster-` custom properties. The full
list is the token contract, [[constant:TOKENS]]; a theme (an *identity*) is a
complete set of values for those tokens and nothing else. Two identities
ship: Lamplight (the default, on plain `:root`) and Harbour, chosen by
`data-identity` on the root element. `data-scheme="dark"` selects the dark
scheme (see [[staticMethod:setScheme]]).

Density is separate from identity: nine sizes ([[constant:DENSITY]]) follow
`data-density` on the root, one of [[constant:DENSITIES]]. With no choice it
is standard, or comfortable on a coarse pointer. `data-density` also works on
any element: the nearest one wins and a nested scope ends with its subtree.
Text sizes follow the role they serve ([[constant:TYPE_ROLES]]), so a density
changes a title, a label and a record name together.

The stylesheets use cascade layers in this order, so app CSS overrides any
element rule without `!important`:

```css
@layer aster.identity, aster.base, aster.elements, app;
```

Writing a theme, and checking one for missing tokens and contrast, is in the
themes guide. The density and typography guide covers choosing a density,
scoping one to part of a page and writing a theme that suits all four.

### Viewport insets

`base.css` composes four custom properties on the root element that give the
distance in CSS pixels from each viewport edge to the usable rectangle, the
part of the viewport the page can draw in without a notch, home indicator,
title bar or on-screen keyboard covering it:

| Property | Value |
|---|---|
| `--aster-inset-top` | The largest of the top safe area, `--aster-measured-title-bar` and `--aster-measured-pan` |
| `--aster-inset-right` | The right safe area |
| `--aster-inset-bottom` | The larger of the bottom safe area and `--aster-measured-keyboard` |
| `--aster-inset-left` | The left safe area |

The safe areas come from `env(safe-area-inset-*)`, which are non-zero only
when the page asks to draw under the notch with `viewport-fit=cover`. With
nothing set, every edge is `0px`. The four edges are registered as `<length>`,
so `getComputedStyle(document.documentElement)` returns them in pixels.

Two kinds of input feed them:

- `--aster-measured-keyboard`, `--aster-measured-pan` and
  `--aster-measured-title-bar` are measurements. While a dialog or an anchored
  overlay is open and an editable element inside it has focus, the keyboard
  value is the part of the layout viewport below what the person can see (the
  on-screen keyboard), and the pan value is the part above it: iOS Safari pans
  the page up to show a focused field rather than shrinking it, which hides
  the top of a dialog. Both come from the visual viewport against the layout
  viewport's height, count nothing while the page is zoomed, ignore a reading
  with no visible height (as mid-rotation), and are removed when focus leaves
  or the overlay closes. When a press takes focus from the field, they stay
  until the press is over, so the layout does not move before its click lands. A layout that resizes itself for the keyboard
  (`interactive-widget=resizes-content`) hides nothing, so nothing is
  measured twice. The title bar value is the bottom edge of a fixed or sticky
  `aster-title-bar`. Write them only through `claimInset()`. Each claim
  sets its own value; the property holds the largest value among live claims,
  and is removed once no live claim has set one:

  ```ts
  import { claimInset } from "@getaster/elements";

  const claim = claimInset("--aster-measured-title-bar");
  claim.set(bar.getBoundingClientRect().bottom);
  // when the bar leaves the page
  claim.release();
  ```
- `--aster-host-inset-top`, `--aster-host-inset-right`,
  `--aster-host-inset-bottom` and `--aster-host-inset-left` are yours. Set one
  on the root element to replace the computed edge, for example with the
  height of a toolbar your shell draws over the page. The library never writes
  them, so a host value is not lost when a measurement clears.
- `--aster-sheet-visible` is a measurement too: an open sheet writes how much
  of the viewport it covers on its own `<dialog>`, and toasts shown while it is
  open sit above that edge. It is not set on the root element.

Dialogs, the toast group, menus, windows (including maximised ones),
maximised portlets and the picker and grid panels size themselves against the
usable rectangle. Read the same size in your own CSS with
`calc(100dvh - var(--aster-inset-top) - var(--aster-inset-bottom))`, or
`var(--aster-usable-height)` and `var(--aster-usable-width)`.

```css
:root { --aster-host-inset-top: 44px; }
```

### Application documents

Add the `aster-app` class to the root element of a document that is an
application rather than a page of text:

```html
<html class="aster-app">
```

It sets `-webkit-text-size-adjust: 100%`, so mobile browsers do not inflate
text after rotation, and `-webkit-touch-callout: none`, which suppresses the
long-press callout on links and images. Text inputs, textareas,
`contenteditable` elements and elements marked `data-copyable` keep the
callout. It also contains overscroll in split panes, window bodies and portlet
bodies. A Grid contains overscroll on axes where it can scroll and passes it
on along axes with no scroll range. Placements can override the Grid's default
with `--aster-grid-overscroll`.
The document keeps its browser overscroll and context menu behaviour.

### Writing your own element

Extend [[class:AsterElement]], keep state in `this.prop()` signals behind
plain getters and setters, return a template from `render()`, and register
the class with [[staticMethod:define]]. Use [[staticMethod:each]] for keyed
lists. The example under [[class:AsterElement]] shows all of it.

### Import a control on its own

`@getaster/elements` registers every control. A page that needs only a few can
import each from its own subpath, named after the control's class in kebab
case. A subpath exports the class, its public types and its own helpers, and
registers that control's tag with the tags it renders. Shared utilities such
as `formatFigure`, `createMessages` and `followScheme` stay on the main entry.

```ts
const { Dialog } = await import("@getaster/elements/dialog");
```

- Every subpath works alone. Stylesheets are separate: load a theme as
  usual, since a subpath imports no CSS.
- A subpath registers the tags its own control renders, nothing more. If your
  markup uses other Aster tags, such as an `aster-button` beside a dialog,
  import their subpaths too, or they stay unknown elements.
- Let one build bundle every Aster import on a page. Your bundler then shares
  the base runtime and any common control between subpaths and with the main
  entry, so each tag has one constructor. Two independently built bundles
  that each include a control register the first constructor, and the second
  bundle's `new` then fails with `Illegal constructor`.
- Pages share a control by URL only when they come from one build with code
  splitting enabled. The bundler then puts the common control in a chunk both
  pages load, so the browser caches it once. Separate builds per page each
  carry their own copy.

| Subpath | Exports |
| --- | --- |
| `@getaster/elements/accordion` | `Accordion` |
| `@getaster/elements/bound-field` | `BoundField` |
| `@getaster/elements/breadcrumbs` | `Breadcrumbs` |
| `@getaster/elements/button` | `Button` |
| `@getaster/elements/caret-group` | `CaretGroup` |
| `@getaster/elements/carousel` | `Carousel` |
| `@getaster/elements/check` | `Check` |
| `@getaster/elements/choice` | `ChoiceState`, `Choice`, `choiceView` |
| `@getaster/elements/command-bar` | `CommandBar` |
| `@getaster/elements/component-host` | `ComponentHost`, `echartsAdapter`, `echartsColors` |
| `@getaster/elements/composite-field` | `CompositeField` |
| `@getaster/elements/dashboard` | `Dashboard` |
| `@getaster/elements/date-field` | `DateField`, `formatDate`, `parseDate`, `setClock` |
| `@getaster/elements/dialog` | `Dialog` |
| `@getaster/elements/disclosure` | `Disclosure` |
| `@getaster/elements/field` | `Field`, `formatValue`, `parseInput` |
| `@getaster/elements/field-selection` | `FieldSelectionModel`, `FieldSelection`, `fieldPathReachable`, `foreignKeyRelationship`, `validateFieldSelectionChrome`, `validateFieldSelectionDepth`, `validateFieldSelectionFields`, `validateFieldSelectionFilter`, `validateFieldSelectionPolicy`, `validateFieldSelectionRelationships`, `validateFieldSelectionSource`, `validateFieldSelectionValue` |
| `@getaster/elements/filter-builder` | `FilterBuilder` |
| `@getaster/elements/form` | `Form`, `controlFor` |
| `@getaster/elements/grid` | `GRID_LABEL_DEFAULTS`, `Grid`, `RowHeights`, `defaultView`, `gridHeaderControls`, `gridSortMenu`, `policyPermits`, `sortBy`, `viewQuery` |
| `@getaster/elements/list-editor` | `ListEditor` |
| `@getaster/elements/listbox` | `Listbox` |
| `@getaster/elements/menu` | `Menu` |
| `@getaster/elements/meter` | `Meter` |
| `@getaster/elements/number-field` | `NumberField` |
| `@getaster/elements/picker` | `PickerOptions`, `Picker` |
| `@getaster/elements/problems` | `OUTCOME_TEXT`, `Problems`, `failedOutcome`, `problemsView`, `showOutcome` |
| `@getaster/elements/progress-status` | `ProgressStatus`, `progressPolicyOf`, `provideProgressPolicy` |
| `@getaster/elements/radio-group` | `RadioGroup` |
| `@getaster/elements/rule-editor` | `RuleEditor` |
| `@getaster/elements/section` | `Section` |
| `@getaster/elements/select` | `Select` |
| `@getaster/elements/sidebar` | `Sidebar`, `sidebarItems` |
| `@getaster/elements/slicer` | `Slicer` |
| `@getaster/elements/slider` | `Slider` |
| `@getaster/elements/sparkline` | `Sparkline` |
| `@getaster/elements/split` | `Split` |
| `@getaster/elements/stack` | `HorizontalLayout`, `Stack`, `VerticalLayout` |
| `@getaster/elements/status-icon` | `StatusIcon` |
| `@getaster/elements/steps` | `Steps` |
| `@getaster/elements/switch` | `Switch` |
| `@getaster/elements/tabs` | `Tabs` |
| `@getaster/elements/tile-grid` | `TileGrid` |
| `@getaster/elements/toaster` | `Toaster`, `announce` |
| `@getaster/elements/tooltip` | `Tooltip` |
| `@getaster/elements/tree-navigator` | `TreeNavigator` |
| `@getaster/elements/tree-picker` | `TreeChoices`, `TreePicker` |
| `@getaster/elements/window` | `Window` |
| `@getaster/elements/workspace` | `Workspace` |

### Limits

- Without page settings, text, dates and numbers are formatted for `en-GB`
  and the calendar starts on Monday. A page changes that with
  [[attr:PageScope.regional]] formats and chooses its language with
  [[staticMethod:createMessages]] catalogs; direction follows the page's `dir`
  (see [[staticMethod:languageDirection]]). Field titles and other metadata
  text keep the service's language.
- There is no separate high-contrast identity. Under forced colours the
  elements use system colours.
- Elements need a current Chromium, Firefox or Safari. They rely on the
  Popover API, CSS anchor positioning, relative colour syntax, subgrid,
  container queries, `:has()`, cascade layers, `<dialog>` and `inert`. An
  engine without them gets no fallback; [[staticMethod:platformSupport]] names
  the missing features so an app can say so (see "Supported platforms").
- Only [[class:Field]] and [[class:Choice]] are form-associated custom
  elements, and only when they have no edit model: inside a `<form>` they
  take part in `FormData`, validation and `reset`. Bound controls and the
  other elements aren't: read their values from the edit model, not from a
  `<form>`'s `FormData`.

## class:AsterElement

Subclasses implement `render()` and may use these protected members:

| Member | What it does |
|---|---|
| `render(): View` | Returns the element's template. Required. Every signal it reads is tracked. |
| `updated(): void` | Runs after each commit to the DOM. Read geometry (sizes, positions) here, not in `render()`. |
| `prop(initial)` | Makes a signal for a property: `readonly #x = this.prop(0)`, with a getter and setter over `#x.value`. |
| `listen(target, type, handler, options?)` | Adds an event listener that's removed when the element disconnects. |
| `onDisconnect(cleanup)` | Runs `cleanup` when the element disconnects. |
| `emit(type, detail?)` | Dispatches a bubbling, cancelable `CustomEvent`; returns `false` if a listener called `preventDefault()`. |

The element renders when it connects and stops tracking when it disconnects;
if it's connected again, it renders afresh. Overriding `connectedCallback`
or `disconnectedCallback` must call `super`. There is no `requestUpdate()`:
setting a property backed by `this.prop()` writes its signal, which schedules
the next commit.

Only signals read while `render()` runs are tracked. Use `peek()` in event
handlers to read a signal without making it a dependency, and build keyed
lists with [[staticMethod:each]] rather than lit's `repeat`, whose item
callback runs later and isn't tracked.

```ts
import { AsterElement, define, type View } from "@getaster/elements";
import { html } from "lit-html";

class Counter extends AsterElement {
  readonly #count = this.prop(0);
  readonly #step = this.prop(1);

  get count(): number {
    return this.#count.value;
  }
  set count(v: number) {
    this.#count.value = v;
  }
  get step(): number {
    return this.#step.value;
  }
  set step(v: number) {
    this.#step.value = v;
  }

  protected render(): View {
    return html`<button type="button" class="aster-button" @click=${() => this.#bump()}>
      Clicked ${this.#count.value} times
    </button>`;
  }

  #bump(): void {
    this.#count.value = this.#count.peek() + this.#step.peek();
    this.emit("count-change", this.#count.peek());
  }
}

define("my-counter", Counter);
```

## staticMethod:define

Registers `ctor` as the custom element `name`, unless that name is already
registered. A second call with the same name does nothing, even with a
different class, so importing a module twice (or from two bundles) doesn't
throw. Every Aster element module calls it for its own tag, so importing
`@getaster/elements` defines them all.

- `name`: the tag, which must contain a hyphen, such as `"my-counter"`.
- `ctor`: the element class.

```ts
import { define } from "@getaster/elements";

define("my-counter", Counter);
```

## staticMethod:each

Returns a lit-html directive for a `${}` position in the template.

- `items`: the list to render.
- `key`: a stable, unique key for each item, such as its record key. lit uses
  it to move existing DOM rather than rebuild it when the order changes.
- `view`: builds one item's template.

The cost of tracking: any signal one item's view reads re-renders the whole
list when it changes. For long lists render only the visible items, as
[[class:Grid]] does.

```ts
import { AsterElement, define, each, type View } from "@getaster/elements";
import type { Collection, Entity } from "@getaster/data";
import { html, nothing } from "lit-html";

class PeopleList extends AsterElement {
  readonly #people = this.prop<Collection | undefined>(undefined);
  get people(): Collection | undefined {
    return this.#people.value;
  }
  set people(v: Collection | undefined) {
    this.#people.value = v;
  }

  protected render(): View {
    const people = this.#people.value;
    if (!people) return nothing;
    // Unloaded rows are undefined; show the loaded ones.
    const loaded = people.items.value.filter((p): p is Entity => p !== undefined);
    return html`<ul>
      ${each(loaded, (p) => String(p.id), (p) => html`<li>${p.name}</li>`)}
    </ul>`;
  }
}
define("people-list", PeopleList);
```

## staticMethod:provideScope

Elements under `el` that call [[staticMethod:scopeOf]] find this scope unless
a nearer one is provided. Provide it before the element's children connect,
for example at the start of `connectedCallback` before calling `super`.
Calling it again on the same element replaces the scope; elements that
already looked it up keep the one they found.

- `el`: the element the scope belongs to.
- `scope`: the [[class:PageScope]], usually a `child()` of the parent's.

## staticMethod:read

Reads a [[type:Bindable]]: the signal's `value` if it's a signal, otherwise
the value itself. Called inside `render()`, reading a signal makes it a
dependency, so the element follows it. A value counts as a signal when it's
an object with `peek` and `subscribe`.

- `value`: a plain value or a signal of one.

Returns the current value.

```ts
import { AsterElement, define, read, type Bindable, type View } from "@getaster/elements";
import { html } from "lit-html";

class Spinner extends AsterElement {
  readonly #busy = this.prop<Bindable<boolean>>(false);
  get busy(): Bindable<boolean> {
    return this.#busy.value;
  }
  set busy(v: Bindable<boolean>) {
    this.#busy.value = v;
  }

  protected render(): View {
    const busy = read(this.#busy.value); // tracked, whether a value or a signal
    return html`<span class="spinner" ?hidden=${!busy} aria-busy=${busy ? "true" : "false"}></span>`;
  }
}
define("my-spinner", Spinner);
```

## staticMethod:scopeOf

Walks up from `el` through its parents, and out of shadow roots to their
hosts, and returns the first scope given with [[staticMethod:provideScope]].
Returns `undefined` when there is none, for example when the element isn't in
the document yet.

- `el`: where to start; the element itself is checked first.

## type:Bindable

Used for properties an owner often wants to drive from state, such as
[[attr:Button.busy]], [[attr:Tabs.items]] and [[attr:Tabs.value]]. Pass a
signal and the element follows it without being set again; pass a plain
value and set the property again to change it. Elements read either with
[[staticMethod:read]].

```ts
import { signal } from "@preact/signals-core";
import { html } from "lit-html";

const saving = signal(false);
html`<aster-button .label=${"Save"} .busyLabel=${"Saving…"} .busy=${saving}></aster-button>`;
// Later: saving.value = true; the button shows "Saving…" without a re-render of its owner.
```

## type:View

What `render()` returns and what template-valued properties take: a lit-html
`TemplateResult` from `html```, or lit's `nothing` for no content.
Properties such as [[attr:Dialog.content]], [[attr:Window.content]],
[[attr:Field.trailing]] and [[attr:Button.icon]] are `View`s.

## constant:styles

A lit directive for an element part that sets inline style properties through
the CSSOM, from the first render. A `style` attribute is parsed text, which a
strict `style-src-attr` Content Security Policy blocks; CSSOM writes are not.
Use it where lit's `styleMap` would emit attribute text.

- `entries`: a `StyleEntries` object from a CSS or custom property name to a
  value. `null`, `undefined`, `false` and `""` leave a property unset.

It owns only the properties it was given on that element. A property it stops
being given is removed, unless the host has since set it to something else.

```ts
html`<div ${styles({ "anchor-name": "--menu", "--depth": 2 })}></div>`;
```

## staticMethod:setMotion

Turns motion off for the whole app, for a kiosk or a test run, or lifts
that switch. `"on"` doesn't override the operating system's reduced-motion
setting or a person's choice through [[staticMethod:followMotion]].

- `motion`: `"on"` or `"off"`.

```ts
import { setMotion } from "@getaster/elements";

setMotion("off");
```

## staticMethod:followMotion

Call once at startup to offer people a choice, as
[[staticMethod:followScheme]] does for Dim. The choice is `"off"`, which
reduces motion in this tab, or `"system"`, which follows the operating
system again. It survives reloads and back-forward navigation in the tab.
There is no `"on"`: it couldn't override the operating system, so it
would mean the same as `"system"`.

| Option | Behaviour |
|---|---|
| `storageKey` | Defaults to `aster-ui-motion`. Give independent apps on the same origin different keys. |
| `onChange` | Receives the page's motion, `"on"` or `"off"`, on initialisation and whenever it changes. |

The result has `choice` (`"off"` or `"system"`), `choose(value)` and
`dispose()`. Present it as one checkbox:

```ts
import { followMotion } from "@getaster/elements";

const motion = followMotion();
reduceMotion.checked = motion.choice === "off";
reduceMotion.addEventListener("change", () => motion.choose(reduceMotion.checked ? "off" : "system"));
```

## staticMethod:motionAt

Returns `"on"` or `"off"` for an element, by the same rules as the CSS
factors (below). Check it before starting a Web Animation or a smooth scroll.

- `element`: defaults to the document's root element.
- `effect`: optional, a [[type:MotionEffect]]. That effect must also be on
  at `element` (see Effects under [[staticMethod:motionAt]]).

```ts
import { motionAt } from "@getaster/elements";

panel.scrollIntoView({ behavior: motionAt(panel) === "on" ? "smooth" : "instant" });
if (motionAt(list, "reorder") === "on") playMyReorder(list);
```

### The preference

One preference governs every Aster animation. It is on by default and
follows the operating system. Each source below can only turn motion off,
and the first three win over everything after them:

1. The operating system asks for reduced motion.
2. The app turns motion off with [[staticMethod:setMotion]].
3. The person turns it off for the tab through [[staticMethod:followMotion]].
4. A composition whose definition sets `appearance: { motion: off }` turns
   it off for everything it shows (see [[class:Composite]]).
5. An element's [[attr:AsterElement.motion]] turns it off for its subtree,
   or back on below an ancestor's `"off"`. The nearest element that sets
   it decides.
6. Otherwise it is on.

### Effects

Some animations are effects that can be turned off by themselves while the
rest of the motion plays. Each is a [[type:MotionEffect]]:

| Effect | What plays |
|---|---|
| `reorder` | Records move to their new places, or crossfade, when a deliberate sort, filter or grouping rearranges them, a grid group opens or closes, or a saved edit moves a row (see [[staticMethod:deliberate]] and [[class:Grid]]). |
| `switch` | Two views of the same records crossfade around the selected record (see [[staticMethod:switchViews]]). |

An effect plays only where motion plays. Within that, the nearest element
that sets the effect decides, and it is on when none does. A composition's
`appearance.motion` sets the effects its components inherit (see
[[class:Composite]]); a component's own [[attr:AsterElement.motion]] can
turn an effect back on below it, or off. No effect setting can restore
motion that is off.

```yaml
appearance:
  motion:
    effects: { switch: off }      # the whole app switches views at once
children:
  devices:
    type: Grid
    props:
      motion: { effects: { switch: on } }   # except this one
```

Motion explains a change; it never delays one. The change is committed to
the DOM, focus and ARIA first, and nothing is made inert while an
animation plays. When motion turns off, Aster's running animations in that
scope finish at once.

### In CSS

Every Aster duration is multiplied by two factors, so a
custom theme's durations are kept when motion is on and become `0s` when
it is off. Multiply your own durations by them to follow the same switch:

```css
.invoice-row { transition: background calc(var(--aster-t-micro) * var(--aster-motion) * var(--aster-motion-page)); }
```

`--aster-motion` is `0` or `1`, set by the nearest element with a `motion`
of its own. `--aster-motion-page` is internal: it is `0` everywhere when
the operating system, the app or the session turns motion off, and
throughout a composition whose appearance turns it off. Animations
that don't use the factors are yours, and Aster never stops them.

### In script

Call `motionAt` before starting an animation, or follow `motion` in a custom component's [[object:ComponentEnvironment]].

## attr:AsterElement.motion

Motion for this element and everything inside it. Every Aster element has
it, and it is available as a YAML property on every component.

- `"inherit"` (default): follows the nearest ancestor that sets it.
- `"off"`: no Aster motion here or below.
- `"on"`: motion again below an ancestor's `"off"`, such as one grid that
  should animate inside a panel that doesn't. It never overrides the
  operating system, the app's [[staticMethod:setMotion]] or the session's
  choice.

```ts
panel.motion = "off";
grid.motion = "on";
```

Give a [[object:MotionOptions]] object to set single effects as well; a
scalar is shorthand for `{ enabled }`. The property reads back as set.

```ts
tiles.motion = { effects: { reorder: "off" } };          // tiles stop moving, everything else plays
table.motion = { enabled: "on", effects: { switch: "on" } };
```

```yaml
props:
  motion: { effects: { reorder: off } }
```

An unknown effect or value is refused with its path, such as
`aster-tile-grid.motion.effects.fade: expected inherit, off or on, or { enabled, effects: { reorder, switch } } with those values`.
YAML validation reports the same path with a more specific reason, such as
`effects.fade: unknown effect; expected reorder or switch`.

The contextual hierarchy preview takes the same values. Its entry effect is
a separate `entry` property
([guide](../guide/fields-and-layouts.md#preview-contextual-navigation));
for compatibility, setting its `motion` to `"none"` or `"slide"` sets
`entry` and leaves its motion setting unchanged.

## type:MotionEffect

`"reorder"` or `"switch"`: an animation that can be turned off by itself.
See Effects under [[staticMethod:motionAt]].

## object:MotionOptions

The structured form of [[attr:AsterElement.motion]].

- `enabled`: `"inherit"` (default), `"off"` or `"on"`, as the scalar form.
- `effects`: for each [[type:MotionEffect]], `"inherit"` (default), `"off"`
  or `"on"`.

## object:AppMotionOptions

The structured form of a composition's `appearance.motion`.

- `enabled`: `"system"` (default) or `"off"`, as the scalar form.
- `effects`: for each [[type:MotionEffect]], `"on"` or `"off"`; what the
  composition's components inherit.

## constant:motionContract

The `motion` property contract every registered component gets from
[[staticMethod:compositeElement]]. A component that replaces `motion` with
its own contract can accept these values too by calling
`motionContract.validate(value)`, which returns true or throws with the path
of the mistake, and reusing `motionContract.schema`.

## staticMethod:switchViews

Switches between two views of the same records, such as a table and tiles.
Call it in place of removing the outgoing view, then call `into` on the
result once the incoming view is in the document with focus and selection
in place.

- `outgoing`: the view being replaced. It leaves the document at once.
- `options.anchor`: optional, the key of the record to keep still, usually
  the selected one. Aster's collection views mark each record with its key
  as `data-key`.

Where the `switch` effect plays at `outgoing` (see Effects under [[staticMethod:motionAt]]), a
still picture of the outgoing view stays over the incoming one, inert and
hidden from assistive technology, and fades out while the incoming records
fade in. The anchor record is there at once. Nothing moves, scales or
staggers. Otherwise the switch is instant. A newer switch in the same
container ends the previous one, and the still picture never outlives a
second.

```ts
import { switchViews } from "@getaster/elements";

async function show(next: HTMLElement, previous: HTMLElement) {
  const change = switchViews(previous, { anchor: selection.keys.value.at(-1) });
  outlet.append(next);
  await next.focusKey?.(activeKey);
  change.into(next);
}
```

## object:ViewSwitch

What [[staticMethod:switchViews]] returns.

## method:ViewSwitch.into

Plays the change into `incoming`. Call it after the incoming view is in the
document, focused and selected; the motion never delays any of that. If a
newer switch has started, or `incoming` isn't in the document, it ends the
change without playing it.

## staticMethod:morph

Runs `change` inside a document view transition, so a container with a CSS
`view-transition-name` morphs rather than cross-fades. The browser applies
the change asynchronously, after capturing the old state, and the page
takes no input until the transition ends, so prefer committing the change
directly and animating with Web Animations. With no View Transitions
support, or when motion is off at the root (see [[staticMethod:motionAt]]),
`change` runs at once with no animation.

- `change`: the DOM change, run synchronously, such as setting a signal
  that an element renders from.

```ts
import { morph } from "@getaster/elements";

morph(() => {
  step.value = "confirm";
});
```

## staticMethod:setScheme

Sets `data-scheme` on the document's root element, which the identities'
dark rules key on. The change is immediate; the page's colours then fade
over `--aster-t-scheme`, which is `0s` when motion is off.

- `scheme`: `"light"` or `"dark"`.
- `animate`: `false` to switch without the fade, for example when
  applying a saved choice at start-up. Default `true`.

Use [[staticMethod:followScheme]] to track the system and remember a manual choice across pages.

## staticMethod:followScheme

Call once at application startup. The function sets `data-scheme` on the document root and listens for changes to the system colour scheme.

All options are optional.

| Option | Behaviour |
|---|---|
| `storageKey` | Defaults to `aster-ui-scheme`. Pages on the same origin share a choice within a tab when they use the same key. Give independent apps different keys. |
| `preview` | Shows `"light"` or `"dark"` on this page without saving it. Takes precedence over the tab’s choice and the system until you call `choose`. |
| `onChange` | Receives `"light"` or `"dark"` on initialisation and each time a scheme is applied. Use it to update the lamp control. |

```ts
import { followScheme } from "@getaster/elements";

const appearance = followScheme({
  storageKey: "invoices-scheme",
  onChange: scheme => { lamp.pressed = scheme === "dark"; },
});
lamp.addEventListener("click", () => {
  appearance.choose(lamp.pressed ? "light" : "dark");
});
```

The returned object has two methods.

- `choose("light")` and `choose("dark")` end the preview and save the choice in `sessionStorage`. `choose("system")` ends the preview, clears the saved choice and resumes following the system immediately.
- `dispose()` removes both listeners when the app unmounts. The current scheme and saved choice stay in place.

On a `pageshow` event with `persisted` set, the page has returned from the browser’s back/forward cache. The helper reads the tab’s latest preference again. An active preview still takes priority. If storage is unavailable, manual choices last only while this page is in memory.

## staticMethod:claimInset

Claims one of the measured viewport inputs, `"--aster-measured-keyboard"`,
`"--aster-measured-pan"` or `"--aster-measured-title-bar"`. Returns an `InsetClaim` with `set(px)`, which
sets the claim's value in CSS pixels, and `release()`, which gives the claim
up. See [viewport insets](#viewport-insets).

## staticMethod:platformSupport

Reports the features Aster's elements need that the current browser lacks.
Call it in the browser at start-up. It checks the required CSS syntax and
browser APIs on the first call and reuses that result. It reports whether each
feature is available; test overlay placement in the WebViews your application
uses. Elements do not call it. [Supported platforms](../guide/supported-platforms.md) lists the
minimum versions.

Returns `{ supported, missing }`: `supported` is `true` when nothing is
missing, and `missing` lists these names, in this order:

- `anchor-name`, `position-anchor`, `position-area`, `position-try-fallbacks`:
  CSS anchor positioning, used to place popovers against a control and flip
  them at the viewport edge.
- `popover`: the Popover API (`showPopover`).
- `relative-color`: `oklch(from …)`, used by the themes.
- `subgrid`: `grid-template-columns: subgrid`.
- `container-queries`: `container-type`.
- `has`: the `:has()` selector.
- `cascade-layers`: `@layer`.

```ts
import { platformSupport } from "@getaster/elements";

const { supported, missing } = platformSupport();
if (!supported) console.warn(`Aster UI needs a newer engine; missing: ${missing.join(", ")}`);
```

## staticMethod:absoluteTime

By default, the full date and time use `en-GB` and a 24-hour clock. Pass `options.formats` for a different locale and time zone. Use it as the
title or tooltip of a [[staticMethod:relativeTime]], or wherever the page
writes a timestamp itself.

- `iso`: an ISO 8601 timestamp, such as `"2026-10-07T14:57:00Z"`.
- `timeZone`: an IANA time zone, such as `"Europe/London"`. It wins over
  `options.formats`; without either, the browser's own zone.
- `options` (optional): [[object:AbsoluteTimeOptions]].

Text that isn't a timestamp comes back unchanged.

```ts
import { absoluteTime, relativeTime } from "@getaster/elements";
import { html } from "lit-html";

const at = "2026-10-07T13:57:00Z";
html`<time datetime=${at} title=${absoluteTime(at, "Europe/London")}>${relativeTime(at, Date.now())}</time>`;
// title: "Wed 7 Oct 2026, 14:57"
```

To match the grids and forms in a page with regional formats, read the scope's
signal where you render, so the text follows a settings change:

```ts
const formats = scopeOf(element)?.regional?.value;
absoluteTime("2026-12-07T02:09:00Z", undefined, { formats });
// en-US in Los Angeles: "Sun, Dec 6, 2026 at 6:09 PM"
absoluteTime("2026-12-07T00:00:00Z", undefined, { formats, dateOnly: true });
// "Dec 6, 2026"
```

## object:AbsoluteTimeOptions

- `formats`: a [[object:RegionalFormats]]. The locale chooses order, names and
  the 12- or 24-hour clock, and its time zone applies unless `timeZone` is
  given.
- `dateOnly`: only the calendar day the instant falls on, in the zone used.

## staticMethod:languageDirection

The reading direction of a BCP 47 language tag, `"rtl"` or `"ltr"`, from the
script it is written in. An app sets it as `dir` beside `lang` on the root it
translates, and Aster components lay out, mirror and handle arrow keys from the
nearest `dir` above them. A section in another language sets its own. Changing
`dir` updates mounted components in place.

```ts
root.lang = language.value;
root.dir = languageDirection(language.value); // "rtl" for "ar" or "he"
```

In Firefox, a menu, tooltip or other anchored overlay inside a section whose
direction differs from the document's can be misplaced. A page that reads one
way throughout, with `dir` on `<html>`, is placed correctly in every browser.

## staticMethod:createRegionalFormats

Regional formatting settings for a person: a formatting locale and a time
zone, each resolved in turn from their override, the app's default and then
the browser. Returns a [[object:RegionalFormatSettings]]; provide its `resolved`
signal as [[attr:PageScope.regional]].

- `options.defaults`: the app's `{ locale?, timeZone? }`. A setting left out
  follows the browser: the first usable entry in `navigator.languages`, and the
  browser's time zone.
- `options.preference`: `{ store, key }`, a [[class:Preferences]] and an
  account-specific key to keep the overrides under. Without it the overrides
  last as long as the controller.

The locale and time zone resolve independently, so changing one never changes
the other. Values are canonicalised (`"en-us"` becomes `"en-US"`). An invalid
default throws a `RangeError`. A stored value that is no longer usable is
ignored on its own, and that setting falls back. Browser language changes
apply at once. A time-zone change made outside the app applies when the
controller is created again or the person chooses `"browser"` again.

```ts
import { createRegionalFormats, localPreferences } from "@getaster/elements";

const settings = createRegionalFormats({
  defaults: { locale: "en-GB", timeZone: "UTC" },
  preference: { store: localPreferences(), key: `my-app-regional:${accountId}` },
});
settings.setOverrides({ ...settings.overrides.value, locale: "en-US" });
settings.resolved.value; // { locale: "en-US", timeZone: "UTC" }
```

Make one controller per signed-in account. When the account's preferences load
asynchronously, keep the app defaults active meanwhile. Install the account's
controller only if that account and that load are still current, so a slow
load can't replace a newer account's settings. Keep the settings controls
unavailable until it's installed. Saves that are still pending stay with the
store and key that made them.

Within the scope, grids, read-only forms, meters and sparklines also write
numbers, currency amounts and percentages in the locale: with its separators,
grouping, digits and sign, keeping each value's currency, precision and every
digit of a Decimal or Int64. Editable number and date fields also read typed values the region's way, so `1.234,5` is 1234.5 under German formats.

Formatting covers presentation only. Sorting, filtering, selection,
validation, values written back, and the grid's copy and CSV export keep the
raw values. Editable date fields and grid date filters keep their own format
and day-first parsing. Column and field formats, such as a date column's
`style: "iso"`, still win.

## object:RegionalFormatOverrides

`{ locale?: string; timeZone?: string }`. Each is a value or `"browser"`. A
setting left out follows the app's default.

## object:RegionalFormatSettings

- `overrides`: a `ReadonlySignal<RegionalFormatOverrides>`, the person's choices.
- `resolved`: a `ReadonlySignal<RegionalFormats>`. It keeps the same object
  while the resolved values are unchanged.
- `setOverrides(overrides)`: replaces the overrides and saves them. Pass a copy
  of `overrides.value` with one setting changed to change only that one, and
  `{}` to return to the defaults. Throws a `RangeError`, changing nothing, when
  a value isn't a usable locale or time zone. If saving fails, the new choice
  stays in effect and the store's [[attr:Preferences.error]] reports it.

## staticMethod:formatFigure

The one formatter for a number, a currency amount or a percentage, driven by a field's
metadata and a locale. The meter and slider use it for value labels, the grid for a
column's `format`, and the list editor for a column's cells and input; call it wherever
else a figure appears, so that figure reads the way the grid's does.

- `value`: a number, or exact decimal text such as `"1850.50"` (a Decimal or Int64 as
  the service sends it). Text that is not a number comes back
  as it is.
- `format`: an [[object:ValueFormat]], or a function from the value and range to text
  (JavaScript only).
- `context`: a [[object:FigureContext]], naming the field the value came from or the
  range a percent is read against.

Returns text with a real minus sign (−), not a hyphen. A field fills what the format
leaves out: a Decimal's `scale` is its number of places, an integer type shows none,
and a `Measures.ISOCurrency` annotation on the field names the currency. Formatting
uses the format's `locale`, then the context's `locale`, then `en-GB`. A locale changes
separators, grouping, digits, the sign and where a currency or percent sign goes; it
never changes the currency. Standard decimal formatting works directly on the digits of a string and rounds to the configured precision. In `ar-EG`, for example, both the integer and the fraction use local digits. Compact notation, range-based percentages and custom formatter functions convert the input to a JavaScript number first.

```ts
import { formatFigure } from "@getaster/elements";

formatFigure(6200, { style: "currency" });                          // "£6,200"
formatFigure(41_200, { style: "currency", compact: true });         // "£41.2k"
formatFigure("1850.5", { style: "currency" }, { field: price });    // "£1,850.50" (scale 2)
formatFigure(62, { style: "percent" }, { range: { min: 0, max: 100 } }); // "62%"
formatFigure(1234.5, { locale: "de-DE" });                          // "1.234,5"

// Match the page's grids in text the host writes itself.
const locale = scopeOf(element)?.regional?.value?.locale;
formatFigure("1850.5", { style: "currency" }, { field: price, locale }); // de-DE: "1.850,50 £"
```

## object:ValueFormat

How a number reads, as plain data, so a composition catalog can carry it. It is also
what a grid column's `format` takes (with its `kind: "number"`) and what a list
editor column's `format` takes.

## attr:ValueFormat.style

`"decimal"` (default), `"integer"`, `"percent"` or `"currency"`. Without a range,
`percent` writes the value times 100 (`0.25` is "25%"); with a range in the
[[object:FigureContext]] it is the value's position in that range.

## attr:ValueFormat.currency

For `"currency"`: a three-letter ISO 4217 code. Default: the field's currency
annotation, else `"GBP"`.

## attr:ValueFormat.minimumFractionDigits

The fewest decimal places shown, 0 to 20.

## attr:ValueFormat.maximumFractionDigits

The most decimal places shown, 0 to 20. Left out, a Decimal field's scale sets it, an
integer type shows none, and a figure with no field shows up to two (none for a whole
amount of money).

## attr:ValueFormat.smallValues

Optional `"significant"`. If normal rounding would show a nonzero value as zero,
show up to two significant digits instead, trimming insignificant trailing zeros.
For example, with `maximumFractionDigits: 2`, `"0.000031234"` shows as
"0.000031" while `"2.250081"` still shows as "2.25". Percent formatting scales
the value before deciding whether it would round to zero. Currency, locale and
unit formatting still apply. Decimal strings retain exact digits, including
values requiring more than twenty fractional places; these display in plain notation.
Compact notation keeps its usual formatting. Leaving this option out preserves
the configured rounding.

## attr:ValueFormat.compact

Boolean. Short forms such as "£41.2k".

## attr:ValueFormat.unit

Text after the figure, such as "GB".

## attr:ValueFormat.locale

A BCP 47 tag. It wins over a page's regional locale. Default: the context's
`locale`, else `"en-GB"`.

## object:FigureContext

What a figure is read against.

## attr:FigureContext.field

The field the value came from: its type, scale and currency fill what the format
leaves out.

## attr:FigureContext.locale

The page's formatting locale, such as [[attr:PageScope.regional]]'s. A format's own
`locale` wins over it.

## attr:FigureContext.range

`{ min, max }`, for the `"percent"` style: the value's position in the range.

## type:ValueFormatter

A function `(value, range) => string`; JavaScript only.

## staticMethod:relativeTime

Under a minute is "Just now", under an hour "18 min ago", then hours on the
same calendar day, "Yesterday", a short weekday ("Mon") within six days, and
a day and month ("7 Oct") after that. Days are counted in `timeZone`.

- `iso`: an ISO 8601 timestamp.
- `now`: the current time in milliseconds, such as `Date.now()`. Passing it
  keeps the function pure, so a page can re-render on a timer, or tests can
  freeze time.
- `timeZone`: an IANA time zone; the browser's own when omitted.
- `options` (optional): `{ messages, locale }`. `messages` is the page's
  messages, such as `scopeOf(element)?.messages?.value`; the words come from
  its `aster.time` keys (`justNow`, `minutesAgo`, `hoursAgo`, `yesterday`),
  and any key it lacks keeps the English above. `locale` is a BCP 47 tag, such
  as the regional locale, that names the weekday and month; it defaults to
  `en-GB`. Without `options` the text is as described here.

A timestamp in the future reads "Just now". The text has no year, so always
pair it with [[staticMethod:absoluteTime]], as a title or tooltip. Weekday
and month names come from the browser's `Intl.DateTimeFormat`, so they can
differ from [[staticMethod:formatDate]]'s: Chromium writes September as
"Sept", where `formatDate` writes "Sep".

```ts
const now = Date.parse("2026-10-07T15:15:00Z");
relativeTime("2026-10-07T14:57:00Z", now, "UTC"); // "18 min ago"
relativeTime("2026-10-07T09:00:00Z", now, "UTC"); // "6 h ago"
relativeTime("2026-10-06T09:00:00Z", now, "UTC"); // "Yesterday"
relativeTime("2026-10-03T09:00:00Z", now, "UTC"); // "Sat"
```

## constant:TOKENS

Token names by role, without the `--aster-` prefix: `type`, `surfaces`,
`text`, `edges`, `accent`, `status`, `identity`, `elevation`, `shape`,
`motion`, `toast` and `light`. An identity must define every one of them in
its light rule; its dark rule (`:root[data-scheme="dark"]`, or the
identity's own) overrides only what changes. The element stylesheets use
no `--aster-` property outside this list, [[constant:DENSITY]] and
[[constant:COMPONENT_VARS]].

Use the tokens in your own CSS so app screens follow the identity and scheme:

```css
@layer app {
  .summary-card {
    background: var(--aster-surface);
    color: var(--aster-text);
    border-radius: var(--aster-r-card);
    box-shadow: var(--aster-e1);
  }
}
```

## constant:TOKEN_NAMES

Every name in [[constant:TOKENS]] as a full custom property name, such as
`--aster-accent`. Useful for checking that a theme is complete in the page as
loaded:

```ts
import { TOKEN_NAMES } from "@getaster/elements";

const style = getComputedStyle(document.documentElement);
const missing = TOKEN_NAMES.filter((name) => style.getPropertyValue(name).trim() === "");
if (missing.length) console.warn("Theme is missing", missing);
```

## constant:DENSITY

The names without the `--aster-` prefix, and their values in each density:

| Token | Sets | Dense | Standard | Comfortable | Consumer |
|---|---|---|---|---|---|
| `ctl` | Control height | 26px | 30px | 38px | 3rem |
| `ctl-tight` | Controls inside grids | 22px | 26px | 32px | 2.5rem |
| `pad-y` | Vertical padding of grid cells | 3px | 9px | 12px | 14px |
| `pad-x` | Inline padding of grid cells, headers and grid bars | 6px | 12px | 12px | 16px |
| `row-y` | Vertical padding of single-line rows: menu items, options, tabs, nav items | 3px | 6px | 9px | 12px |
| `pad` | Padding of panels and bars | 8px | 12px | 16px | 1.125rem |
| `gap` | Space between fields | 10px | 14px | 18px | 1.25rem |
| `type-step` (not on a coarse pointer by default) | Added to the body text size and to each smaller text size | 0px | 0px | 1px | up to 1rem |
| `line-trim` | Taken from each unitless line height, so a row keeps its height when the text grows | 0 | 0 | 0.1 | 0 |

The base stylesheet defines them for each value of `data-density` on the root
element. A theme doesn't set them. Use them in your own CSS so app layout
moves with the elements. The same tokens apply below any element that sets `data-density`:

```css
.toolbar { padding: var(--aster-pad); gap: var(--aster-gap); min-height: var(--aster-ctl); }
```

## constant:DENSITIES

The values `data-density` accepts on the root element or any other:
`"dense"`, `"standard"`, `"comfortable"` and `"consumer"` (3rem controls,
rem text, chosen only on request). People see these as Dense, Standard, Light
(for `comfortable`, always labelled as a density) and Consumer. `"compact"`, the earlier name of
`"dense"`, still works in CSS, in YAML and in stored preferences; read a
stored value through [[staticMethod:normaliseDensity]]. Without the attribute the page is
standard, or comfortable on a coarse pointer (a touch screen). Density
belongs to the person, so keep their choice rather than tying it to a theme.

Set it with [[staticMethod:setDensity]] and keep the person's choice
yourself:

```ts
import { normaliseDensity, setDensity, type Density } from "@getaster/elements";

function chooseDensity(d: Density): void {
  setDensity(document.documentElement, d);
  localStorage.setItem("density", d);
}

setDensity(document.documentElement, normaliseDensity(localStorage.getItem("density")));
```

## constant:DENSITY_ALIASES

Earlier density names and the one each now means: `{ compact: "dense" }`.

## constant:TYPE_ROLES

The text roles: `title`, `panel`, `section`, `record`, `support`, `label`,
`value`, `action`, `action-2` and `reading`. Each has `--aster-type-<role>` for its size
and `--aster-line-<role>` for its line height, set by every density. Shared
renderers use them (field label, hint and error, section and panel headings,
buttons, record names and details in list, tile and picker rows), so callers
set no font sizes. `reading`, for text read at length such as a conversation's
messages, is the theme's body size with a looser line height, plus the
density's type step.

## staticMethod:normaliseDensity

`normaliseDensity(value)` returns the canonical density for a name or an
alias, and `undefined` for anything else. Use it on a stored preference.

```ts
normaliseDensity("compact"); // "dense"
```

## staticMethod:setDensity

`setDensity(element, density)` sets an element's own `data-density`, so it
and everything inside it take that density; `undefined` removes it, and the
element inherits again. It accepts the names in [[constant:DENSITIES]] and
the aliases, and throws a `RangeError` for anything else. It stores nothing:
keeping the person's choice is the application's. Containers with a
`density` property, such as a form, section or dialog, set it the same way.

```ts
setDensity(document.documentElement, "comfortable");
setDensity(panel, undefined); // inherit again
```

## staticMethod:densityOf

`densityOf(node)` returns the density in force for a node: the nearest
`data-density` above it, else standard, or comfortable on a coarse pointer.
A popup opened from a node stays inside its subtree, so it takes the same density.

```ts
densityOf(button); // "comfortable"
```

## constant:DENSITY_NAMES

Every name in [[constant:DENSITY]] as a full custom property name, such as
`--aster-ctl`.

## constant:COMPONENT_VARS

Component styling options, grouped by component. Unlike [[constant:TOKENS]],
an identity need not define them: `base.css` gives each a default, and an app
may set one on a placement to tune that component.

| Component | Variable | Default | Sets |
|---|---|---|---|
| Form | `--aster-form-label-width` | `9rem` | Label column when labels sit beside controls |
| Grid | `--aster-grid-header-height` | `calc(var(--aster-pad-y) * 2 + 16.8px)` | Header cell minimum height |
| Grid | `--aster-grid-toolbar-height` | `auto` | Toolbar minimum height; follows content by default |
| Grid | `--aster-grid-row-min-height` | `auto` | Record cell minimum height; a floor, not a fixed height |
| Grid | `--aster-grid-tree-indent` | `18px` | Indent per tree level |
| Grid | `--aster-grid-summary-height` | `auto` | Summary bar minimum height |
| Grid | `--aster-grid-overscroll` | `contain` on scrollable axes inside `.aster-app`, otherwise `auto` | Scroll chaining at the Grid viewport edges |
| TileGrid | `--aster-tile-grid-overscroll` | `contain` | Scroll chaining at the virtual viewport edges. See [[attr:TileGrid.virtualized]]. |
| Listbox | `--aster-listbox-selected-fill` | `var(--aster-accent-soft)` | Background of the selected row |
| Menu | `--aster-menu-cell-height` | `auto` | Menu item minimum height |
| Menu | `--aster-menu-icon-size` | `14px` | Menu icon size; the icon cell adds 2px |
| Window | `--aster-window-header-height` | `calc(var(--aster-ctl) + var(--aster-pad) - 1px)` | Title bar minimum height (windows and sections) |
| Window | `--aster-window-title-size` | `13.5px` | Title bar heading size (windows and sections) |
| Window | `--aster-window-control-size` | `calc(var(--aster-ctl) - 2px)` | Title bar button size (windows and sections); 44px on a coarse pointer |
| Window | `--aster-window-inset` | `14px` | Side inset of the title, footer and status bar, and by default the body, so they stay aligned |
| Window | `--aster-window-body-padding-block` | `var(--aster-pad)` | Window body padding above and below the content |
| Window | `--aster-window-body-padding-inline` | `var(--aster-window-inset)` | Window body padding beside the content; `0` lets content such as a canvas run to the edges |
| Dialog | `--aster-dialog-max-width` | `100%` | Panel maximum width, also bounded by the viewport |
| Conversation | `--aster-conversation-measure` | `76ch` | Longest line of message text; `none` fills the entry. The email card is 2ch wider |
| Conversation | `--aster-conversation-pad-inline` | `24px` | Inline space of the conversation history, header and composer; up to 16px when narrow |
| Conversation | `--aster-conversation-pad-block` | `16px` | Block space above the history; header and composer derive theirs from it |
| Scrollbar | `--aster-scrollbar-clearance` | `16px` | Space controls at a scroller's inline end keep clear of an overlay scrollbar, which takes pointer events over that strip while it shows after a scroll |

Size defaults can follow density through the referenced variables. A size of
`auto` follows the content. Setting a length can impose a floor on row and menu
heights or a cap on dialog width. A page may scope a value to one placement,
such as a compact window grid:

```css
.helpdesk-grid {
  --aster-grid-row-min-height: 28px;
  --aster-grid-tree-indent: 12px;
}
```

The tile sizing variables keep their existing names and are documented in the
tiles reference: `--tile-min-width`, `--tile-gap`, `--tile-height`,
`--tile-viewport-height`, `--tile-media-height` and `--tile-image-fit`. The
grid also writes stable internal intent variables that a page may read but not
set: `--grid-columns` (the column track list), `--frozen-N` (each frozen
column's sticky offset), `--level` (a row's zero-based depth) and
`--stack-grow` (stack growth intent). They are not part of the theme contract
and may change with a component's own layout.

## constant:COMPONENT_VAR_NAMES

Every name in [[constant:COMPONENT_VARS]] as a full custom property name, such
as `--aster-grid-header-height`.

## constant:HOST_VAR_NAMES

The custom properties an application sets to tell an element about its host,
outside a theme: `--aster-title-bar-inset-start` and `-end`, the room a native
shell reserves in the title bar, and `--aster-host-inset-top`, `-right`,
`-bottom` and `-left`, the host's viewport insets. `aster-lint` accepts them in
application CSS.

## constant:actionIcons

Import `actionIcons` from `@getaster/elements` for familiar toolbar and row
actions, including `copy`, `refresh`, `columns`, `edit`, `remove`, `sort`,
`filter`, `advancedFilter`, `grip`, `save`, `revert` and `cancel`, and `table`
and `tiles` for switching a collection between a table and tiles. Each SVG
relies on the containing control to supply its accessible name. See them all,
with their names, and a working table and tiles switch in
[Share data between table and tile views](../guide/shared-collection-views.md#switch-views-with-the-table-and-tiles-icons).

Prefer these icons for compact toolbars and repeated row actions. Keep visible
text for decisions, outcomes and dialog confirmations. Choose Save presentation
for its context rather than treating every Save action alike.

```ts
import { actionIcons } from "@getaster/elements";
html`<aster-button .icon=${actionIcons.refresh} .label=${"Refresh"}
  .labelled=${false} @click=${refresh}></aster-button>`;
```

For a view switch, use two toggle buttons in a labelled group, with
`pressed` on the current view:

```ts
html`<div role="group" aria-label="View">
  <aster-button .icon=${actionIcons.table} .label=${"Table"} .labelled=${false}
    .pressed=${view === "table"} @click=${() => show("table")}></aster-button>
  <aster-button .icon=${actionIcons.tiles} .label=${"Tiles"} .labelled=${false}
    .pressed=${view === "tiles"} @click=${() => show("tiles")}></aster-button>
</div>`;
```

Button's `label` remains its accessible name and hover text when `labelled` is
false. Grid `rowControls` use `{ label, icon, run }`; pass these same icon views.
