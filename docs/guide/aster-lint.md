# Check an application with aster-lint

Aster UI provides elements for the controls an application needs: buttons,
fields, checkboxes, selects, grids, dialogs, tabs and navigation. They share
binding, validation, keyboard behaviour, states and themes. A hand-made control
works on the day it is written but falls out of step: it misses a state, a theme
or an accessibility rule the element already handles.

`aster-lint` checks an application's templates, HTML and CSS for those
shortcuts. Each finding names the Aster element to use instead and its entry in
the [reference](../reference/). Where no element fits, a comment silences the
finding and records why, so the exceptions stay visible and can be reported as
gaps. An application class name or custom styling does not exempt a control.

## Run it

`aster-lint` ships with `@getaster/elements`. Point it at the application's
source and page files:

```sh
bunx aster-lint src index.html
bunx aster-lint --theme src/brand-theme.css src   # a theme file may set tokens
bunx aster-lint --allowances src                  # also list every silence
bunx aster-lint --error css-font-size src         # make a recommendation fail the run
```

It reads `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.mts`, `.cts`, `.html`, `.htm`,
`.astro`, `.css` and `.ui.yaml` / `.ui.yml` / `.ui.json` composition files.
A directory scan skips `node_modules`, `dist`, `build`, `coverage`, `out`,
hidden directories, and the test and declaration files described below. It
exits with 1 when it finds a problem, so it can run in a pre-commit hook or CI:

```json
{ "scripts": { "lint": "aster-lint src index.html", "build": "bun run lint && bun scripts/build.ts" } }
```

A run that checks nothing fails instead of passing quietly. If no supported
file is found under the paths, or a path you name is a file type it does not
read (such as `.png` or `.md`), `aster-lint` says so on standard error and exits with 2. The message
names the paths and the supported endings. When you name several paths, it
still checks the supported files, lists every unsupported one and then exits
with 2.

JavaScript and TypeScript test files are never checked: names ending in `.test`
or `.spec` followed by `.ts`, `.tsx`, `.js`, `.jsx`, `.mts`, `.cts`, `.mjs` or
`.cjs`. Neither are `.d.ts` declarations. A directory scan leaves these files
out silently. One you name explicitly, as a lint-staged or glob file list does,
is skipped with a note on standard error ("skipped N test or declaration
files"), and the exit code is the result for the files that were checked. If
every file you named is one of these, nothing was checked, so the run exits 2
and says why; a directory that holds only such files exits 2 as well. Other
supported files are checked even when their names contain `.test.` or `.spec.`,
such as `widget.test.css`.

Filter a staged list before calling `aster-lint`, and skip the call when nothing
is left:

```sh
staged=$(mktemp) || exit 1
trap 'rm -f "$staged"' EXIT
git diff --cached --name-only --diff-filter=ACMR -z -- \
  '*.ts' '*.tsx' '*.js' '*.jsx' '*.mjs' '*.cjs' '*.mts' '*.cts' \
  '*.html' '*.htm' '*.astro' '*.css' '*.ui.yaml' '*.ui.yml' '*.ui.json' \
  ':!*.test.[jt]s' ':!*.test.[jt]sx' ':!*.test.[cm][jt]s' \
  ':!*.spec.[jt]s' ':!*.spec.[jt]sx' ':!*.spec.[cm][jt]s' \
  ':!*.d.ts' > "$staged" || exit 1
[ ! -s "$staged" ] || xargs -0 bunx aster-lint < "$staged"
```

Run it from the repository root. It keeps paths with spaces whole, stops if
`git diff` fails, and does not call `aster-lint` when no file is left. Any
problem makes it exit nonzero; `xargs` may change the exact code. With
lint-staged, call this script rather than passing its file list to `aster-lint`.

A misspelt or wrongly scoped path, such as a glob that matches no
source, therefore shows up as a failure. Point the command at the directories
that hold the application's sources; there is no option to accept an empty
scan.

Run the installed package binary from a package script; this uses the version
pinned by the application. Include every authored source and HTML directory,
and make the build or CI depend on the lint command. A separate CSS check does
not check controls in templates.

This is an application consumer check. Point it at application sources, not
Aster UI implementation sources: native controls inside an Aster element are
part of its implementation. Semantic links, headings and layout markup remain
ordinary HTML.

## What it checks

In Astro templates, lit templates tagged `html` (including nested templates), literal strings
assigned to `innerHTML` or `outerHTML`, literal `insertAdjacentHTML` calls,
`createElement` calls with literal tag names, and HTML files:

| Rule | Finds | Use instead |
|---|---|---|
| `native-button` | `<button>`, button-type inputs | `aster-button`, `aster-command-bar`, `aster-menu` |
| `native-checkbox` | `<input type="checkbox">` | `aster-check`, `aster-switch` |
| `native-input` | Text, number and date inputs | `aster-field`, `aster-number-field`, `aster-date`, `aster-picker` |
| `native-textarea` | `<textarea>` | `aster-field` |
| `native-select` | `<select>` | `aster-select` for a field bound to an edit model; `aster-choice` for a standalone value |
| `native-table` | `<table>` | `aster-grid` |
| `native-dialog` | `<dialog>` | `aster-dialog` |
| `native-details` | `<details>` | `aster-disclosure` inside text, `aster-section`, `aster-accordion` |
| `native-progress` | `<progress>` | `aster-progress-status` |
| `native-form` | `<form>`, unless it only wraps standalone Aster controls | `aster-form` |
| `role-…` | Hand-made ARIA widgets: tabs, menus, listboxes, comboboxes, trees, grids, dialogs, switches and toolbars | The matching element |

Choose between the two select replacements by what the value is. An
`aster-select` takes a `.model` and `.field`, so it shows the field's allowed
values, validation and saved state. An `aster-choice` holds a value of its own
and reports it by `change`, for a toolbar, filter or period picker that isn't a
record's field. The finding's message says the same.

A hand-made `<progress>` for a file upload is flagged with the better route:
a conversation composer's `files.upload` and a rich text editor's
`attachments.upload` receive a `progress` callback, and the control draws the
bar, names it with the file and its percentage, and offers Cancel and Retry.
Report what has been sent, and only when the total is known; with none reported
the bar is indeterminate. Allow `native-progress` only for a bar the controls do
not cover, with the reason.

A plain `<form>` is the native wrapper for standalone `aster-field` and
`aster-choice` controls, so `native-form` doesn't flag one whose content is
those controls and nothing else that would be flagged. A form around an
`aster-form`, a control with a `.model` or `.field`, or a native input,
textarea, select or button is flagged as before, along with those controls.
A form with no Aster control in it is flagged too. See
[Building a standalone form](standalone-form.md).

### Astro files

An `.astro` file is checked for its template markup with the same rules, and
findings keep the file's line and column. The frontmatter between the `---`
fences, `<script>` and `<style>` bodies, and `{…}` expressions are skipped, so
code-like text such as `const html = "<button>"` and markup inside
`{items.map(…)}` isn't reported. A capitalised tag such as `<Button>` is an
Astro component, not the native element. An `aster-allow` comment in the
template silences a finding as in HTML:

```astro
<!-- aster-allow native-input: browser credential autofill needs the native password input -->
<input type="password" name="password" autocomplete="current-password" />
```

What the Astro scan does not check:

- **Markup inside `{…}` expressions.** `{items.map(i => <button>…</button>)}`
  and `{ok && <input />}` are skipped whole, so a native control built in an
  expression is not reported. Put the control in the template itself, or in an
  Astro component, when you want it checked.
- **Attribute expressions.** A dynamic `class`, `role`, `style` or label
  (`label={name}`) is opaque. A dynamic `type` on an `<input>` is treated as
  text.
- **`<script>` and `<style>` bodies and the frontmatter**, which includes
  `set:html` and `is:raw` content.
- **Unusual JavaScript in an expression.** A regex literal right after `)` or `}`
  is read as division. Keep such code in the frontmatter.
- **Components.** A capitalised or dotted tag (`<Button>`, `<ui.Select>`) is a
  component, never the native element of that name.

When the scanner cannot tell where an expression, string or element inside an
expression ends (for example an unclosed `{`, an unterminated quote or an element that is never closed), it reports
`astro-incomplete` with the file, line and column and the run exits 1. The
markup after that point was not checked, so the finding is not silenced by
`aster-allow`. Simplify the expression or move the logic into the frontmatter.

This is a focused source scanner, not a TypeScript or JSX compiler. It checks
the static markup in the listed forms; it does not resolve aliased template
tags, dynamically assembled HTML or tag names, JSX, or framework template
syntaxes. A `.tsx` filename does not make JSX markup checked. Keep linted Lit
templates tagged `html` and review other rendering paths separately.

Radio and range inputs aren't flagged, though a field bound to a model can use
`aster-radio-group` or `aster-slider` instead. File inputs, links, headings and
layout elements have no Aster replacement and aren't flagged either. A panel a host gives `role="tabpanel"`
for `aster-tabs` is expected and isn't flagged either.

In CSS files, `<style>` blocks, `style` attributes and lit `css` templates:

| Rule | Finds |
|---|---|
| `css-restyle` | Selectors that reach into Aster's own markup: an `.aster-*` class, a descendant of an Aster element that isn't the application's own content, or a pseudo-element on one. Also any property on an Aster element other than placing it: size, position, margin, and grid or flex placement. Its custom properties, such as `--split-handle`, may be set. |
| `css-colour` | Fixed colours: hex values, colour functions and colour names. A file passed with `--theme` may use fixed colours in its `--aster-*` declarations. Colours derived from tokens, such as `oklch(from var(--aster-accent) l c h / .2)` or `color-mix()` with tokens, are also allowed. |
| `css-font` | Font families and weights given directly instead of `--aster-font-ui`, `--aster-font-figure`, `--aster-font-mono` and the `--aster-weight` tokens. `@font-face` rules are exempt. |
| `css-token` | Setting an `--aster-*` token outside a theme file passed with `--theme`. Component variables ([[constant:COMPONENT_VARS]]), such as `--aster-window-header-height`, may be set on one placement, and so may the host properties [[constant:HOST_VAR_NAMES]], such as `--aster-title-bar-inset-start`. |
| `css-font-size` | A literal `font-size` where a type role exists. Advisory; see [Advisory rules](#advisory-rules). |

Layout CSS that arranges the application's own regions is not checked. Styling
the application's own markup inside an Aster element, such as a renderer's
`.status` class in a grid cell, is the application's content and is allowed.

## Silence a finding

When no Aster element fits, add a comment on the finding's line or the line
above it, naming the rule and the reason:

```html
<!-- aster-allow native-input: browser credential autofill requires this native password input -->
<input type="password" name="password" autocomplete="current-password">
```

```ts
// aster-allow native-form, native-button, native-input: browser-managed sign-in posts directly to the identity provider
html`<form method="post"><input name="user"><button>Sign in</button></form>`;
```

```css
/* aster-allow css-colour: the brand mark's fixed colour */
.logo { color: #0a5; }
```

Name the specific browser requirement or missing public capability. Styling
preferences, list size, and an application-owned class are not evidence that
Aster has no fit. Keep allowances on the individual control rather than
blanketing a file, and revisit them when the missing capability becomes
available.

A silence without a reason, with a rule name that doesn't exist, or with
nothing on its line or the next to silence is itself a problem. That keeps
silences meaningful as the code changes. `--allowances` lists them all with
their reasons. A silence that marks a missing element or property is worth
reporting, so Aster can fill the gap.

## Advisory rules

`css-font-size`, `prefer-action-icon` and `prefer-selection-column` are
recommendations. They print as `recommendation <rule>`, are counted separately
and do not change the exit status. `css-font-size` flags a literal `font-size`
where a type role exists; a reading surface that keeps its own scale silences
it with `aster-allow css-font-size: <surface>`. To enforce a recommendation in
CI, pass `--error <rule>` (repeatable); its findings then block like any other
rule. Programmatically, pass `errors: ["css-font-size"]` in the options to
`lintSource`.

## Compact action checks

`prefer-action-icon` is advisory. In an explicit `role="toolbar"` or
`role="gridcell"` context, a text-only `aster-button` labelled exactly Copy,
Refresh, Columns, Edit or Remove receives a recommendation to use `actionIcons`
with `labelled=false`. Save is deliberately excluded. Recommendations appear
separately in the CLI and never change its exit status. The programmatic report
keeps blocking errors in `findings` and advice in `recommendations`, so existing
consumers checking `findings.length` retain their behavior.

`icon-button-name` is a blocking error for a Button with an icon
when its label is absent or statically empty. Set the `label`
property, not a host `aria-label` or `title`: Button passes its label to the
native button and uses it for hover text. Native buttons containing only an
explicitly hidden SVG also need a name; allowing `native-button` does not
silence this separate error.

The checks inspect HTML and lit-html templates, including literal property
bindings such as `.label=${"Copy"}` and `.labelled=${false}`. Arbitrary binding
expressions are unknown; a dynamic label is not proof of either a valid or a
missing accessible name. `.ui.yaml`, `.ui.yml` and `.ui.json` composition files
are also checked for `children` of type `Button` with literal `props`. A label
reference or binding remains unknown. Composition validation still owns syntax,
registered renderers and property types.

These checks do not follow JavaScript assignments, `Object.assign`, callbacks,
command references or renderer output. They do not infer toolbar context from
CSS classes or YAML layouts. They are local authoring checks, not a replacement
for checking accessible names in the rendered screen.

## Grid selection

`prefer-selection-column` is a recommendation for a Grid that explicitly
enables selection or binds a `Selection`. Use `selectionColumn: true` for an
aligned leading checkbox column. Use `selectionColumn: false` when you choose
inline selection controls.

The rule reads Lit properties and Grid props in composition YAML or JSON. It
leaves grids with an explicit selection-column choice, feature or policy
configuration, or a row expansion editor to the screen author.
