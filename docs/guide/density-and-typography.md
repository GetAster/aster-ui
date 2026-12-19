# Density and typography

Density is how much room an interface takes: control heights, the padding of
rows and panels, the space between fields and the size of text. Aster UI has
four densities, and every element follows the one in force, so a person can
choose how tightly their screen is packed without any element being redrawn by
hand. Typography follows the same choice through a short set of text roles.

Density belongs to the person and the screen, not to your theme. A theme sets
colours, typefaces, shape and motion; density sets sizes and space. The two are
independent, so any theme works at every density.

## Try the four densities

Switch the example between Dense, Standard, Light and Consumer. The form, its
buttons and the list stay the same; only the density changes. Use the scheme
picker at the top of this page to see it in the dark too.

```embed
src: ../playground/density.html?embedded=1
title: One form and list shown at a chosen density
```

**Light** is the visible name of the `comfortable` density, an easier target
for touch with a little more room. It has nothing to do with the light colour
scheme, which is set separately. Where the interface shows density it is always
labelled as such, for example "Density: Light".

## When to use each density

| Density | Visible name | Value | Use it for |
|---|---|---|---|
| Dense | Dense | `dense` | Expert tools where seeing more rows matters more than comfort: ledgers, logs, back-office grids used with a mouse. |
| Standard | Standard | `standard` | The default for desktop applications. A good balance for mixed forms, grids and navigation. |
| Light | Light | `comfortable` | Touch screens and shared tablets, or any screen where people tap rather than point. It is the default on a coarse pointer when nothing has been chosen. |
| Consumer | Consumer | `consumer` | Applications for the general public: 3rem controls and text in `rem` that follows the user's browser font size. It is chosen only on request and is never a default. |

Without a choice, a page is Standard, or Light on a touch screen. Let people
change it and keep their choice; do not tie it to a theme or role.

`compact` is the earlier name of `dense` and still works everywhere: in CSS, in
YAML and in a stored preference. Pass a stored value through
`normaliseDensity` before using it, so an old `compact` becomes `dense` and an
unknown value becomes `undefined`.

```ts
import { DENSITIES, normaliseDensity } from "@getaster/elements";

type Density = (typeof DENSITIES)[number];

const saved = normaliseDensity(localStorage.getItem("density"));
document.documentElement.dataset.density = saved ?? "standard";

function choose(density: Density): void {
  document.documentElement.dataset.density = density;
  localStorage.setItem("density", density);
}
```

Name the choices in your own interface with the visible names above, and put the
word "Density" in the control's label, so that "Light" is never mistaken for a
colour scheme.

## Change density for one part of a page

`data-density` works on any element, not only the root. The nearest one wins and
ends with its subtree, so a part of the page can be denser or looser than the
rest. This is how a dense grid sits inside a Light workspace, or a Consumer
sign-in form inside a Standard application.

Popups opened from inside a scope, such as pickers, menus, date panels and
tooltips, stay in their opener's subtree and take its density.

Form, Section, Window, Dialog and Dashboard have a `density` property that sets
`data-density` on the host. `undefined`, the default, inherits. Setting it never
changes the person's saved preference.

```ts
const form = document.querySelector("aster-form")!;
form.density = "comfortable"; // this form and everything in it

const panel = document.querySelector("aster-section")!;
panel.density = "dense";      // a denser section inside that form
```

In a YAML composition the same property is a prop on the child:

```yaml
children:
  details:
    type: Form
    props:
      density: comfortable
      model: { ref: model.editor }
      sections:
        - title: Device details
          density: dense
          items: [name, owner]
```

An unknown name is rejected: the property throws a `RangeError`, and the YAML
validator reports the list of valid choices.

## Typography roles

Text size follows the job the text does, not a fixed pixel value. Ten roles
cover what the elements draw. Each has a size token `--aster-type-<role>` and a
line height token `--aster-line-<role>`, and every density defines them all.

| Role | Used for |
|---|---|
| `title` | A page or workspace title. |
| `panel` | The heading of a panel or window. |
| `section` | A section heading inside a form. |
| `record` | The name of a record in a list, tile or picker row. |
| `support` | The detail line under a record name, and hints. |
| `label` | A field label and a column header. |
| `value` | What a field shows or holds. |
| `action` | A button's text. |
| `action-2` | A secondary or smaller action. |
| `reading` | Text read at length: a message, an email or an article body. |

`record`, `support`, `value` and `action` are `1em`: they inherit the size of
the text around them, which is the density's body size. The others are set per
density, so a title, a section heading and a label all change together when the
density does.

`reading` is your theme's body size (`--aster-font-size`) with a looser line
height than `--aster-line`, whatever size the text around it has. Light adds its
step, and Consumer reads at the person's root size, so your theme tunes reading
text through its body size and needs no tokens of its own for it.

Use the roles in your own CSS where you draw the same kind of text, so it moves
with the elements and with the person's choice:

```css
.order-title { font-size: var(--aster-type-panel); line-height: var(--aster-line-panel); }
.order-note  { font-size: var(--aster-type-support); line-height: var(--aster-line-support); }
```

Set no font sizes on shared controls and renderers: they already use the roles.
Messages and email bodies in a conversation use `reading`. A surface with its
own printed scale, such as invoice paper, keeps it.

## The sizes that follow density

Nine space and size tokens change with density. Use them in your own layout
and it moves with the elements.

| Token | Sets | Dense | Standard | Light | Consumer |
|---|---|---|---|---|---|
| `--aster-ctl` | Control height | 26px | 30px | 38px | 3rem |
| `--aster-ctl-tight` | Controls inside grids | 22px | 26px | 32px | 2.5rem |
| `--aster-pad-y` | Vertical padding of grid cells | 3px | 9px | 12px | 14px |
| `--aster-pad-x` | Inline padding of grid cells and headers | 6px | 12px | 12px | 16px |
| `--aster-row-y` | Vertical padding of single-line rows | 3px | 6px | 9px | 12px |
| `--aster-pad` | Padding of panels and bars | 8px | 12px | 16px | 1.125rem |
| `--aster-gap` | Space between fields | 10px | 14px | 18px | 1.25rem |
| `--aster-type-step` | Added to body and smaller text | 0px | 0px | 1px | up to 1rem |
| `--aster-line-trim` | Taken from line heights so a row keeps its height | 0 | 0 | 0.1 | 0 |

```css
.toolbar { padding: var(--aster-pad); gap: var(--aster-gap); min-height: var(--aster-ctl); }
```

## Write a theme that respects every density

A theme is a set of `--aster-` tokens in the `aster.identity` layer. The
[themes guide](themes.html) covers the file itself. To work with every density:

**Own the right tokens.** A theme owns colour, typefaces (`--aster-font-ui`,
`--aster-font-figure`, `--aster-font-mono`), the body size and line height
(`--aster-font-size`, `--aster-line`), weights, shape, elevation and motion.
Density owns the nine tokens above and the role tokens. Do not set them in a
theme: a value there would apply at one density and be wrong at the others.

**Set the body size as the base, and use relative sizes.** Every density
derives its text from your `--aster-font-size`, so a Harbour theme at 14px is
Harbour at every density. Express your own extra sizes in `em` or `rem`, or with
the role tokens, never as fixed pixels, so they scale with the density.

**Do not set geometry in theme CSS.** Control heights, paddings and gaps come
from density. A theme that fixes a pixel height will break Dense and Consumer.

**Resolve formulas where they are used.** A custom property that is a formula of
others is worked out where it is declared. If you declare a formula on an
element inside a density scope, declare it in that scope, not on the root, or it
will keep the root's density.

**Test all four.** Load the theme, then set `data-density` on the root to each
of `dense`, `standard`, `comfortable` and `consumer`, in the light and dark
schemes. Check that text is not clipped, that controls keep their height, that
a long label still fits, that focus rings are visible and that contrast holds.
Then put a `data-density` scope inside the page and check that the nested part
follows it. The example above is a quick place to start.

## See also

- [Theming](themes.html) for the token contract and writing a theme.
- The element reference for `DENSITIES`, `TYPE_ROLES`, `normaliseDensity`,
  `densityOf` and the `density` property of each container.
