# Fields and pickers

The field elements edit one value each. Most are *bound*: you give them an
[[class:EditModel]] and a field name, and they take everything else from the
model and the service's metadata, including the label, the type, the
allowed values, whether the field is required or read-only and why, the
error, and whether the value has changed since it was loaded. They write
each change straight back to the model. Saving is the model's job, so a
screen of fields is saved with one [[method:EditModel.save]].

### The bound controls

| Element | Class | For |
|---|---|---|
| `aster-field` | [[class:Field]] | Text and numbers. Long text (over 500 characters allowed) is a textarea. Supports masked single-line text. |
| `aster-check` | [[class:Check]] | A Boolean, as a checkbox. |
| `aster-select` | [[class:Select]] | One of a field's allowed values (`Validation.AllowedValues`). |
| `aster-radio-group` | [[class:RadioGroup]] | One of a few allowed values as radio buttons, each with an optional description. |
| `aster-slider` | [[class:Slider]] | A number, or a range between two numbers, by dragging or keys; two thumbs make a "between" control. |
| `aster-date` | [[class:DateField]] | An `Edm.Date`, typed or chosen from a calendar. |
| `aster-picker` | [[class:Picker]] | A foreign key: one related record, chosen by its name. |
| `aster-tree-picker` | [[class:TreePicker]] | One node of a hierarchy, such as a category tree. |

All of them extend [[class:BoundField]], which draws what every field shows:
the label and "Optional" marker, the read-only reason, the error, the
changed-value marking with a Revert button, and the "Hidden" box for a value
the server withholds. [[staticMethod:controlFor]] picks the right one from
metadata, and [[class:Form]] lays out many (see [[group:forms]]).

[[class:Meter]] (`aster-meter`) is the read-only companion: a value against a limit,
bound to a field and, for the limit, another field. [[class:StatusIcon]]
(`aster-status-icon`) flags a status (OK, warning, error, information, pending,
unknown) with a shape as well as a colour, and an optional reason. [[class:Sparkline]]
(`aster-sparkline`) draws a word-sized trend from an array of numbers.

Three controls aren't bound to an edit model:

- [[class:Choice]] (`aster-choice`) is the select-only combobox with a
  `value` and a `change` event, for toolbars and filters. Use it for a
  standalone value, and [[class:Select]] for a field bound to an edit model;
  `aster-lint` gives the same advice when it finds a native `<select>`.
- [[class:Switch]] (`aster-switch`) toggles a Boolean on a stored record and
  saves at once, for settings.
- [[class:Picker]] with `multiple` holds several values and reports them by
  `change`.

An `aster-field` with no model shows its `value` property, such as a link to
copy.

Inputs that set `autocomplete="off"` also set `data-op-ignore` so 1Password
skips them. Searchable pickers still offer matches from their own data.

### Where options come from

A picker's options are records from the service. Give it a
[[class:Collection]] for a short list, which loads whole when the list first
opens, or a [[class:PickerOptions]] for anything larger or richer. A
`PickerOptions` is built from an [[object:OptionsSpec]] and gives the picker
server-side search, columns with sortable headers, headings by a group
field, options that follow the page (a filter signal), and "Create …". One
`PickerOptions` can serve every picker over the same set, such as a column
of a grid. A tree picker's options are a [[class:TreeChoices]], built from a
[[object:TreeChoicesSpec]].

### Example

A task editor: the record is fetched into the store, an edit model is made
over it, and each control is bound to a field by name. The controls choose
nothing themselves; type, label and state come from the metadata and the
model's rules.

```ts
import { DataContext, EditModel, fetchTransport, keyText } from "@getaster/data";
import "@getaster/elements";
import { html, render } from "lit-html";

const ctx = await DataContext.connect(fetchTransport("https://example.com/odata/"));
const key = keyText([42]);
await ctx.reload("Tasks", key); // an EditModel over a saved record needs it in the store
const edit = new EditModel(ctx, "Tasks", key);
const people = ctx.collection({ set: "People", orderBy: [{ field: "name" }] });

render(
  html`<aster-field .model=${edit} .field=${"title"} .labelled=${true}></aster-field>
    <aster-picker .model=${edit} .field=${"assigneeId"} .options=${people} .labelled=${true}></aster-picker>
    <aster-date .model=${edit} .field=${"due"} .labelled=${true}></aster-date>
    <aster-check .model=${edit} .field=${"done"} .labelled=${true}></aster-check>
    <button type="button" @click=${() => void edit.save()}>Save</button>`,
  document.querySelector("#task")!,
);
```

### Keyboard and focus

Every control is reachable by Tab and stays focusable when read-only, so its
reason can be read; read-only inputs are `readonly` or `aria-readonly`,
never `disabled`. The lists of the select, picker and tree picker keep focus
in the control and mark the active option with `aria-activedescendant`.
Each element's own section lists its keys. `focus()` on any of them focuses
the input inside.

### Limits

- A picker or tree picker stores a single-field key. Sets with compound keys
  can't be picked.
- The tree picker holds one value; there is no multiple tree picker.
- [[class:Picker]] with `multiple` isn't bound to a model; the owner keeps
  the values.
- Without [[attr:PageScope.regional]] formats, dates are typed day first
  (`7/10/2026` is 7 October) and shown in `en-GB`; with them, typing and
  display follow the page's locale. "Today" is the UTC date (see
  [[staticMethod:setClock]]).

## class:BoundField

`BoundField` is abstract: use one of the elements above, or extend it for a
control of your own. It renders, in order:

| When | What shows |
|---|---|
| `labelled` is true | The label above the control, linked to it with `for`. "Optional" beside it if the field isn't required or read-only. |
| [[attr:BoundField.hint]] is set | The help text under the control, included in its `aria-describedby`. |
| The value differs from the one loaded, on a saved record | `data-pending` on the element (an edge and a dot in the styles), a Revert button named "Revert Title to Draft plan", and a visually hidden "Changed, not saved yet; was Draft plan" in the control's description. |
| The field is read-only by its state | `data-readonly` on the element and the reason under the control as a hint, unless the reason is in [[attr:BoundField.sharedReasons]]. |
| The field is disabled by its state | `data-disabled` on the element and a generic disabled reason, if the state gives one; controls set their native `disabled`. |
| The model has an error for the field | The first error under the control with `role="alert"`; the control is `aria-invalid`. [[attr:BoundField.showErrors]] `false` suppresses the text but not `aria-invalid`. |
| The server hides the field on this record | A read-only box with the placeholder "Hidden" in place of the control, and `data-value-hidden` on the element. |
| The field's state isn't visible | Nothing, and the element is `hidden`. |

The control's `aria-describedby` names the error, the hint, the read-only and
disabled reasons, then the description of the change. A new record's fields
aren't marked as changed and have no Revert.

[[attr:BoundField.validateOn]] decides whether the field validates itself:
`"submit"` (the default) leaves validation to the model's `validate()` or
`save()`, `"change"` revalidates after every write, and `"exit"` when focus
leaves the field. Both use [[method:EditModel.validateField]].

Most fields in an enterprise form are required, so the label marks the
optional ones; the control carries `aria-required` either way.

A subclass implements the protected `control(c)`, given a
[[object:ControlContext]], and calls the protected `write(value)` to set the
model's value. A subclass can also override `describe(meta, value)`, which
turns a value into words for the Revert button and its description (the
picker names the record rather than the key).

```ts
import { BoundField, define, type ControlContext, type View } from "@getaster/elements";
import { html, nothing } from "lit-html";
import { live } from "lit-html/directives/live.js";

/** A text field that keeps its value in upper case, such as a currency code. */
class CodeField extends BoundField {
  override focus(options?: FocusOptions): void {
    this.querySelector("input")?.focus(options);
  }

  protected control(c: ControlContext): View {
    const text = typeof c.value === "string" ? c.value : "";
    return html`<label class="aster-field" data-ring-owner>
      <input id=${c.id} .value=${live(text)} ?readonly=${c.state.readOnly}
        aria-label=${this.labelled ? nothing : c.label}
        aria-required=${c.state.required ? "true" : nothing}
        aria-invalid=${c.invalid ? "true" : nothing}
        aria-describedby=${c.describedBy ?? nothing}
        @input=${(e: InputEvent) => this.write((e.target as HTMLInputElement).value.toUpperCase())}>
    </label>`;
  }
}
define("my-code-field", CodeField);
```

## attr:BoundField.hostReadOnly

Boolean, default `false`. Restricts this control to read-only without changing
its borrowed edit model. `false` never overrides a model restriction. The
control's write and revert paths enforce the restriction, including custom
controls using the supplied guarded write callback. Forms set this property
from their own read-only policy.

## attr:BoundField.hostDisabled

Boolean, default `false`. Disables this control without changing other controls
bound to the same model. Its write and revert paths refuse changes while this
property is true. Both host restriction properties accept JavaScript and YAML
composition bindings.

## attr:BoundField.model

The [[class:EditModel]] the control reads from and writes to. Default
`undefined`: the control renders with no metadata, the default state
(visible, editable, required) and no value. Setting it re-renders the
control; so does any change in the model it reads.

## attr:BoundField.field

The name of the field in the model's entity type, such as `"assigneeId"`.
Default `""`. A name the type doesn't have renders the control with no
metadata.

## attr:BoundField.label

Default `""`, which uses the field's title (`Core.Description`) and then its
name. With [[attr:BoundField.labelled]] off, the label is the control's
`aria-label` and isn't shown, so set it when the title alone wouldn't make
sense out of context, such as "Project name" for a field titled "Name".

## attr:BoundField.labelled

Default `false`. Turn it on for a field in a form, where the label belongs
above the control. Leave it off where the context names the field, such as a
grid cell under a column header; the label is still the accessible name.
[[class:Form]] and [[staticMethod:controlFor]] set it for you.

## attr:BoundField.labelPosition

Where a shown label sits, a [[type:LabelPosition]]. Default `"above"`. Reactive.

`"start"` puts the label before the control on the same line, following the
text direction, for a field in a toolbar or a filter row. The label keeps its
"Optional" marker and Revert, centred on the control, and its column is as wide
as the label. Hints, reasons and errors stay below the control. In a
[[class:Form]] whose `titleOrientation` is `"start"`, the form's label column
(`--aster-form-label-width`) sets the width instead, so its labels line up.

It applies only with [[attr:BoundField.labelled]]; without it the label stays
the accessible name. Only a check takes `"end"`; an unknown value throws a
`TypeError`.

```ts
html`<aster-picker .model=${view} .field=${"scopeId"} .options=${sets}
  .label=${"Project"} .labelled=${true} .labelPosition=${"start"}></aster-picker>`;
```

A [[class:Check]] places a beside label in the checkbox itself: `"start"`
puts it before the box and `"end"` after it. The label is then part of the
checkbox's own `label`, so clicking the text toggles it, and it follows the
text direction. Beside the box there's no "Optional" marker, and the pending dot and Revert
follow the label on the same line. A long label wraps with the box on its first
line, and hints, reasons and errors sit below, starting where the label does.
On touch the row is at least 44px tall. Use it for a toggle in a toolbar, a
single option such as "Remember me", or each option in a
[group of checkboxes](../guide/fields-and-layouts.md#group-checkboxes).

```ts
html`<aster-check .model=${view} .field=${"onlyToReview"} .label=${"Only rows to review"}
  .labelled=${true} .labelPosition=${"end"}></aster-check>`;
```

## type:LabelPosition

`"above" | "start" | "end"`; see [[attr:BoundField.labelPosition]]. Only a
[[class:Check]] takes `"end"`.

## attr:BoundField.sharedReasons

Maps a read-only reason, such as "This project is archived.", to the `id` of
the element that shows it. When this field's reason is in the map, the field
shows no hint of its own and points its `aria-describedby` at that element.
Default an empty map. [[class:Form]] fills it for reasons that apply to more
than one field, so each is said once above the fields.

```ts
const reason = "This project is archived.";
html`<p id="archived-reason" class="aster-hint">${reason}</p>
  <aster-field .model=${edit} .field=${"name"} .labelled=${true}
    .sharedReasons=${new Map([[reason, "archived-reason"]])}></aster-field>`;
```

## attr:BoundField.hint

Help text under the control, in addition to the label. Default `""`. It is
included in the control's `aria-describedby` and doesn't replace the error.
[[object:FormField]] carries it as `hint`.

```ts
html`<aster-field .model=${edit} .field=${"name"} .hint=${"The name shown on reports"}></aster-field>`;
```

## attr:BoundField.showErrors

Whether to draw the error under the control. Default `true`. When `false`,
`aria-invalid` still marks the control and the error stays on the model, so an
error summary or another surface can show it. [[attr:Form.showInlineErrors]]
sets it for every field.

## attr:BoundField.validateOn

When the field revalidates its own value, as [[type:ValidateOn]]: `"submit"`
(the default), `"change"` or `"exit"`. `"submit"` leaves validation to
[[method:EditModel.validate]] and [[method:EditModel.save]]; `"change"`
revalidates after every write; `"exit"` revalidates when focus leaves the
field, unless it moves to another control inside the same field. Both use
[[method:EditModel.validateField]]. [[attr:Form.validateOn]] sets it for every
field.

```ts
html`<aster-field .model=${edit} .field=${"name"} .validateOn=${"exit"}></aster-field>`;
```

## type:ValidateOn

`"submit" | "change" | "exit"`: when a bound field revalidates itself.

## object:ControlContext

[[class:BoundField]] builds it on every render and passes it to the
subclass's `control()`. Every value in it is current for that render.

## attr:ControlContext.id

A document-unique id for the control. Put it on the focusable element: the
label's `for` points at it, and the element's other ids are built from it
(`${id}-label` for the label when [[attr:BoundField.labelled]] is on).

## attr:ControlContext.name

The field's name, as set in [[attr:BoundField.field]].

## attr:ControlContext.meta

The field's metadata ([[object:Field]]): type, nullability, maximum length,
allowed values, scale and so on. `undefined` without a model, or when the
type has no such field.

## attr:ControlContext.value

The field's current value in the model, which may be text that didn't parse
(see [[staticMethod:parseInput]]). `undefined` without a model.

## attr:ControlContext.state

The field's [[object:FieldState]] from metadata and page rules: `visible`,
`enabled`, `readOnly`, `required`, and the `reasons` for each. Without a
model it's the default state. A control should make itself read-only, but
still focusable, when `state.readOnly` is true.

## attr:ControlContext.describedBy

A space-separated list of ids, or `undefined` when there's nothing to name.
Put it on the focusable element as `aria-describedby`.

## attr:ControlContext.invalid

`true` when the model has an error for the field. Put it on the focusable
element as `aria-invalid="true"`; the error text is already named by
[[attr:ControlContext.describedBy]].

## attr:ControlContext.label

The label text: [[attr:BoundField.label]], or the field's title, or its name.
Use it as the control's `aria-label` when [[attr:BoundField.labelled]] is off.

## class:Check

Tag `aster-check`. Bind it to an `Edm.Boolean` field with
[[attr:BoundField.model]] and [[attr:BoundField.field]]. `true` is checked,
`false` unchecked, and `null` (or no value) shows the checkbox as mixed;
clicking it then sets `true`. Space toggles it, as on any checkbox. Read-only,
it carries `aria-readonly="true"` and ignores clicks.

Without a model it's a standalone checkbox for page state, such as "Online
only" above a list: [[attr:Check.checked]] holds its state, a click or Space
updates it, and the native `change` event bubbles from the inner checkbox.

```ts
html`<aster-check .model=${edit} .field=${"done"} .labelled=${true}></aster-check>`;

// Unbound: a page filter.
html`<aster-check .label=${"Online only"} .labelled=${true} .labelPosition=${"end"} .checked=${online.value}
  @change=${(e: Event) => (online.value = (e.currentTarget as Check).checked)}></aster-check>`;
```

## attr:Check.checked

The state when there's no model. Default `false`. A click updates it; with
a model, the field's value is used instead.

## type:CheckLabelPosition

[[type:LabelPosition]], as a check takes it; see [[attr:BoundField.labelPosition]].

## method:Check.focus

Focuses the checkbox.

## staticMethod:formatValue

How every bound control shows a stored value as text.

- `field`: the field's metadata, or `undefined` to get `String(value)`.
- `value`: the value.

Returns `""` for `null` or `undefined`; the allowed value's label when the
field has allowed values with labels; for an `Edm.Decimal` with a scale, the
value padded to that many places; otherwise `String(value)`. Dates are
returned as stored (`2026-10-07`); [[staticMethod:formatDate]] formats them.

```ts
import { formatValue } from "@getaster/elements";

formatValue(budgetField, "7.5");   // "7.50" for an Edm.Decimal with scale 2
formatValue(healthField, "behind"); // "Behind", the allowed value's label
formatValue(undefined, null);      // ""
```

## staticMethod:parseInput

How [[class:Field]] turns typed text into the field's value.

- `field`: the field's metadata, or `undefined` to keep the text as it is.
- `text`: what was typed.

| Field type | Returns |
|---|---|
| `Edm.String` | The text untrimmed; `null` for empty on a nullable field, `""` on a non-nullable one. |
| Empty input, any other type | `null`. |
| `Edm.Byte`, `Edm.SByte`, `Edm.Int16`, `Edm.Int32` | A number for whole-number text such as `-12`; otherwise the text. |
| `Edm.Single`, `Edm.Double` | `Number(text)` when that is finite; otherwise the text. |
| `Edm.Decimal`, `Edm.Int64` | The trimmed text with commas removed, kept as text so no precision is lost. |
| Anything else | The trimmed text. |

Text that doesn't parse is returned as typed rather than dropped, so the
model's validation can say what's wrong in words and the person loses
nothing.

```ts
import { parseInput } from "@getaster/elements";

parseInput(hoursField, "7");          // 7 for an Edm.Int32
parseInput(hoursField, "seven");      // "seven": validation reports it
parseInput(budgetField, "41,200.50"); // "41200.50" for an Edm.Decimal
```

## class:Select

Tag `aster-select`. Bind it with [[attr:BoundField.model]] and
[[attr:BoundField.field]] to a field with allowed values. The options are
the allowed values with their labels, after "None" when the field is
nullable. An empty nullable field shows "None" in the frame. An editable
field can show a prompt using [[attr:Select.placeholder]].

It's a select-only combobox, drawn by [[staticMethod:choiceView]]: a
focusable `role="combobox"` that opens a `role="listbox"` popover, rather
than a native `<select>`, so its list looks like the picker's in every
theme. Keys: ↓, ↑, Enter or Space open the list; in the list ↓/↑, Home and
End move, a letter jumps to the next option starting with it, Enter or
Space choose, Escape or Tab close. Leaving the control closes the list.
Read-only, it stays focusable with `aria-readonly` and doesn't open;
disabled, it leaves the tab order with `aria-disabled` and doesn't open.

With [[attr:Select.filter]], typed text narrows the list and Backspace edits
it; Enter chooses the active option. With [[attr:Select.clearable]], a
nullable field shows a clear button while it has a value.

```ts
html`<aster-select .model=${edit} .field=${"health"} .labelled=${true} .filter=${true}></aster-select>`;
```

## method:Select.focus

Focuses the combobox.

## attr:Select.placeholder

The muted prompt in an empty frame. A nonblank placeholder replaces the
built-in "None" text for a null value while the field is editable.
Read-only and disabled fields show "None". The "None" option stays in the
list and clears the field. Explicit [[attr:Select.choices]] keep
their selected labels, including a label for null. An empty value with no
matching option shows "Choose…" by default. [[object:FormField]] carries
this setting as `placeholder`.

```ts
html`<aster-select .model=${edit} .field=${"health"} .placeholder=${"Pick a status"}></aster-select>`;
```

## attr:Select.filter

Filters the allowed values as the person types. Default `false`. The
combobox shows the typed text while the list is open; ↓/↑, Home and End move
the active option, Enter chooses it, Backspace edits the text, and Escape
closes and clears it.

## attr:Select.clearable

Shows a clear button in the frame while a value is chosen, which sets the
value to `null` and emits no event of its own (the model write is the
signal). Default `false`. It only acts on a nullable field.

## attr:Select.noResults

What the filtered list says when nothing matches. Default "No matches".

## attr:Select.choices

Replaces the field's allowed values for this one control with a list of
[[object:Option]]s, such as the comparison operators that suit another
field's type. Default `undefined`, which uses the allowed values. The list
adds no "None" of its own: include `{ value: null, label: "None" }` for a
nullable field. The chosen value is still written to the model, so the
field's changed marking, Revert and errors work as usual.

```ts
const operators = [
  { value: "eq", label: "is" },
  { value: "ne", label: "is not" },
  { value: "contains", label: "contains" },
];
html`<aster-select .model=${clause} .field=${"op"} .choices=${operators}></aster-select>`;
```

## class:RadioGroup

Tag `aster-radio-group`. One of a few values as native radio buttons, each
with its label and an optional description under it. Bind it with
[[attr:BoundField.model]] and [[attr:BoundField.field]] to a field with
allowed values: the options are the same as a [[class:Select]]'s, labelled
from metadata, after "None" when the field is nullable. Use it in place of a
select when the choices are few and the person needs to compare them, such
as a member's role. A form picks it with `control: "radio"` (see
[[attr:FormField.radio]]); metadata alone still gives a select.

[[attr:RadioGroup.choiceDetails]] adds a description, a new label or a
disabled state to some of the allowed values. [[attr:RadioGroup.choices]]
replaces them. Give one or the other: both at once is refused. A detail key
that matches no allowed value is refused by name when the group draws, and
so is a group whose field has no allowed values and no `choices`.

The group is a `role="radiogroup"` named by the field's label, described by
its hint, reason and error, with `aria-required` and `aria-invalid`. Each
option is a real `<input type="radio">`, named by its label and described by
its description, so a screen reader reads the description once, after the
name. A value that is none of the options still shows, last, checked and
disabled, described as "Not one of the choices".

Keys: Tab reaches the checked option, or the first enabled one. The arrow
keys move to the next or previous enabled option and choose it, wrapping at
the ends; ↓ and → go forward, ↑ and ← back. Read-only, the options stay
focusable, the group has `aria-readonly`, and clicks, arrows and Space
change nothing. Disabled, every option is disabled and leaves the tab order.
A disabled option is skipped.

```ts
html`<aster-radio-group .model=${member} .field=${"role"} .labelled=${true}
  .choiceDetails=${{
    viewer: { description: "Reads projects and comments." },
    editor: { description: "Changes records and runs reports." },
    owner: { description: "Only the current owner can hand over ownership.", disabled: true },
  }}></aster-radio-group>`;
```

```yaml
type: RadioGroup
props:
  field: role
  labelled: true
  appearance: cards
  choiceDetails:
    viewer: { description: Reads projects and comments. }
    owner: { description: Only the current owner can hand over ownership., disabled: true }
```

## method:RadioGroup.focus

Focuses the checked option, or the first enabled one.

## attr:RadioGroup.choiceDetails

A [[type:RadioChoiceDetails]]: changes to some of the field's allowed values,
keyed by each one's raw value as text (`"editor"`, `"3"`, `"true"`), as a
value map is keyed. Each [[object:RadioChoiceDetail]] can give a
`description`, a `label` in place of the metadata one, and `disabled`.
Values without a detail keep their metadata label. The generated "None"
option has no key, so a detail keyed `"null"` reaches only an allowed value
that is the text `null`. Default `undefined`. Not with
[[attr:RadioGroup.choices]].

## attr:RadioGroup.choices

Replaces the field's allowed values with a list of [[object:RadioChoice]]s.
The list is used as given: it adds no "None", so include
`{ value: null, label: "None" }` for a nullable field. Each value may appear
once, and the list can't have holes. Default `undefined`, which uses the
allowed values. Not with [[attr:RadioGroup.choiceDetails]].

```ts
html`<aster-radio-group .model=${edit} .field=${"seats"} .choices=${[
  { value: 1, label: "Single", description: "One person." },
  { value: 5, label: "Team", description: "Up to five people." },
]}></aster-radio-group>`;
```

## attr:RadioGroup.appearance

A [[type:RadioAppearance]]. `"list"` (the default) puts one option per line.
`"cards"` draws each option as a bordered card, the whole card choosing it,
in columns at least 13rem wide that wrap to one column in a narrow
container. A checked card takes the accent fill and border; in forced
colours it takes a Highlight border.

## object:RadioChoice

One option of a [[class:RadioGroup]] given by [[attr:RadioGroup.choices]].

## attr:RadioChoice.value

The value written when the option is chosen: text, a finite number, `true`,
`false` or `null`. Compared with `===`.

## attr:RadioChoice.label

The option's name.

## attr:RadioChoice.description

Optional text under the label, which describes the option to assistive
technology.

## attr:RadioChoice.disabled

Optional. `true` makes the option unavailable; the arrow keys skip it. If it
is the current value it still shows checked.

## object:RadioChoiceDetail

Changes to one allowed value of a [[class:RadioGroup]], in
[[attr:RadioGroup.choiceDetails]]: optional `label`, `description` and
`disabled`, as in [[object:RadioChoice]].

## type:RadioChoiceDetails

A record from an allowed value's raw value as text to its
[[object:RadioChoiceDetail]].

## type:RadioAppearance

`"list"` or `"cards"`; see [[attr:RadioGroup.appearance]].

## class:Choice

Tag `aster-choice`. The same combobox and keys as [[class:Select]], with no
edit model: set [[attr:Choice.options]] and [[attr:Choice.value]], and listen
for [[event:Choice.change]]. Choosing sets `value` itself, so the control
shows the choice straight away; the owner needn't set it back.

Always set [[attr:Choice.label]]: unless [[attr:BoundField.labelled]] shows
it, it's the combobox's only accessible name. A shown [[attr:BoundField.hint]],
error and "Optional" marker follow a bound field's.

Inside a native `<form>` it submits [[attr:Choice.value]] under
[[attr:Choice.name]], [[attr:Choice.required]] blocks an empty choice,
`form.reset()` restores [[attr:Choice.defaultValue]], and a
disabled `fieldset` disables it. A failed `requestSubmit()` shows the message under the
choice and focuses the first invalid control, as [[class:Field]] does. A
[[attr:BoundField.model]] is refused: [[class:Select]] is the bound control.

```ts
import type { Choice } from "@getaster/elements";
import { html } from "lit-html";

const periods = [
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "quarter", label: "This quarter" },
];
html`<aster-choice .label=${"Period"} .options=${periods} .value=${period.value}
  @change=${(e: CustomEvent<string>) => (period.value = e.detail)}></aster-choice>`;
```

## method:Choice.focus

Focuses the combobox.

## attr:Choice.options

The [[object:Option]]s to choose from, in order. Default `[]`. Reactive:
setting a new list re-renders the control.

## attr:Choice.value

The chosen value, compared with `===` against each option's `value`.
Default `undefined`, which shows [[attr:Choice.placeholder]]. A value that
isn't among the options shows as its text. Set by the control when someone
chooses.

## attr:Choice.label

The accessible name of the combobox and its list, such as "Period". Default
`""`. It is shown above the control when [[attr:BoundField.labelled]] is
`true`; otherwise put a visible label beside it if the context doesn't name it.

## attr:Choice.name

The name [[attr:Choice.value]] is submitted under in a `<form>`; it is also
set as the element's `name` attribute. Default `""`: not submitted. A `null`
or `undefined` value submits nothing.

## attr:Choice.required

`true` makes an empty choice (`null`, `undefined` or `""`) invalid, with
`aria-required`. `false` shows "Optional" beside a shown label. Default
`undefined`: neither.

## attr:Choice.defaultValue

What `form.reset()` restores. Setting [[attr:Choice.value]] doesn't change it.
Default `undefined`: no choice.

## attr:Choice.validationMessages

Replaces the built-in `required` message with an
[[object:FieldValidationMessages]]. Default `undefined`: the page's
`aster.field.required` text.

## attr:Choice.form

The `<form>` that owns the choice, or `null`.

## attr:Choice.validationMessage

The message the choice has now, or `""` when it is valid.

## method:Choice.setCustomValidity

Makes the choice invalid with a message until another option is chosen, the
form resets, or it is called with `""`.

## method:Choice.checkValidity

Returns whether the choice satisfies its constraints, showing nothing.

## method:Choice.reportValidity

Returns validity; when invalid, the choice shows its message and takes focus.

## attr:Choice.placeholder

Shown when [[attr:Choice.value]] is `null` or `undefined`. Default
`"Choose…"`.

## attr:Choice.filter

Filters the options as the person types. Default `false`. The combobox shows
the typed text while the list is open; ↓/↑, Home and End move the active
option, Enter chooses it, Backspace edits the text, and Escape closes and
clears it.

```ts
html`<aster-choice .label=${"Country"} .filter=${true} .options=${countries}></aster-choice>`;
```

## attr:Choice.clearable

Shows a clear button in the frame while a value is chosen, which sets the
value to `null` and emits [[event:Choice.change]] with `null`. Default
`false`.

## attr:Choice.noResults

What the filtered list says when nothing matches. Default "No matches". A
live region, so a screen reader announces the empty result.

```ts
html`<aster-choice .label=${"Client"} .filter=${true} .noResults=${"No clients match"}></aster-choice>`;
```

## attr:Choice.disabled

Leaves the combobox out of the tab order and stops it opening or changing.
Default `false`. It uses `aria-disabled`; use [[attr:ChoiceProps.readOnly]]
for a control that stays focusable. The bound [[class:Select]] takes the
same state from the edit model.

## event:Choice.change

Fires when someone chooses an option, by click or keyboard, with the
option's `value` as `detail`. It fires even when the option chosen is the
current one. [[attr:Choice.value]] already holds the new value when it fires.
It bubbles.

## class:ChoiceState

Keep one per control, as a field of the element, so the list's open state,
active option and filter text survive re-renders. Pass it to
[[staticMethod:choiceView]] on every render. All members are signals, so
reading them in `render()` tracks them.

```ts
readonly #state = new ChoiceState();
```

## attr:ChoiceState.open

A signal: `true` while the list is open. Default `false`. Set it to `false` to
close the list from outside, such as when the owner's row stops editing.

## attr:ChoiceState.active

A signal: the index of the active option in the open list. Default `0`.
Opening the list sets it to the chosen option.

## attr:ChoiceState.query

A signal: the filter text while [[attr:ChoiceProps.filter]] is on. Default
`""`. Typing appends to it, Backspace removes a character, and choosing,
closing or opening clears it.

## staticMethod:choiceView

Use it to put the select-only combobox inside an element of your own, as
[[class:Select]] and [[class:Choice]] do. Call it from `render()`, since it
reads the state's signals.

- `state`: the control's [[class:ChoiceState]].
- `p`: the [[object:ChoiceProps]]: the id, the options, the value, and the
  `choose` callback.

Returns the template: the frame with the shown value, and the list as a
top-layer popover anchored under it. Pressing an option doesn't take focus
from the combobox.

```ts
import { AsterElement, ChoiceState, choiceView, define, type View } from "@getaster/elements";
import type { Value } from "@getaster/data";

class SortChoice extends AsterElement {
  readonly #state = new ChoiceState();
  readonly #by = this.prop<Value>("name");

  protected render(): View {
    return choiceView(this.#state, {
      id: "sort-choice",
      options: [
        { value: "name", label: "Name" },
        { value: "due", label: "Due date" },
      ],
      value: this.#by.value,
      placeholder: "Sort by…",
      label: "Sort by",
      choose: (v) => {
        this.#by.value = v;
        this.emit("sort-change", v);
      },
    });
  }
}
define("sort-choice", SortChoice);
```

## object:ChoiceProps

What [[staticMethod:choiceView]] draws, given afresh on each render.

## attr:ChoiceProps.id

The combobox's id. It must be unique in the document: the list's id
(`${id}-options`), each option's id, and the anchor the list is placed
against are built from it.

## attr:ChoiceProps.options

The [[object:Option]]s, in order.

## attr:ChoiceProps.value

The chosen value. `undefined` and `null` both match an option whose value is
`null`.

## attr:ChoiceProps.placeholder

When the value is `null` or `undefined` and no option has that value. A
value that isn't among the options shows as its text instead.

## attr:ChoiceProps.nullPrompt

Optional muted frame text when the value is null. A matching null option
keeps its own label and selection in the open list.

## attr:ChoiceProps.readOnly

When `true`, the list doesn't open and the combobox is `aria-readonly`; it
stays focusable. Default `false`.

## attr:ChoiceProps.disabled

When `true`, the list doesn't open, the combobox is `aria-disabled` and it
leaves the tab order. Default `false`.

## attr:ChoiceProps.filter

When `true`, typed text narrows the list and the combobox shows it while
open; Backspace edits it. Default `false`.

## attr:ChoiceProps.clearable

When `true` and a value is chosen, the frame draws a clear button that calls
`choose(null)`. Default `false`.

## attr:ChoiceProps.noResults

What the empty filtered list says. Default "No matches".

## attr:ChoiceProps.label

The `aria-label` of the combobox and the list. Give this or
[[attr:ChoiceProps.labelledBy]].

## attr:ChoiceProps.labelledBy

The id of a visible label, used as `aria-labelledby` on the combobox and the
list.

## attr:ChoiceProps.required

Sets `aria-required="true"` on the combobox. Default `false`.

## attr:ChoiceProps.invalid

Sets `aria-invalid="true"` on the combobox. Default `false`.

## attr:ChoiceProps.describedBy

The combobox's `aria-describedby`: ids of an error, hint or reason.

## attr:ChoiceProps.choose

Called with the chosen option's `value` when someone chooses one by click,
Enter or Space. The list closes after it returns. Update your value here;
the control shows whatever `value` the next render passes.

## object:Option

One entry of a [[class:Select]], [[class:Choice]] or
[[staticMethod:choiceView]] list.

## attr:Option.value

The value chosen, of any [[type:Value]] type. Compared with `===`, so use
primitives (text, numbers, `null`), not objects.

## attr:Option.label

The text shown. Typing a letter in the open list jumps to the next label
starting with it.

## class:Picker

Tag `aster-picker`. Bind it with [[attr:BoundField.model]] and
[[attr:BoundField.field]] to a foreign key, and give it
[[attr:Picker.options]]. The input shows the related record's name; typing
filters the list, and choosing an option writes its key to the model. Focus
or a click selects the text, so typing replaces it.

How typing filters depends on the options:

- A [[class:Collection]] loads whole when the list first opens, and typing
  filters what's loaded, ignoring case.
- A [[class:PickerOptions]] loads its first page on opening. If every option
  fits in one page, typing filters what's loaded; otherwise, 200 ms after
  typing stops, it searches on the server through a collection of its own,
  showing "Searching…" until the answer arrives.

Scrolling near the end of the list, or moving the active option near it,
loads the next page. While text is typed, a polite live region says the
count: "12 matches", or "1,204 matches, 50 shown" when not all are loaded.
An empty list says "Nothing matches “text”." or "No options.".

Keys: ↓/↑ open the list and move; Page Down/Page Up move ten; Home/End go to
the first and last option; Enter chooses; Escape closes the list and puts
back the shown name; Tab leaves without choosing. With `multiple`, Backspace
in the empty input removes the last chip. Focus stays in the input, which is
`role="combobox"`; the active option is its `aria-activedescendant`.

With a [[class:PickerOptions]] the picker also shows:

- **Descriptions.** [[attr:OptionsSpec.description]] shows a wrapping second
  line under each option name, for example a severity definition.
- **Presentation.** [[attr:OptionsSpec.presentation]] formats names and can
  render a custom, non-interactive option label.
- **Columns.** With [[attr:OptionsSpec.columns]], a header row of buttons
  that sort the options on the server by that field; a second press reverses
  the sort. The header is outside the listbox and reached with Tab; the list
  stays open while focus is in the picker.
- **Headings.** With [[attr:OptionsSpec.groupBy]], a heading over each run of
  options with the same value.
- **A value outside the options.** When a [[attr:OptionsSpec.filter]] no
  longer includes the current value, the value stays, and a hint under the
  field says so, using [[attr:OptionsSpec.outside]].
- **Create.** With [[attr:OptionsSpec.create]], typed text adds "Create
  “text”…" at the end of the list. Choosing it opens a small form with the
  display field filled in and the listed fields; Create saves a new record
  and selects it, and Escape or Cancel returns to the input.

The picker raises no event when bound: read the value from the model. Only
with [[attr:Picker.multiple]] does it fire [[event:Picker.change]].

```ts
import { PickerOptions } from "@getaster/elements";

// A short list: every person, loaded on first open.
const people = ctx.collection({ set: "People", orderBy: [{ field: "name" }] });
html`<aster-picker .model=${edit} .field=${"assigneeId"} .options=${people} .labelled=${true}></aster-picker>`;

// A large set with columns, headings and Create.
const clients = new PickerOptions(ctx, {
  set: "Clients",
  columns: ["city", "industry"],
  widths: { city: "minmax(6rem, 0.8fr)", industry: "minmax(7rem, 1fr)" },
  groupBy: "country",
  searchFields: ["name", "city"],
  create: ["city", "country", "industry"],
});
html`<aster-picker .model=${edit} .field=${"clientId"} .options=${clients} .labelled=${true}></aster-picker>`;
```

## method:Picker.focus

Focuses the input.

## attr:Picker.options

A [[class:Collection]] of the related records, or a [[class:PickerOptions]].
Default `undefined`: the list is empty. A collection suits a few hundred
records at most, since it loads whole; use `PickerOptions` above that.

## attr:Picker.display

With a plain [[class:Collection]]: the field of each record shown as its
name and searched by typing. Default `""`, which uses the type's title field
(`AsterData.TitleField`), then [[attr:Picker.valueField]]. Ignored with a
[[class:PickerOptions]], which has [[attr:OptionsSpec.display]].

## attr:Picker.valueField

The field of the chosen record written as the value. Default `""`, which
uses the record's key: the first key field of the options' entity type, or
`"id"` when there are no options yet. Set it only when the foreign key
refers to a field other than the key.

## attr:Picker.multiple

When `true`, the picker holds several values in [[attr:Picker.values]], shown
as chips in the frame, each with a Remove button ("Remove Ada Lovelace").
Choosing an option adds or removes it and leaves the list open, with chosen
options checked; the list is `aria-multiselectable`. Every change fires
[[event:Picker.change]]. The model isn't read or written. Default `false`.

```ts
import { signal } from "@preact/signals-core";

const chosen = signal<readonly Value[]>([]);
html`<aster-picker .multiple=${true} .label=${"People"} .options=${people} .values=${chosen.value}
  @change=${(e: CustomEvent<readonly Value[]>) => (chosen.value = e.detail)}></aster-picker>`;
```

## attr:Picker.values

The chosen keys, in the order chosen. Default `[]`. Set it to give the
starting values; the picker updates it on every change.

## attr:Picker.placeholder

Shown in the empty input. Default `""`, which shows "None" on a nullable
field or with `multiple`, and "Choose…" otherwise. Hidden once a `multiple`
picker has chips.

## event:Picker.change

Fires only with [[attr:Picker.multiple]], when an option is toggled, a chip
is removed (by its button or Backspace), or a created record is added.
`detail` is the new array of values, which [[attr:Picker.values]] already
holds. It bubbles.

## class:PickerOptions

Make one per source of options and share it: every picker that uses it reads
the same [[attr:PickerOptions.all]] collection, so the options load once.
It throws a `SchemaError` if `spec.set` isn't an entity set in the
service's metadata.

- `ctx`: the [[class:DataContext]].
- `spec`: the [[object:OptionsSpec]].

The picker uses everything here; an app usually only constructs it and
passes it to [[attr:Picker.options]] or [[attr:FormField.options]]. The
members are public for controls of your own.

```ts
import { PickerOptions } from "@getaster/elements";
import { computed } from "@preact/signals-core";

// Regions of the country chosen on this record, following it as it changes.
const regions = new PickerOptions(ctx, {
  set: "Regions",
  filter: computed(() => ({ op: "eq", field: "countryId", value: edit.values.value.countryId ?? null })),
  outside: "isn’t in this country.",
});
```

## attr:PickerOptions.ctx

The [[class:DataContext]] it was made with.

## attr:PickerOptions.spec

The [[object:OptionsSpec]] it was made with.

## attr:PickerOptions.type

The entity type of [[attr:OptionsSpec.set]], from the service's metadata.

## attr:PickerOptions.key

The name of the type's first key field: what a picker writes as the value.

## attr:PickerOptions.display

The field shown as each option's name: [[attr:OptionsSpec.display]], or the
type's title field, or [[attr:PickerOptions.key]].

## attr:PickerOptions.pageSize

[[attr:OptionsSpec.pageSize]], or `50`.

## attr:PickerOptions.all

A [[class:Collection]] over the spec's set, filter and order, with
[[attr:PickerOptions.pageSize]] records per page. It follows a filter signal
and [[attr:PickerOptions.sort]]. Its `count` decides
[[attr:PickerOptions.small]].

## attr:PickerOptions.sort

A signal holding the order chosen from the column headers, or `undefined`
for the spec's order. [[method:PickerOptions.sortBy]] sets it; setting it
directly re-orders every picker that uses these options.

## attr:PickerOptions.small

`false` until the count of [[attr:PickerOptions.all]] is known, so a picker
searches on the server until then. Reading it inside `render()` tracks the
count.

## method:PickerOptions.sortBy

The first press sorts ascending by `field`; pressing the same field again
toggles between descending and ascending. A different field starts
ascending. [[attr:OptionsSpec.groupBy]], when set, still comes first.

- `field`: the field to sort by, usually the display field or one of the
  columns.

## method:PickerOptions.tracks

Returns the CSS `grid-template-columns` value for the list: a `12px` check
column when `multiple` is true, then the name and each column, using
[[attr:OptionsSpec.widths]] where given, `minmax(0, 1.4fr)` for the name and
`minmax(0, 1fr)` for each column otherwise.

- `multiple`: whether the picker shows a check column.

## method:PickerOptions.query

Builds the [[object:Query]] for the options.

- `base`: the filter's current criteria, or `undefined`.
- `search`: typed text, optional. When given and not blank, each of
  [[attr:OptionsSpec.searchFields]] is matched with a case-insensitive
  `contains`, any field matching.

Returns a query over the spec's set whose filter is `base` and the search
together, ordered by [[attr:OptionsSpec.groupBy]] first and then by
[[attr:PickerOptions.sort]], the spec's `orderBy`, or the display field.
Called inside a `computed`, it tracks the sort.

## method:PickerOptions.search

Returns a new [[class:Collection]] whose query follows `search` and the
filter. A picker makes one when typed text needs the server, and releases it
when the list closes.

- `search`: a signal of the typed text.

Call [[method:PickerOptions.release]] when done with it, or its records stay
in use.

## method:PickerOptions.release

Releases a collection made by [[method:PickerOptions.search]], through
[[method:DataContext.release]]. Don't release [[attr:PickerOptions.all]],
which other pickers share.

- `collection`: the collection to release.

## method:PickerOptions.record

- `value`: a key value, as stored in the foreign key.

Returns a signal of the record, from the store or fetched (batched with
other lookups) through [[method:DataContext.lookup]]; it holds `undefined`
until the record arrives. Returns `undefined` itself for a `null` or
`undefined` value.

## method:PickerOptions.fits

Used to show [[attr:OptionsSpec.outside]].

- `entity`: the record, usually the current value's.

Returns `true` when there's no filter or the record matches it, and `false`
when it doesn't. Returns `undefined` when the filter can't be evaluated in
the browser, such as criteria over related records that aren't loaded; the
picker then says nothing.

## method:PickerOptions.text

The text of one field of a record, as an option shows it.

- `entity`: the record.
- `field`: the field. Default [[attr:PickerOptions.display]].

Returns the allowed value's label when the field has one, `""` for `null`,
and the value as text otherwise.

## object:OptionsSpec

Only [[attr:OptionsSpec.set]] is required. Give it to the
[[class:PickerOptions]] constructor.

```ts
const spec: OptionsSpec = {
  set: "People",
  display: "name",
  searchFields: ["name", "email"],
  columns: ["team"],
  orderBy: [{ field: "name" }],
  pageSize: 100,
};
```

## attr:OptionsSpec.set

The entity set the options come from, such as `"People"`. Its type's key is
what the picker writes.

## attr:OptionsSpec.filter

Plain [[type:Criteria]] fix the options. A signal of criteria re-queries
them whenever it changes; `undefined` from the signal means no filter. A
value the filter no longer allows stays in the field, with a hint
([[attr:OptionsSpec.outside]]).

```ts
filter: computed((): Criteria => ({ op: "eq", field: "projectId", value: scope.value("project.record.id").value as number })),
```

## attr:OptionsSpec.orderBy

[[object:SortKey]]s for the options. A person's choice from the column
headers replaces it until the options are made again.

## attr:OptionsSpec.display

Shown as the option's name in the list and in the input, and searched by
default.

## attr:OptionsSpec.description

Optional field on the option entity type. Its formatted value wraps under the
option name and is available as the option's accessible description. Empty
values take up no space. With columns, it wraps within the name column. The
picker continues to show the short name in the input and selection chips.
Add the description field to [[attr:OptionsSpec.searchFields]] to search it.

```ts
const priorities = new PickerOptions(ctx, {
  set: "Priorities",
  display: "name",
  description: "meaning",
  orderBy: [{ field: "rank" }],
});
```

In YAML composition, expose `priorities` from the model and reference it in
the picker's `options` with `{ ref: model.priorities }`.

## attr:OptionsSpec.searchFields

Typing matches any of them with `contains`. Default `[display]`. Searching
on the server needs the fields to support `contains` in the service's
`$filter`. Column display formatting does not change which values match.

## attr:OptionsSpec.presentation

The shared field presentation for the option's display field. `format`,
`valueMap`, and `formatter` can supply its plain name. The value map is keyed
by the raw display-field value. A JavaScript `display` callback can render
the name with additional visual detail in the option and selected chips.
The callback receives the same loaded, visible record fields as Grid and Form
presentation callbacks. Its view is decorative and cannot receive focus.
The option keeps the plain accessible name and any configured description.
The input shows the plain name. Searching still uses `searchFields` and
selecting still writes the record key.

```ts
const projects = new PickerOptions(ctx, {
  set: "Projects",
  display: "name",
  presentation: {
    display: ({ value, entity }) => html`<span class="aster-status"
      data-tone=${entity.featured ? "accent" : "neutral"}>${value}</span>`,
  },
});
```

For YAML composition, validate the presentation when constructing the
`PickerOptions` source in the model. Pass the source to `options` by model
reference, for example `{ ref: model.projects }`.

## attr:OptionsSpec.columns

Field names shown after the name, each with a sortable header labelled with
the field's title. The cells use shared field formatting for dates, timestamps,
numeric metadata and allowed-value labels. Headers sort by the underlying
field values. Without columns, the list has no header.

## attr:OptionsSpec.fieldPresentation

A [[object:FieldPresentations]] map shared with Grid and Form. Use `fields`
to override a particular field and `types` to configure a semantic type.
[[attr:OptionsSpec.presentation]] takes precedence on the display field.
Cell views are inert and decorative. The option exposes the formatted text
from the formatter, value map or default field text to assistive technology.
Email treatment uses plain text in options and chips. To format a timestamp
used as the option name, provide a formatter for the display field.

```ts
const projects = new PickerOptions(ctx, {
  set: "Projects",
  display: "name",
  columns: ["updatedAt", "budget"],
  fieldPresentation: {
    fields: { budget: { format: { kind: "number", style: "currency", currency: "GBP" } } },
  },
});
```

In YAML composition, construct and validate the source in the model and
pass it through `options: { ref: model.projects }`.

## attr:OptionsSpec.widths

Track sizes by field name, including the display field's, such as
`{ name: "minmax(0, 2fr)", city: "8rem" }`. Fields not listed share the
rest. See [[method:PickerOptions.tracks]].

## attr:OptionsSpec.groupBy

The options are sorted by this field first, and each run of options with the
same value gets a heading (`role="group"`, labelled by the heading). A record
with no value goes under "None".

## attr:OptionsSpec.pageSize

Records per page for the options and for each server search. Default `50`.
It also decides when typing searches on the server: when there are more
options than this.

## attr:OptionsSpec.create

The display field is always first in the form, filled with the typed text.
Fields with allowed values are selects, others text fields. The new record
is saved through an [[class:EditModel]] when the person presses Create, with
its validation; a failure shows in the form. Omit it to offer no Create.

## attr:OptionsSpec.outside

The hint starts with the current value's name, so write the rest of the
sentence: `"isn’t on this project’s team."`. Default "isn’t among the options
now.". It's part of the input's `aria-describedby`.

## class:TreePicker

Tag `aster-tree-picker`. A form and a list editor column create it for you:
[[staticMethod:controlFor]] gives one to a field whose `options` is a
[[class:TreeChoices]], and to a foreign key into a tree set when it has no
`options` (see [[group:forms]]). Bind it by hand with [[attr:BoundField.model]] and
[[attr:BoundField.field]] to the field that holds a node's key, and give it
[[attr:TreePicker.options]]. Use it where names repeat across branches, so a
flat list can't tell them apart. The closed control shows the chosen node's
name, with its path under it ("Client details › Trading address"); the path
is also the input's description ("In Client details, Trading address").

Opening reveals the chosen node, loading the levels above it. Typing filters
the tree, 200 ms after typing stops, to the matches and the folders leading
to them; folders that are there only as a path are drawn quieter. The first
match that can be chosen is active. The list says "Searching…", "Too many
matches; type more." or "Nothing matches “text”." as needed.

Keys: ↓/↑ open and move; Enter chooses (on a folder that can't be chosen, it
opens or closes it); Escape closes and puts back the name. Once ↓/↑ have
moved in the tree since the last typing, → opens a folder or moves into it,
← closes it or moves to its parent, and Home/End go to the first and last
row; before that, those keys move the caret in the input. The popup is
`role="tree"` with `treeitem` rows carrying `aria-level`, `aria-posinset`
and `aria-setsize`. Focus stays in the input; the active row is its
`aria-activedescendant`.

Each picker that opens gets its own [[class:Tree]] from its options, so which
folders are open is per picker; it's disposed when the element is removed.

```ts
import { TreeChoices } from "@getaster/elements";

const categories = new TreeChoices(ctx, {
  set: "Categories",
  parentField: "parentId",
  orderBy: [{ field: "name" }],
  choosable: (c) => c.kind !== "group",
});
html`<aster-tree-picker .model=${edit} .field=${"categoryId"} .options=${categories} .labelled=${true}></aster-tree-picker>`;
```

## method:TreePicker.focus

Focuses the input.

## attr:TreePicker.options

The [[class:TreeChoices]] the tree comes from. Default `undefined`: the
control doesn't open.

## attr:TreePicker.placeholder

Shown in the empty input. Default `""`, which shows "None" on a nullable
field and "Choose…" otherwise.

## attr:TreePicker.clearable

Set to `true` to show a Clear button inside the field, beside the dropdown
arrow. It appears when an editable, nullable field has a selection. Clearing
sets the value to `null` and returns focus to the input. Default `false`.

## attr:TreePicker.actions

Additional [[object:FieldAction]] buttons inside the field, before Clear and
the dropdown arrow. Default `[]`. The callback gets the selected key as
`value` and the current input text as `text`.

## class:TreeChoices

Make one per hierarchy and share it between tree pickers. It throws a
`SchemaError` if `spec.set` isn't an entity set in the metadata.

- `ctx`: the [[class:DataContext]].
- `spec`: the [[object:TreeChoicesSpec]].

A top-level node is one whose parent field holds the parent field's root
value (`AsterData.RootValue`), or `null` when the metadata gives none.

Besides feeding [[class:TreePicker]], [[method:TreeChoices.trail]] is useful
on its own for showing where a node sits:

```ts
const record = categories.record(task.categoryId)?.value;
const where = record ? [...categories.trail(record), categories.text(record)].join(" › ") : "";
```

## classMethod:TreeChoices.of

`TreeChoices.of(ctx, set)` is the default choices for a foreign key into `set`,
when the metadata makes `set` a tree, or `undefined` when it doesn't. A set is
a tree when its type has a single-valued navigation to its own set,
constrained by one field (such as `Task.parent` on `parentId`): that field is
the parent field. The node shows the type's title field, every node can be
chosen, and siblings are in the server's order. One instance is kept per
context and set, so every form on a context shares it. [[staticMethod:controlFor]]
uses it; make a `TreeChoices` yourself to choose a display, search fields, an
order or which nodes can be chosen.

```ts
const tasks = TreeChoices.of(ctx, "Tasks"); // parentField "parentId"
const projects = TreeChoices.of(ctx, "Projects"); // undefined: not a tree
```

## attr:TreeChoices.ctx

The [[class:DataContext]] it was made with.

## attr:TreeChoices.spec

The [[object:TreeChoicesSpec]] it was made with.

## attr:TreeChoices.type

The entity type of the set, from the metadata.

## attr:TreeChoices.key

The name of the type's first key field: what the tree picker writes.

## attr:TreeChoices.display

The field shown as a node's name: [[attr:TreeChoicesSpec.display]], or the
type's title field, or [[attr:TreeChoices.key]].

## method:TreeChoices.tree

- `search`: a signal of the typed text. When it isn't blank, the tree's
  filter matches any of the search fields with a case-insensitive
  `contains`.

Returns a new [[class:Tree]] over the set, ordered by
[[attr:TreeChoicesSpec.orderBy]]. Call its `dispose()` when done.

## method:TreeChoices.record

- `value`: a key value.

Returns a signal of the record, fetched if it isn't in the store, or
`undefined` for a `null` or `undefined` value.

## method:TreeChoices.text

Returns the record's display field as text, or `""` when it's empty. Unlike
[[method:PickerOptions.text]], it doesn't use allowed-value labels.

- `entity`: the record.

## method:TreeChoices.trail

- `entity`: the node.

Returns its ancestors' names, top level first, excluding the node itself.
An ancestor not yet in the store is fetched and shown as "…" (with nothing
above it) until it arrives; called inside `render()`, the trail fills in by
itself. A loop in the parent links ends the trail rather than hanging.

## method:TreeChoices.canChoose

- `entity`: the node.

Returns [[attr:TreeChoicesSpec.choosable]]'s answer, or `true` without one.

## method:TreeChoices.matches

Whether a node matches typed text, for drawing the folders on a match's path
quieter than the matches.

- `entity`: the node.
- `typed`: the text typed.

Returns `true` when any search field contains the text, ignoring case;
`false` for blank text.

## object:TreeChoicesSpec

Give it to the [[class:TreeChoices]] constructor. `set` and `parentField`
are required.

## attr:TreeChoicesSpec.set

The self-referencing entity set, such as `"Categories"`.

## attr:TreeChoicesSpec.parentField

Holds the parent's key, or the root value on a top-level node.

## attr:TreeChoicesSpec.display

Shown as the node's name and searched by default.

## attr:TreeChoicesSpec.searchFields

Typing matches any of them. Default `[display]`.

## attr:TreeChoicesSpec.orderBy

[[object:SortKey]]s applied within each level. Default none, which is the
server's order.

## attr:TreeChoicesSpec.base

A fixed [[type:Criteria]] or a signal of criteria that limits the whole
candidate tree, including ancestors shown during a search. Search narrows
this tree further. A saved selection still shows its resolved label when
the base excludes it.

```ts
const choices = new TreeChoices(ctx, {
  set: "Categories",
  parentField: "parentId",
  base: { op: "eq", field: "active", value: true },
});
```

## attr:TreeChoicesSpec.choosable

Called with each node's record. A node it refuses is drawn as a group: Enter
or a click opens or closes it rather than choosing it. Use it for headings
that only organise, or to refuse a node and its descendants, such as when
choosing a new parent for a node.

```ts
choosable: (node) => node.kind === "question",
```

## class:DateField

Tag `aster-date`. Bind it with [[attr:BoundField.model]] and
[[attr:BoundField.field]] to an `Edm.Date` field. The value is the date as
`YYYY-MM-DD` text, with no time zone, as `Edm.Date` holds it.

Typing accepts the forms in [[staticMethod:parseDate]] and writes the date
as it's typed: a recognised date as `YYYY-MM-DD`, empty as `null`, and
anything else as the text, so the model's validation can say it isn't a
date. While the input has focus it shows exactly what was typed; on leaving
it shows the date in [[attr:DateField.format]]. The placeholder is "None" on
a nullable field and "A date, like 7 Oct" otherwise, or
[[attr:DateField.placeholder]].

Inside a [[class:PageScope]] with [[attr:PageScope.regional]] formats, the
field shows and reads dates the region's way. At rest it shows the date in
[[attr:DateField.format]] for that locale, such as `23 Nov 2026`,
`Nov 23, 2026` or `23. Nov. 2026`, and it reads that text back.

Typing accepts these forms:
- ISO `2026-11-23`, always.
- Numbers in the locale's order (`23/11/2026`, `11/23/2026`, `23.11.2026`,
  `2026/11/23`), with any punctuation between them. The year is optional, and
  a two-digit year falls between 80 years before this year and 19 after.
- A day and a month name in the locale's language or English, in either
  order. A month name of several words or with a number, such as Levantine
  Arabic `كانون ٢` for January, is read whole.

Text that can't be read only one way stays as typed, and validation refuses
it.

A draft keeps the locale it began under until the input loses focus, so a
region change while typing changes nothing until then. The calendar uses the
locale's first day of the week, month heading and day names. It keeps them
while it is open, and a region change applies when it next opens.

The calendar button, named "Choose" and the label, opens a date-picker
dialog under the input (the WAI-ARIA APG date picker dialog). The month
heading is a polite live region, each day is named in full ("Wednesday 7
October 2026"), the chosen day is `aria-selected` and today
`aria-current="date"`. Keys in the grid: ←/→ move a day, ↑/↓ a week, Page
Up/Page Down a month and with Shift a year, Home/End go to the first and last
day of the week, Enter or Space choose. Tab cycles through the year and month
buttons and the grid; Escape closes and returns focus to the button, and a
press outside closes it. Choosing a day writes it and returns focus to the
input, or keeps the calendar open with [[attr:DateField.dismissOnSelect]]
`false`. Days outside [[attr:DateField.min]] and [[attr:DateField.max]] are
shown with `aria-disabled` and can't be chosen. Read-only, there is no
calendar button; disabled, the input and the button are natively disabled.

The field validates its own value against the bounds: a date before `min`
says "Choose 5 Oct 2026 or later.", after `max` "Choose 20 Oct 2026 or
earlier.". This check stays under the field; it isn't part of the model's
error summary.

```ts
html`<aster-date .model=${edit} .field=${"due"} .labelled=${true}
  .min=${"2026-10-01"} .max=${"2026-12-31"} .format=${"short"}></aster-date>`;
```

## method:DateField.focus

Focuses the text input.

## attr:DateField.min

The earliest date that can be chosen, as `YYYY-MM-DD`, inclusive. Default
`undefined`. Invalid text throws when set. Bounds the calendar and validates
a typed date.

```ts
date.min = "2026-10-01";
```

## attr:DateField.max

The latest date that can be chosen, as `YYYY-MM-DD`, inclusive. Default
`undefined`. Invalid text throws when set. Bounds the calendar and validates
a typed date.

## attr:DateField.format

How a date is written in the input when it isn't being typed: `"medium"`
(the default, "7 Oct 2026"), `"short"` ("7 Oct 26") or `"iso"`
("2026-10-07"). It affects display only; typing accepts every form
[[staticMethod:parseDate]] knows.

```ts
date.format = "iso";
```

## attr:DateField.placeholder

Placeholder text. Default: "None" on a nullable field, "A date, like 7 Oct"
otherwise. [[object:FormField]] carries it as `placeholder`.

## attr:DateField.dismissOnSelect

Whether choosing a day closes the calendar. Default `true`, which also
returns focus to the input. With `false` the calendar stays open so several
glances stay in place; the value updates each time.

```ts
date.dismissOnSelect = false;
```

## type:DateFormat

How [[class:DateField]] writes a date: `"medium" | "short" | "iso"`.

## staticMethod:formatDate

- `value`: a date as `YYYY-MM-DD`.
- `format`: [[type:DateFormat]], default `"medium"`.
- `regional` (optional): `{ locale }`, such as a page's [[object:RegionalFormats]].

Returns the date in that format: "7 Oct 2026", "7 Oct 26" or
"2026-10-07". Text in any other form, including something typed that isn't
a date, comes back unchanged, so it's safe to call on whatever a date field
holds.

With `regional`, `"medium"` and `"short"` use that locale's order and month
name, such as "Dec 7, 2026" for `en-US` or "7. Dez. 2026" for `de-DE`. The
stored day never moves, whatever the time zone. A locale that writes its months
only as numbers keeps the default style, so the day and month can't be read the
wrong way round. `"iso"` is unaffected.

```ts
formatDate("2026-10-07"); // "7 Oct 2026"
formatDate("next week");  // "next week"
formatDate("2026-12-07", "medium", { locale: "en-US" }); // "Dec 7, 2026"
```

## staticMethod:parseDate

- `text`: what was typed. Case, extra spaces and commas don't matter.
- `thisYear`: the year for a date typed without one.

Two-digit years mean 20xx. A month name is matched on its first three
letters, so "Sept" and "September" both work, and a full stop after it is
allowed. Day-first numeric dates accept `/`, `.` or `-` between parts.
Returns the date as `YYYY-MM-DD`, or `undefined` when the text isn't a date
in one of these forms or names a day that doesn't exist (31 June).

```ts
parseDate("7/10/26", 2026);       // "2026-10-07"
parseDate("Oct 7", 2026);         // "2026-10-07"
parseDate("7 September", 2026);   // "2026-09-07"
parseDate("31 Jun 2026", 2026);   // undefined
```

## staticMethod:setClock

[[class:DateField]] and the calendar take "today" from it: for the year of a
date typed without one, and for the calendar's opening month and its
`aria-current` day. Today is the clock's date in UTC, so near midnight it
can differ from the person's local date.

- `clock`: returns the current time in milliseconds, like `Date.now`.

Call it once at start-up. A frozen clock makes tests and screenshots
repeatable.

```ts
import { setClock } from "@getaster/elements";

const frozen = Date.parse("2026-10-07T12:00:00Z");
setClock(() => frozen);
```

## class:Field

Tag `aster-field`. Bind it with [[attr:BoundField.model]] and
[[attr:BoundField.field]]. It shows the value through
[[staticMethod:formatValue]] and writes every keystroke back through
[[staticMethod:parseInput]]; while a decimal is typed it shows the typed text
rather than padding it. Numeric types get `inputmode="numeric"` (whole
numbers) or `"decimal"`, so a touch keyboard shows digits. An `Edm.String`
with no allowed values and a maximum length over 500 is a textarea that
grows with its text up to a maximum height, where the browser supports CSS
`field-sizing`.

Read-only by its state, the input is `readonly`: it takes focus, and its
reason can be read.

Without a model it's a standalone text field for page state, such as a
search box: it shows [[attr:Field.value]], typing updates `value`, and the
native `input` and `change` events bubble from the inner input. Use
[[attr:BoundField.hostReadOnly]] and [[attr:BoundField.hostDisabled]] for
its state.

Inside a native `<form>` it is a form-associated control for page state:
[[attr:Field.name]], [[attr:Field.required]], [[attr:Field.maxLength]] and
[[attr:Field.type]] go to the real input, so `FormData`, Enter to submit and
browser autofill work. An invalid `requestSubmit()` or
[[method:Field.reportValidity]] shows the message under the field, in the same
markup as a bound field's error, and focuses the first invalid control;
`form.reset()` returns the field to [[attr:Field.defaultValue]]. See the guide
"Building a standalone form". With a model set, these properties have no effect.

```ts
// Bound, with a button beside it.
html`<aster-field .model=${invite} .field=${"name"} .label=${"Invite by name or email"}
  .placeholder=${"Name or email address"}
  .trailing=${html`<aster-button .type=${"submit"} .label=${"Invite"}></aster-button>`}></aster-field>`;

// Unbound: a search box that filters as you type.
html`<aster-field .label=${"Search messages"} .value=${query.value} .keyboard=${"search"}
  @input=${(e: Event) => (query.value = (e.currentTarget as Field).value)}></aster-field>`;

// Unbound and read-only: a link to copy.
html`<aster-field .value=${url} .readOnly=${true} .label=${"Share link"}></aster-field>`;
```

## method:Field.focus

Focuses the input or textarea.

## attr:Field.name

The name the real input submits under in a `<form>`, and the name browsers
use to autofill it. Standalone only. Default `""`: the input is not
submitted.

## attr:Field.required

Standalone only. `true` makes an empty or blank value invalid, sets the real
input's `required` and `aria-required`, and shows the required message when
the form is submitted. `false` says the field is optional: with a shown label
it adds the "Optional" marker a bound field shows. Default `undefined`:
neither.

## attr:Field.maxLength

Standalone only. The most characters the real input accepts, as its
`maxlength`. A value longer than this (set by script) is invalid with the
[[object:FieldValidationMessages]] `tooLong` message. Default `undefined`.

## attr:Field.type

Standalone only: `"text"`, `"email"`, `"tel"`, `"url"` or `"search"`, the real
input's `type`. It chooses the mobile keyboard and the browser's own validity
(an `email` input rejects text that isn't an address, with the `invalidType`
message). A masked field stays a password input. Default `"text"`.

## type:FieldType

`"text" | "email" | "tel" | "url" | "search"`: the values of [[attr:Field.type]].

## attr:Field.defaultValue

Standalone only: the text `form.reset()` restores. Setting [[attr:Field.value]]
doesn't change it. Default `""`.

## attr:Field.validationMessages

Standalone only: replaces the built-in messages for this field, as an
[[object:FieldValidationMessages]]. Without a key the page's message catalog
supplies the text (`aster.field.required`, `aster.field.tooLong`,
`aster.field.invalidType`), in the page's language. Default `undefined`.

```ts
field.validationMessages = { required: "Enter your name." };
```

## object:FieldValidationMessages

Replacement validation text for a [[class:Field]] or [[class:Choice]]: `required`
for an empty value, `tooLong` for a value over [[attr:Field.maxLength]] (it may
use `{max}` and `{length}`), and `invalidType` for a value the input type
rejects. Each is non-blank text.

## attr:Field.form

The `<form>` that owns the field, or `null`.

## attr:Field.validationMessage

The message the field shows now for its value, or `""` when it is valid.

## method:Field.setCustomValidity

`setCustomValidity(message)` makes the field invalid with `message`, such as a
server's "That address is already registered". The field stays invalid until
the person edits it, the form resets, or you call it with `""`. It shows when
[[method:Field.reportValidity]] runs or the form next fails to submit.

## method:Field.checkValidity

Returns whether the value satisfies every constraint. It shows nothing and
fires no event.

## method:Field.reportValidity

Returns whether the value is valid. When it isn't, the browser's `invalid`
event fires, the field shows its message and takes focus. A failed
`form.requestSubmit()` and `form.reportValidity()` do the same for every
invalid control in the form, and only the first takes focus. A form with
`novalidate` is not stopped from submitting by the browser, but
`reportValidity()` still reports.

## attr:Field.value

The text when there's no model. Default `""`. Typing updates it; setting it
re-renders the input with the new text.

## attr:Field.placeholder

Shown in the empty input. Default `""` (none). Don't use it in place of a
label.

## attr:Field.readOnly

Makes the input `readonly` whether or not the field's state is read-only,
and selects the whole text on focus, ready to copy. Default `false`. It adds
no reason; for a reason, make the field read-only through the model's rules.

## attr:Field.inputDirection

Direction of the native input or textarea. Use `"auto"` to follow the
first strong directional character in the value, or `"ltr"` or `"rtl"`
when the value has a known direction. `undefined` inherits the surrounding
direction. Use `"ltr"` for email addresses, URLs and phone numbers. The label,
help text and actions follow the surrounding interface.

## attr:Field.keyboard

Any `inputmode` value: `"numeric"`, `"decimal"`, `"email"`, `"tel"`, `"url"`
or `"search"`. Default `""`, which uses the type's mode, if any.

```ts
html`<aster-field .model=${edit} .field=${"phone"} .keyboard=${"tel"}></aster-field>`;
```

## attr:Field.masked

Set `true` for a native password input. Set `{ reveal: true }` to add a
**Show value** toggle. The input masks itself again when focus leaves the
field, when it disconnects, or when its model, record key or field changes.
Default `false`. The toggle is unavailable when read-only or disabled.
A read-only masked field shows eight bullets for a nonempty value.

Use this with a standalone string or a bound `Edm.String`. The control is
single-line even when metadata allows more than 500 characters. Masked
inputs ignore `multiline`, `rows` and `keyboard`.

Field errors, pending descriptions and the Revert button conceal the value.
An empty required field displays a required-field message.
The actual value remains available through the usual Field and EditModel
APIs. The application controls what it stores and what other views,
custom actions and record-level errors display.

```ts
html`<aster-field .label=${"Access token"} .labelled=${true}
  .masked=${{ reveal: true }} .autocomplete=${"off"}></aster-field>`;
```

## attr:Field.suggestions

Optional completions for a single-line, unmasked string field. Typing
keeps the ordinary Field value and validation. Open the list with
**Show suggestions** or an arrow key. Use the arrow keys to move and Enter
to choose. With no active suggestion, Enter closes the list, keeps the
typed value and allows the form to submit as usual. Escape closes the list,
and leaving the field keeps the typed value. Choosing a different suggestion
emits one bubbling `input` event.
A choice equal to the current text does not emit an input event.

Supply a string array or a [[class:PickerOptions]] source, as
[[type:TextSuggestions]]. For an array, suggestions match a case-insensitive
substring in array order, with at most 50 matches shown. Assign a new
array to `suggestions` to update the list; an open list updates in place.
For a record source, the
string in its `display` field is what the control writes.
Search uses the source's filter and search fields. The list skips blank,
hidden and unavailable values and keeps the first occurrence of each
exact string.

```ts
versionField.suggestions = ["1.17.0", "1.16.1"];
osField.suggestions = new PickerOptions(ctx, {
  set: "ChoiceOption",
  display: "label",
  filter: { op: "eq", field: "list_id", value: "os" },
  orderBy: [{ field: "position" }],
});
```

The list uses the source's query configuration. Picker-specific settings
such as columns, group headings, display presentation and creation are
invalid on a suggestion source. Keep the browser `autocomplete` token
at its default of `"off"` if browser autofill would overlap the list.

## type:TextSuggestions

A readonly array of strings or a [[class:PickerOptions]] source whose
display field is `Edm.String`. YAML can use an array literal or a
named PickerOptions model reference.

## attr:Field.autocomplete

Browser autocomplete tokens, such as `"email"`, `"current-password"` or
`"new-password"`. Single-line inputs default to `"off"`. A textarea omits
the attribute by default. This is a hint to browsers and password managers,
which may still offer to fill a field.

## attr:Field.multiline

`true` edits the value in a textarea that grows with the text, whatever the
field's metadata says about its length. A string field that allows more than
500 characters does so already; use this for unrestricted text, rather than
giving the field a maximum length it doesn't have. Shift+Enter adds a line
where Enter submits, as in a [[class:ListEditor]] row. Default `false`.

```ts
html`<aster-field .model=${edit} .field=${"description"} .multiline=${true}></aster-field>`;
```

## attr:Field.rows

How many lines a multiline field shows when it's empty, such as 8 for the
body of a message; it grows with the text from there, up to a maximum
height, then scrolls. Setting it makes the field multiline. Default
`undefined`: two lines. A whole number of at least 1.

```ts
html`<aster-field .label=${"Message"} .rows=${8} .value=${draft.value}
  @input=${(e: Event) => (draft.value = (e.currentTarget as Field).value)}></aster-field>`;
```

## attr:Field.trailing

A template shown beside the frame, inside the same row, such as an Invite
or Copy button. The error and hint span under both. Default `nothing`.

## attr:Field.actions

A list of [[object:FieldAction]] buttons inside the text field or textarea,
in the order supplied. Default `[]`. Each enabled button is a tab stop.
Use the built-in `trailing` property for a separate button beside the field.

```ts
field.actions = [{ label: "Copy link", icon: "copy", run: ({ text }) => copyLink(text) }];
```

In YAML composition, give the host's callback a named input. The same
action object works in [[attr:FormField.actions]].

```yaml
type: Field
props:
  label: Share link
  readOnly: true
  value: { ref: inputs.shareLink }
  actions:
    - label: Copy link
      icon: copy
      run: { ref: inputs.copyLink }
```

## object:FieldAction

- `label` is the accessible name and hover text. Use a non-blank label that
  names the action.
- `icon` is a key from `actionIcons`, such as `copy`, or a trusted icon template.
- `run(context)` runs the application callback with [[object:FieldActionContext]].
  The callback owns its error handling and any focus changes.
- `disabled: true` disables that button. A disabled field disables every
  action. Read-only fields allow actions such as Copy.
- `opensDialog: true` tells assistive technology that the button opens a dialog.

## object:FieldActionContext

- `value` is the current model draft value for a bound field or the current input
  text for a standalone text field.
- `text` is the text currently visible in the input.
- `opener` is the button that was activated. Pass it to a dialog to restore
  focus when the dialog closes.

## class:Switch

Tag `aster-switch`. Use it for settings that take effect at once, such as
"Allow comments" on a share link; for a Boolean in a form that's saved
together, use [[class:Check]]. Give it [[attr:Switch.binding]]; the record
must be in the store (loaded by a collection, a lookup or `reload`), or the
switch shows off. Without a binding it's a standalone switch for page
state: see [[attr:Switch.checked]].

Pressing the switch, or anywhere on its row, saves the new value through
[[method:DataContext.update]]. The switch shows the new state at once and is
`aria-busy` while the save runs; presses during the save are ignored. If the
save fails, the switch goes back and the row shows "Couldn’t turn this on:"
with the service's message and "It’s back as it was." under it, with
`role="alert"`. It's a `button` with `role="switch"` and `aria-checked`, so
Space and Enter toggle it. Bound, it raises no event: the store changes, and
everything showing the record follows. Read-only or disabled, it shows the
stored state but doesn't write; [[attr:Switch.onLabel]] and
[[attr:Switch.offLabel]] reword the state beside the switch.

```ts
import { keyText } from "@getaster/data";

const link = keyText([1]);
html`${["allowComments", "allowDownloads"].map(
  (field) => html`<aster-switch .binding=${{ ctx, set: "ShareLinks", key: link, field }}></aster-switch>`,
)}`;
```

## attr:Switch.binding

The record and field to toggle, as a [[object:SwitchBinding]]. Default
`undefined`: a standalone switch showing [[attr:Switch.checked]].

## attr:Switch.checked

The state when there's no binding, for a setting the page keeps itself,
such as "Background refresh". Default `false`. Pressing the switch or its
row updates it and fires `change` on the element; read-only or disabled, it
doesn't. With a binding, the stored record is used instead.

```ts
html`<aster-switch .label=${"Background refresh"} .checked=${refresh.value}
  @change=${(e: Event) => (refresh.value = (e.currentTarget as Switch).checked)}></aster-switch>`;
```

## attr:Switch.label

The row's text and the switch's accessible name. Default `""`, which uses
the field's title, then its name. Give one when there's no binding.

## attr:Switch.disabled

The native disabled state: the switch leaves the tab order, the row doesn't
toggle, and the row is dimmed. Default `false`. Use
[[attr:Switch.readOnly]] to keep it focusable.

```ts
html`<aster-switch .binding=${binding} .disabled=${true}></aster-switch>`;
```

## attr:Switch.readOnly

Stops the switch and its row toggling while keeping it focusable, with
`aria-readonly="true"` and `aria-disabled="true"`. Default `false`.

## attr:Switch.onLabel

Text shown beside the switch while it's on, such as "Visible". Default: no
state text, or "On" when [[attr:Switch.offLabel]] is given. The text is
included in the switch's description.

```ts
html`<aster-switch .binding=${binding} .onLabel=${"Visible"} .offLabel=${"Hidden"}></aster-switch>`;
```

## attr:Switch.offLabel

Text shown beside the switch while it's off, such as "Hidden". Default: no
state text, or "Off" when [[attr:Switch.onLabel]] is given.

## object:SwitchBinding

Which stored record and field an [[class:Switch]] toggles.

## attr:SwitchBinding.ctx

The [[class:DataContext]] that holds the record and saves it.

## attr:SwitchBinding.set

The entity set, such as `"ShareLinks"`.

## attr:SwitchBinding.key

The record's key as [[type:KeyText]], made with `keyText([value])`.

## attr:SwitchBinding.field

An `Edm.Boolean` field. Any value but `true` shows as off.

## class:Slider

Tag: `aster-slider`. A number, or a range between two numbers, chosen by dragging
or with the keyboard. It is a [[class:BoundField]], so it is a form editor like
the others (label, hint, error, changed marking and Revert, read-only reasons), and
it also works on its own with `value` or `values`.

Each thumb is an ARIA `slider` and follows the WAI-ARIA APG slider and multi-thumb
slider patterns. Arrow keys move by [[attr:Slider.step]] (the horizontal arrows
reverse in right-to-left text); Page Up and Page Down move by
[[attr:Slider.largeStep]]; Home and End go to the ends of the thumb's room. With a
pointer, press a thumb to drag it, or press the track to move the nearer thumb
there; Escape during a drag puts it back. A read-only slider stays focusable and
announced but refuses change; a disabled one leaves the tab order.

With [[attr:Slider.range]] there are two thumbs, named "Minimum" and "Maximum"
before the label. They cannot cross: the lower thumb's `aria-valuemax` is the upper
one's value (less [[attr:Slider.minGap]]) and the upper one's `aria-valuemin` the
lower one's. Bind it to two fields with `field` and [[attr:Slider.endField]], or
use `values`.

The slider takes its range from the field's `Validation.Minimum` and
`Validation.Maximum` when [[attr:Slider.min]] and [[attr:Slider.max]] are not set
(else 0 and 100), and its step from the field's scale (else 1). A decimal or 64-bit
integer field is written as exact text; others as numbers. A stored value outside
the range is drawn at the end of the track and flagged as invalid rather than hidden.

```ts
const price = document.createElement("aster-slider") as Slider;
Object.assign(price, {
  label: "Price", labelled: true, range: true, values: [20, 80], step: 5,
  ticks: 25, format: { style: "currency" }, chrome: { input: true, tickLabels: true },
});
price.addEventListener("value-change", (e) => console.log((e as CustomEvent).detail.values));
```

A form uses it with `control: "slider"` (see [[attr:FormField.control]]); pass a
renderer to set `step`, `ticks` or `range`:

```ts
const behind: FormField = { field: "behindDays", control: "slider" };
```

The split of configuration follows the host-configuration contract. Policy: the
model's read-only and disabled state, plus [[attr:Slider.readOnly]] and
[[attr:Slider.disabled]]. Features: none. Chrome: [[attr:Slider.chrome]].
`format` and the other values are plain data, so the same configuration works in a
composition catalog:

```yaml
children:
  price:
    type: Slider
    props:
      label: Price
      labelled: true
      range: true
      values: [20, 80]
      step: 5
      ticks: 25
      format: { style: currency }
      chrome: { input: true, tickLabels: true }
```

### Between: a range as a shared filter

In range mode, [[attr:Slider.filter]] contributes the committed range to the page's
[[class:SharedFilters]] as `field >= low` and `field <= high`, under a name. Every
collection that consumes the shared filter narrows, and the [[class:Slicer]] shows
the range as a removable chip such as "Budget £200k to £300k"; removing the chip
puts the thumbs back to the whole range. Nothing is contributed until the thumb is
released, so a drag does not run a query for every pixel, and a bound at the end of
the range is left out.

```ts
declare const filters: SharedFilters;
declare const slider: Slider;
slider.filter = { filters, by: "budget", field: "budget", set: "Projects", label: "Budget" };
```

The grid's column filter does not offer this: it holds one operator and one value
per column and the criteria model has no `between` operator, so the range goes
through the shared filter instead.

## attr:Slider.range

Boolean. Two thumbs and a range between them. Default `false`. Reactive.

## attr:Slider.value

The value when no model is bound: a number, a numeric string, or `null` for no value
(the thumb sits at the minimum and says "No value"). Default `null`.

## attr:Slider.values

The range when no model is bound, as `[low, high]`. Default: the whole of `min` to
`max`. Throws for anything but a pair of numbers.

## attr:Slider.endField

In range mode with a model, the field that holds the upper value; `field` holds the
lower. Its errors show with the slider's.

## attr:Slider.min

The lowest value. Default: the field's `Validation.Minimum`, else `0`.

## attr:Slider.max

The highest value. Default: the field's `Validation.Maximum`, else `100`.

## attr:Slider.step

The smallest change, and the grid values snap to, counted from `min`. A positive
number. Default: `10` to the power of minus the field's scale, else `1`.

## attr:Slider.largeStep

The change for Page Up and Page Down. A positive number. Default: a tenth of the
range, at least one step.

## attr:Slider.minGap

The least distance between the thumbs of a range. Default `0`: they may meet.

## attr:Slider.ticks

`true` for a tick at every step (thinned to at most 50), a number for a tick every so
many units, a list of values for exact ticks, or `false`. Default `false`. Ticks are
decoration for sighted people; the thumb's value text is what is announced.

## attr:Slider.format

How values read in the value text, tick labels, the paired boxes and `aria-valuetext`:
a [[object:ValueFormat]], or a function from the value and range to text
(JavaScript only). Default: a number with up to two decimals.

## attr:Slider.readOnly

Boolean. Keeps the thumbs focusable and announced but stops changes. Default `false`.

## attr:Slider.disabled

Boolean. Takes the thumbs out of the tab order and stops changes. Default `false`.

## attr:Slider.chrome

What shows, as a [[object:SliderChrome]]. Default `{}`. Reactive; unknown keys throw.

## attr:Slider.filter

A [[object:SliderFilter]] that makes a range slider contribute to a shared filter.
Default none. Needs `range`.

## event:Slider.value-input

Fires on every movement while a thumb is dragged or a box is typed in. `detail` is
`{ value }`, or `{ values }` in range mode. Not cancelable; it bubbles. The model
and the shared filter are not touched yet.

## event:Slider.value-change

Fires when a change is committed: a thumb is released, a key is pressed, or a typed
value is accepted with Enter or by leaving the box. `detail` is `{ value }` or
`{ values }`. The model has already been written. Not cancelable; it bubbles.

## object:SliderChrome

What shows around the track.

## attr:SliderChrome.input

Boolean. A number box beside the track (one for each thumb in a range) to type a
value, with the same bounds and step; an invalid entry shows the number field's
message and the thumb keeps its value. Default `false`. On a narrow container the
boxes move under the track.

## attr:SliderChrome.value

Boolean. The formatted value after the track. Default `true`; not drawn when `input`
is.

## attr:SliderChrome.tickLabels

Boolean. Numbers under the ticks. Default `false`.

## object:SliderFilter

What [[attr:Slider.filter]] takes.

## attr:SliderFilter.filters

The page's [[class:SharedFilters]].

## attr:SliderFilter.by

The contributor's name. One slider per name.

## attr:SliderFilter.field

The field the range narrows.

## attr:SliderFilter.set

The entity set the criteria are written against. Needed for a decimal or 64-bit
integer field, whose bounds are then sent as text. Without it the criteria apply by
field name wherever a collection has the field.

## attr:SliderFilter.label

The chip's text before the range. Default: the slider's label.

## type:SliderTicks

`boolean`, a positive spacing, or a list of numbers. See [[attr:Slider.ticks]].

## class:Meter

Tag: `aster-meter`. A value against a limit: spent against a budget, storage used,
a score. It renders a native `<meter>`, so assistive technology reads the browser's
own role, range and value, and draws the same state from theme tokens (the
positive, caution and negative colours).

The state follows the HTML meter algorithm. [[attr:Meter.optimum]] says which region
is best, and the value's region against [[attr:Meter.low]] and [[attr:Meter.high]]
makes the state `optimum`, `suboptimum` or `poor`. For spent against a budget, set
`optimum` to `0`: below `low` is good, between is a caution, above `high` is poor.
Thresholds can be shares of the range (`"60%"`), so they follow a limit that moves.
The state is never colour alone: each has a mark shape, and the accessible value
text ends in its word.

```ts
const meter = document.createElement("aster-meter") as Meter;
Object.assign(meter, {
  model, field: "spent", maxField: "budget",
  optimum: 0, low: "60%", high: "90%",
  format: { style: "currency" }, chrome: { value: "ratio" },
});
```

Bound to a model it reads the live value, so the bar and state follow edits, and
`maxField` takes the limit from another field. A value past the maximum fills the
bar and keeps its true number in the label. There is no policy or feature layer
(it only displays); [[attr:Meter.chrome]] says what shows.

```yaml
children:
  spend:
    type: Meter
    props:
      field: spent
      maxField: budget
      optimum: 0
      low: 60%
      high: 90%
      format: { style: currency }
      chrome: { value: ratio }
```

## attr:Meter.model

The [[class:EditModel]] the value comes from. A field the model hides stays hidden.

## attr:Meter.field

The field whose value is shown. Its title is the default label.

## attr:Meter.maxField

Another field that supplies the maximum, such as a budget. Needs `model`.

## attr:Meter.value

The value when no model is bound: a number, a numeric string or `null` ("No value").

## attr:Meter.min

The lowest value. Default: the field's `Validation.Minimum`, else `0`.

## attr:Meter.max

The highest value. Default: `maxField`, else the field's `Validation.Maximum`, else
`1` (the native default).

## attr:Meter.low

The top of the low region: a number, or a share of the range such as `"60%"`.
Default `min`. Clamped into the range as the browser does.

## attr:Meter.high

The bottom of the high region, as for `low`. Default `max`.

## attr:Meter.optimum

The best value, as for `low`. Default: the middle of the range.

## attr:Meter.label

The label and accessible name. Default: the field's title.

## attr:Meter.format

How figures read: an [[object:ValueFormat]] or a function (JavaScript only).
Default: a number with up to two decimals.

## attr:Meter.labels

A [[object:MeterLabels]]: the words that end the accessible value text.

## attr:Meter.chrome

What shows, as a [[object:MeterChrome]]. Default `{}`. Reactive; unknown keys throw.

## object:MeterChrome

What shows around the bar.

## attr:MeterChrome.label

Boolean. The label above the bar. Default `true`; the meter keeps its accessible name
either way.

## attr:MeterChrome.value

`"value"` (default), `"ratio"` ("6,200 of 10,000"), `"percent"` (the share of the
range) or `false`. The accessible text is always the full "value of max, state".

## attr:MeterChrome.state

Boolean. A mark whose shape says the state. Default `true`.

## object:MeterLabels

The words for each state.

## attr:MeterLabels.optimum

Default "Good".

## attr:MeterLabels.suboptimum

Default "Caution".

## attr:MeterLabels.poor

Default "Poor".

## type:MeterThreshold

A number, or text such as `"80%"`, a share of `max - min`.

## type:MeterState

`"optimum"`, `"suboptimum"` or `"poor"`.
## class:StatusIcon

Tag: `aster-status-icon`. A status flag: one of six glyphs whose outline and mark
say the status, so it is never colour alone. Its accessible name is the status word
and its tone comes from the positive, caution and negative colours; in forced
colours the shape carries the meaning alone. A [[attr:StatusIcon.reason]] says why
the status applies: it becomes the accessible description and the icon takes focus.

```ts
const flag = document.createElement("aster-status-icon") as StatusIcon;
Object.assign(flag, { status: "warning", reason: "Payment is 12 days past due" });
```

Beside text that already says the status, set `labelled` to `false` so the glyph
is not read twice. In a grid, a value-map entry's `status` draws the icon in the
cell ([[type:ValueMapValue]]). There is no policy or feature layer (it only
displays).

```yaml
children:
  overdue:
    type: StatusIcon
    props:
      status: warning
      reason: Payment is 12 days past due
```

Use the `.aster-status` class to add a dot beside visible words. Its
`data-tone` accepts `neutral`, `positive`, `caution`, `negative`, and `accent`.
The default is neutral. The theme supplies the dot colour, including
`--aster-accent` for the accent tone. Use the icon where the status needs a shape.

[Show trends and status](../guide/trends-and-status.md) pairs the icon with sparklines
and a line chart, with a [working example](../playground/trends.html).

## attr:StatusIcon.status

`"ok"`, `"warning"`, `"error"`, `"info"`, `"pending"` or `"unknown"`. Default
`"unknown"`. Any other value is refused with a `TypeError`. Tones: OK positive,
warning caution, error negative, the rest neutral.

## attr:StatusIcon.label

The accessible name. Default: the status word from [[attr:StatusIcon.labels]].

## attr:StatusIcon.labels

The status words, for localisation: any of `ok`, `warning`, `error`, `info`,
`pending`, `unknown`. Defaults: OK, Warning, Error, Information, Pending, Unknown.

## attr:StatusIcon.labelled

`false` is for an icon beside text that already says the status, so the status
is announced once. Without a reason the glyph is hidden from assistive
technology. With a reason the glyph stays focusable and the reason becomes its
name rather than its description, so the reason is announced once too.
Default `true`.

```ts
// Reads "Two invoices are overdue", then "Overdue".
Object.assign(flag, { status: "warning", labelled: false, reason: "Two invoices are overdue" });
row.append(flag, " Overdue");
```

## attr:StatusIcon.reason

Why the status applies. It is the icon's accessible description (its name when
[[attr:StatusIcon.labelled]] is `false`), and the icon takes keyboard focus.
Default `""`: no description, not focusable.

## attr:StatusIcon.size

`"inline"` (default) follows the text at 1em; `"control"` is 16px, for toolbars
and fixed layouts.

## type:StatusKind

`"ok" | "warning" | "error" | "info" | "pending" | "unknown"`: the statuses of
[[class:StatusIcon]] and value-map entries.

## type:StatusIconLabels

The words that name each [[type:StatusKind]]; see [[attr:StatusIcon.labels]].

## type:StatusIconSize

`"inline" | "control"`; see [[attr:StatusIcon.size]].

## class:Sparkline

Tag: `aster-sparkline`. A word-sized trend: a line, or a line over a filled
area, drawn from an array of numbers. It sits in text, a table cell or a grid
cell. CSS sizes it (6em by 1.5em by default; set `inline-size` and
`block-size` on the element). The drawing stretches to the box, and lines and
dots keep their pixel size. It is one image. Its accessible name is the label
followed by the first, last, lowest and highest values, so the trend is never
carried by shape or colour alone. It only displays, so it has no policy layer.

```ts
const trend = document.createElement("aster-sparkline") as Sparkline;
Object.assign(trend, { label: "Revenue", values: [12, 14, 13, 17, 19, 21], tone: "trend" });
```

```yaml
children:
  churn:
    type: Sparkline
    props:
      label: Churn
      values: [4.1, 3.8, 4.4, 3.6, 3.2, 2.9]
      tone: trend
      direction: lowerIsBetter
      marks: { min: true, max: true }
```

For a chart with axes, zoom or several series, use the ECharts adapter (see
[connected charts](../guide/connected-charts.md)). [Show trends and status](../guide/trends-and-status.md)
says when to use a sparkline, a status icon or a line chart, and the
[working example](../playground/trends.html) shows all three.

### In a grid

A [[object:FieldPresentation]] `display` callback can return a sparkline for a
column. The grid doesn't load the series: OData collection-valued properties
aren't modelled, so the page supplies the numbers, for example from a grouped
query it already runs. The callback sees only the loaded, visible fields in
`entity`.

```ts
grid.fieldPresentation = { fields: { balance: { display: ({ entity }) => {
  const line = document.createElement("aster-sparkline") as Sparkline;
  Object.assign(line, { label: "Balance", values: history.get(entity.id) ?? [], tone: "trend" });
  return line;
} } } };
```

The sparkline fits the row height. Its name is read with the cell.

## attr:Sparkline.values

The series, oldest first: finite numbers, decimal text such as `"1234.50"` or
`"1e3"`, or `null` for a gap. Text keeps its exact value: the name uses its
digits, and the lowest, highest and `trend` compare it exactly, even beyond
double precision. Positions are drawn in double precision, so values closer
together than that draw level. A gap breaks the line and the area. A lone value
between gaps is drawn as a dot. A flat series sits on the middle line.
Anything else, including a hole in a sparse array, is refused with a
`TypeError` naming the index.
Default `[]`, which draws nothing and is named "No data".

## attr:Sparkline.kind

`"line"` (default) or `"area"`, which also fills beneath the line down to the
lowest point of the range. Forced colours drop the fill and keep the line.

## attr:Sparkline.tone

`"neutral"` (default), `"positive"`, `"caution"`, `"negative"`, or `"trend"`,
which is positive when the last value improved on the first and negative when
it got worse, as [[attr:Sparkline.direction]] says. An unchanged series, or
one with fewer than two values, stays neutral. Values in between don't count.

## attr:Sparkline.direction

Which way `trend` counts as better: `"higherIsBetter"` (default) or
`"lowerIsBetter"`, such as for churn or open tickets.

## attr:Sparkline.marks

[[object:SparklineMarks]]: dots on the `last` value (default `true`) and on the
`min` and `max` values (default `false`). Where several values tie, the first
one gets the dot. In a flat series the lowest and highest are the same point,
which gets one dot when either is asked for. In forced colours the last dot is `Highlight`.

## attr:Sparkline.reference

A level drawn as a dashed line, such as a target or zero. The vertical range
stretches to include it, and the name ends with it ("reference 99.9"). Default
`undefined`: no line.

## attr:Sparkline.label

What the series is, such as "Revenue". It starts the accessible name. Default
`""`: the name is the summary alone.

## attr:Sparkline.format

How figures in the name read: an [[object:ValueFormat]], or a [[type:ValueFormatter]]
function (JavaScript only). A percent format reads against the series' own range.
Default: a number with up to two decimals.

## attr:Sparkline.labels

[[object:SparklineLabels]]: the words of the name, for localisation.

## type:SparklineValue

`number | string | null`; see [[attr:Sparkline.values]].

## type:SparklineKind

`"line" | "area"`; see [[attr:Sparkline.kind]].

## type:SparklineTone

A [[type:PresentationTone]] or `"trend"`; see [[attr:Sparkline.tone]].

## type:SparklineDirection

`"higherIsBetter" | "lowerIsBetter"`; see [[attr:Sparkline.direction]].

## object:SparklineMarks

`{ last?, min?, max? }`, each a boolean. Any other key is refused.

## object:SparklineLabels

Templates with placeholders in braces. Any other key is refused.

- `summary`: two or more values. `{first}`, `{last}`, `{min}`, `{max}` and
  `{count}`. Default "from {first} to {last}, low {min}, high {max}".
- `single`: one value. `{last}`. Default "{last}".
- `reference`: appended after a comma when a reference is set. `{reference}`.
  Default "reference {reference}".
- `empty`: no values. Default "No data".

## staticMethod:bindFieldPresentations

`bindFieldPresentations(ctx, model, set, registry, overrides?)` returns
`{ presentation, dispose }`. Assign `presentation` to Grid, Form or ListEditor's
`fieldPresentation`; dispose the binding when its owning view closes.

`model.types` maps entity set names to definitions with optional `inherits`,
`mixins`, `display: { renderer }`, `displayField` and `fields`. Field definitions
can declare `type`, `ref`, `many` and `display`; custom scalar types can declare
`display` in `model.customTypes`. `model.mixins` supplies reusable field definitions.
The registry supplies trusted `fieldPresentation` renderers with declared field
dependencies. No callback code is read from model metadata.

Explicit host overrides take precedence. Direct field renderers receive the
containing record; compact related renderers receive the permitted related record
and its key, with the raw foreign key as `value`. Missing dependencies use the
permitted text label or “Unavailable”; direct scalar displays fall back to their
raw value as text. Null references show empty text. Collection
and composite-key references are unsupported. See the
[formatted values guide](../guide/formatted-values.md#bind-named-displays-from-model-metadata)
for the complete precedence and dependency contract.
