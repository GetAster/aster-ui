# Forms

`aster-form` lays out the fields of one [[class:EditModel]] from a description
of the arrangement. The page says which fields go in which section, how many
columns each section has, and which fields are wider than one column. It may
also override a field's label, help text, placeholder and editor. The form
takes everything else from the model and the service's metadata: the control
each field gets, its type, whether it is required, the allowed values, the
error under it, whether it is read-only or disabled and why, and whether it
has changed. A form doesn't save; the model does, with
[[method:EditModel.save]].

The configuration follows the three layers used across Aster UI: **policy
says may** ([[object:FormPolicy]] and each [[object:FormField]]'s host
restrictions), **features say how** ([[type:FormFeature]]), and **chrome says
shown** ([[object:FormChrome]]). Scalars are sugar for those objects. Host
read-only and disabled restrictions narrow this form only. Shared rules,
requiredness and session defaults belong to [[class:EditModel]]. Metadata
computed, immutable and non-nullable rules still apply. See
[Configuring a form](#configuring-a-form).

The pieces are:

- [[class:Form]], the element, with a `model` and `sections`.
- [[object:FormSection]], one group of fields, titled and collapsible unless it
  has no title. A titled section is drawn by an [[class:Section]] (see
  [[group:layout]]).
- [[type:FormItem]], one entry of a section: a field name, a
  [[object:FormField]] to give it a width or a list of options, or a
  [[object:FormValue]] to show a computed figure beside the fields.
- [[staticMethod:controlFor]], the function that picks a control for a field.
  The form uses it for every field, and so do the list editor and the rule
  editor (see [[group:lists]]). Call it yourself to build a layout of your own.

### Which control a field gets

`controlFor` chooses from the field's metadata, in this order:

| The field | Control |
|---|---|
| Has `options` given for it (a foreign key) | `aster-picker`, [[class:Picker]]; `aster-tree-picker`, [[class:TreePicker]], when `options` is a [[class:TreeChoices]] |
| Is a foreign key into a tree (see below), with no `options` | `aster-tree-picker`, [[class:TreePicker]] |
| Is `Edm.Boolean` | `aster-check`, [[class:Check]] |
| Has allowed values (`Validation.AllowedValues`) | `aster-select`, [[class:Select]] |
| Is `Edm.Date` | `aster-date`, [[class:DateField]] |
| A numeric type | `aster-number-field`, [[class:NumberField]] |
| Anything else | `aster-field`, [[class:Field]]: text, and a textarea for long text |

A [[object:FormField]] may replace that choice with [[attr:FormField.control]]:
a named editor (`"text"`, `"number"`, `"date"`, `"check"`, `"select"`,
`"radio"` or `"picker"`) or a JavaScript renderer for a custom control.

A set is a tree when its type has a single-valued navigation to its own set,
constrained by one field (`Account.parent`, key `parentId`): that field is the
parent field. A field that is a foreign key into such a set, with no `options`,
gets a tree picker over it, showing the type's title field with every node
choosable. To restrict the choices (only leaf accounts), name another field
or search more than the name, give the field a [[class:TreeChoices]] as
`options`; explicit `options` always win. `control: "text"` (or any other
named editor) opts a field out. A tree's own parent field never gets the
automatic picker, because its choices must leave out the record and what is
under it; pass a `TreeChoices` whose `choosable` says so.

Every one of them extends [[class:BoundField]], so each draws its own label,
"Optional" marker, hint, error, changed-value marking with Revert, and
"Hidden" box (see [[group:fields]]).

### What the form shows for you

- **Changes.** A collapsed section shows how many of its fields have changed
  since the record was loaded, "1 change" or "3 changes", beside its heading.
  Only fields count, not [[object:FormValue]]s.
- **Errors.** A section holding an invalid field opens itself, and can't be
  held closed while the field is invalid. [[method:Form.focusFirst]] moves focus
  to the first such field, which is the form's part of "show me what's
  wrong" after a failed save.
- **One reason, once.** When several visible read-only fields have the same
  reason (an archived project, say), the reason shows once above the sections as
  a hint, and each of those fields points to it with `aria-describedby`, instead
  of repeating it under every field. A reason that applies to one field stays
  with that field.
- **Hidden fields.** A field whose state is not visible (see
  [[method:EditModel.state]]) draws nothing.
- **Narrow containers.** The columns come from CSS: `--columns` on each section
  and `--span` on each field. When the form itself is 520 px wide or less, by a
  container query and not the viewport's width, every section is one column and
  every span is 1.

### Configuring a form

Three layers, one owner per value:

| Layer | Owns | Where |
|---|---|---|
| **Policy says may** | Read-only and disabled restrictions for this form and its fields | [[attr:Form.policy]], [[object:FormField]] |
| **Features say how** | When fields revalidate, and whether Enter saves | [[attr:Form.features]] |
| **Chrome says shown** | Default columns, title orientation, inline errors, the error summary and focus on the first invalid field | [[attr:Form.chrome]] |

Scalars are sugar for those structured objects:

| Sugar | Sets | Default |
|---|---|---|
| `form.readOnly` | `policy.readOnly` | `false` |
| `form.disabled` | `policy.disabled` | `false` |
| `form.columns` | `chrome.columns` | `2` |
| `form.titleOrientation` | `chrome.titleOrientation` | `"top"` |
| `form.showInlineErrors` | `chrome.showInlineErrors` | `true` |
| `form.errorSummary` | `chrome.errorSummary` | `false` |
| `form.autoFocus` | `chrome.autoFocus` | `false` |
| `form.validateOn` | a `validation` feature's `on` | `"submit"` |
| `form.saveOnEnter` | a `save` feature | `false` |

The structured form is the contract; JS and YAML spell it the same way when
the values are plain data. Renderers and callbacks — a field's `control`
renderer specifically — stay in JavaScript.

```ts
form.policy = { readOnly: true };
form.chrome = { columns: 3, errorSummary: true, autoFocus: true };
form.features = [{ kind: "validation", on: "exit" }, { kind: "save" }];
form.sections = [
  { title: "Basics", items: ["name", "state", { field: "behindDays", hint: "Only when status is behind" }] },
];
```

```yaml
details:
  type: Form
  props:
    policy:
      readOnly: true
    chrome:
      columns: 3
      errorSummary: true
      autoFocus: true
    features:
      - kind: validation
        on: exit
      - kind: save
    sections:
      - title: Basics
        items:
          - name
          - state
          - field: behindDays
            hint: Only when status is behind
```

Form restrictions combine with the model's state: read-only is true if either
the model or this host requires it; enabled is true only when both permit it.
A field override of false cannot relax a form-wide restriction or a shared
model rule. Connecting, replacing or removing a Form never changes model
policy. Requiredness remains shared through metadata,
[[method:EditModel.applyPolicy]] or [[method:EditModel.applyRules]].

#### Validation display

- **When.** `validateOn` is `"submit"` by default: errors appear when the host
  calls [[method:EditModel.validate]] or [[method:EditModel.save]]. `"change"`
  revalidates a field after every edit, and `"exit"` when focus leaves it.
  These call [[method:EditModel.validateField]].
- **Inline errors.** `showInlineErrors` is `true` by default; `false` stops
  each field drawing its error, which still sets `aria-invalid` and still
  appears in the summary.
- **Summary.** `errorSummary` lists the model's field errors above the
  sections as a `role="alert"` region. Each entry is a button that focuses its
  field, opening a collapsed section first. It also shows
  [[attr:EditModel.formError]]. Element-level validation (a date outside its
  bounds, for example) stays under its field and is not in the summary.
- **Fields the form doesn't show.** An error on a field that isn't in the
  sections, or that a rule hides, is listed in the summary as plain text even
  when `errorSummary` is `false`, since it has nowhere else to appear. It has
  no button: there is no control to focus.
- **Rules over the record.** A failing rule over the record and its owned rows
  ([[attr:EditModel.recordErrors]]) is listed in the summary even when
  `errorSummary` is `false`: it has no field to sit under. A rule that
  attaches to an owned list is a button that moves focus to that list's first
  editable control, or to its add button when it has no rows. When a save
  fails on a rule alone, focus goes to the summary when `autoFocus` is on,
  as it does for a field, unless it is in a control being edited, so a live
  change never takes focus from a cell. With `autoFocus` off focus stays
  where it is and the summary, a `role="alert"` region, announces the
  failure. The summary shows these failures even when `errorSummary` is
  `false`, because a rule over the whole record has no field to sit under. After the
  first showing a failure follows the edit and disappears when the condition
  holds; it doesn't announce again while it stays.
- **First invalid.** `autoFocus` moves focus to the first invalid field when
  validation first finds errors. It doesn't move focus again until the errors
  clear, so typing doesn't lose its place. [[method:Form.focusFirst]] is the
  manual form of the same move.
- **Enter.** With a `save` feature, Enter in a single-line field emits the
  cancelable [[event:Form.form-submit]]; unless a listener prevents it, the
  model saves. Enter in a textarea, on a button, or on a combobox keeps its
  own meaning.

#### Layout

`chrome.columns` (or `form.columns`) is the column count for sections that
don't set [[attr:FormSection.columns]]. `chrome.titleOrientation` is `"top"`
(labels above their controls) or `"start"` (labels beside them). In `"start"`
mode the label column is the documented `--aster-form-label-width` variable,
default `9rem`; set it on the form or an ancestor to change the width. CSS
owns that geometry, so there is no `titleWidth` property. The existing
one-column fallback below 520 px still applies.

### Example

A project form, as the demo's project page lays it out: a name across two
columns, a lead chosen by name, a client chosen from a large set by server-side
search, and a budget section with a derived figure.

```ts
import { computed } from "@preact/signals-core";
import { html, render } from "lit-html";
import { EditModel, type DataContext, type KeyText } from "@getaster/data";
import { PickerOptions, type FormSection } from "@getaster/elements";
import "@getaster/elements";

declare const ctx: DataContext;
declare const key: KeyText;

const edit = new EditModel(ctx, "Projects", key);
const people = ctx.collection({ set: "People", orderBy: [{ field: "name" }] });
await people.loadAll();
const clients = new PickerOptions(ctx, { set: "Clients", searchFields: ["name", "city"] });

const left = computed(() => {
  const v = edit.values.value;
  return v.budget === null || v.spent === null ? "" : String(Number(v.budget) - Number(v.spent));
});

const sections: FormSection[] = [
  { title: "Basics", columns: 2, items: [{ field: "name", span: 2 }, { field: "leadId", options: people }, "state", { field: "clientId", options: clients }] },
  { title: "Schedule", columns: 2, items: ["health", "behindDays"] },
  { title: "Budget", columns: 3, open: false, items: ["budget", "spent", { title: "Left", value: left }] },
];

render(
  html`<aster-form .model=${edit} .sections=${sections} .headingLevel=${3}></aster-form>
    <button type="button" @click=${() => void edit.save()}>Save</button>`,
  document.body,
);
```

### Limits

- The grid is a CSS grid with equal columns. There is no way to give a column a
  width, to put a field in a specific column, or to nest sections.
- A field's label, hint and placeholder can be overridden per screen, but its
  type, allowed values and rules still come from the metadata and the model.
  Host read-only and disabled flags only narrow this form; requiredness belongs to the model.
- A custom `control` renderer is JavaScript only: the composition validator
  accepts the named editors and rejects a function. A renderer gets the field's
  context and a `write`; it is responsible for its own inner control's
  accessibility.
- A [[object:FormValue]] is text only, and is drawn read-only in a text field. It
  has no state, error or changed marking.
- Fields that need a control the form doesn't pick, such as a switch or a
  tree picker over a tree's own parent field, are placed with their own
  elements outside the form, or in a section built by hand.
- The error summary lists the edit model's field errors. Validation a control
  does itself (a date's bounds, a number's step) stays under that control.

## class:Form

Tag: `aster-form`. Bind it with properties: `model`, `sections`, and optionally
`policy`, `features` and `chrome`. It draws nothing until it has a model. The
controls write to the model as the person types, and everything the page needs
to react to (`dirty`, `valid`, errors) is on the [[class:EditModel]]. The only
event is [[event:Form.form-submit]], from the `saveOnEnter` sugar.

The form re-renders as the model's state, pending flags, errors and each
[[object:FormValue]]'s signal change. Its [[attr:Form.policy]] only restricts its own bound controls and guarded
writes. It never assigns or clears the borrowed model's policy.

Each [[object:FormSection]] with a title becomes an `aster-section`: a heading (at
`headingLevel`) with a button that collapses it, whose body is a grid of its
items. A section without a title, or with a blank one, shows the grid directly,
for example inside an expanded row. See [[class:Section]] for the heading, the collapsing and the ARIA.
Every control is drawn with its label above it, or beside it with
[[attr:Form.titleOrientation]] `"start"`. A string item or
[[object:FormField]] gets a bound control; a [[object:FormValue]] gets a
read-only text field.

Keyboard behaviour is that of the controls inside, of each section's heading
button (Enter or Space collapses or opens it), and — with a `save` feature —
Enter in a single-line field (see [[attr:Form.saveOnEnter]]).

```html
<aster-form id="project"></aster-form>
<script type="module">
  const form = document.querySelector("#project");
  form.model = edit; // an EditModel made elsewhere
  form.sections = [{ title: "Basics", items: ["name", "state"] }];
</script>
```

## method:Form.focusFirst

No parameters. Returns nothing.

Focuses the first element inside the form with `aria-invalid="true"`; when none
is invalid, the first editable input, textarea or combobox. Read-only controls
are skipped. Nothing happens if the form hasn't rendered or has nothing to focus.
A control in a section that is still collapsed can't take focus until the section
has opened itself, which it does after the next render.

[[method:EditModel.save]] resolves to `undefined` when it didn't save, including
when validation failed, so this focuses the first problem after a failed save.

```ts
const saved = await edit.save();
if (!saved) form.focusFirst();
```

## attr:Form.model

The [[class:EditModel]] the fields are bound to. Default `undefined`: the form
draws nothing. Reactive. Setting a different model rebinds every control.

## attr:Form.sections

An array of [[object:FormSection]]s, drawn in order. Default `[]`. Reactive, but
the array is compared by identity: to change the layout, set a new array
rather than editing the old one.

## attr:Form.headingLevel

The level of the sections' headings in the page's outline: `2`, `3` or `4`.
Default `2`. Pass it to [[attr:Section.level]]. Reactive.

## attr:Form.policy

Host edit restrictions for the whole form, as [[object:FormPolicy]]. Default
`{}`. Read-only and disabled restrictions combine with model state and each
field's local restrictions. They cannot make a shared read-only field editable
or enable a field disabled by the model. Restricted controls refuse writes;
disabled controls leave the tab order. Another Form over the same EditModel
keeps its own restrictions. Removing either host preserves shared rules and
session policy.

```ts
form.policy = { readOnly: true };
form.policy = { disabled: true };
```

```yaml
details:
  type: Form
  props:
    policy:
      readOnly: true
```

## attr:Form.readOnly

Sugar for `policy.readOnly`. Default `false`. A field whose rule explicitly
sets read-only false, or whose FormField sets `readOnly: false`, is editable.

```ts
form.readOnly = true;
```

## attr:Form.disabled

Sugar for `policy.disabled`. Default `false`. A field whose rule explicitly
sets `enabled` (true or false), or whose FormField sets `disabled`, decides on
its own.

```ts
form.disabled = true;
```

## attr:Form.chrome

Which presentation surfaces the form shows, as [[object:FormChrome]]. Default
`{}`, which means two columns, labels above, inline errors, and no summary or
automatic focus.

```ts
form.chrome = { columns: 3, titleOrientation: "start", showInlineErrors: false, errorSummary: true, autoFocus: true };
```

## attr:Form.density

This container's own density, as `"dense"`, `"standard"`, `"comfortable"` or
`"consumer"` (`"compact"` still means `"dense"`). It reflects to
`data-density` on the host, so everything inside follows it until a nearer
scope sets another. `undefined`, the default, inherits. It never changes the
saved workspace preference. Any other value throws a `RangeError`; YAML
composition rejects it with the same list of choices.

```ts
form.density = "comfortable";
```

## attr:Form.columns

Sugar for `chrome.columns`: the columns for sections that don't set
[[attr:FormSection.columns]]. Default `2`. A positive integer. Under 520 px of
form width every section is one column.

```ts
form.columns = 3;
```

## attr:Form.titleOrientation

Sugar for `chrome.titleOrientation`: `"top"` (the default) draws labels above
their controls; `"start"` draws them beside, in a column whose width is the
`--aster-form-label-width` variable (default `9rem`). The layout is CSS, not a
property that writes geometry.

```ts
form.titleOrientation = "start";
```

## attr:Form.showInlineErrors

Sugar for `chrome.showInlineErrors`. Default `true`. With `false`, a field
doesn't draw its error; it still sets `aria-invalid`, and the error still
appears in [[attr:Form.errorSummary]].

```ts
form.showInlineErrors = false;
```

## attr:Form.errorSummary

Sugar for `chrome.errorSummary`. Default `false`. When on, the model's field
errors are listed above the sections in a `role="alert"` region, each a button
that focuses its field (opening a collapsed section if needed). A control's own
validation, such as a date outside its bounds, stays under the control and
isn't listed.

A failed save is shown whether this is on or off: the form places an
[[class:Problems]] surface above the sections, with a heading worded from the
model's [[attr:EditModel.outcome]], links to the fields to fix and the
recovery the outcome allows. `errorSummary` governs only the list of the
form's own checks before saving.

```ts
form.errorSummary = true;
```

## attr:Form.autoFocus

Sugar for `chrome.autoFocus`. Default `false`. When validation first finds
errors, focus moves to the first invalid field. It doesn't move again until
the errors clear, so typing doesn't lose focus. The same move is available as
[[method:Form.focusFirst]].

```ts
form.autoFocus = true;
```

## attr:Form.personal

Server codes whose messages are written for the person, shown as written when
a save fails and no field takes them. Default `[]`. A message for a field the
person can edit is always shown, on the field.

Any other server text goes to the console, because it can repeat a private
value or the name of a constraint. The person reads the wording for the kind of
failure and, when the service reported a problem, one of these:

- "The service reported a problem with something that isn’t shown here." for a
  field the form doesn't place or the person can't change.
- "The service reported a problem without saying what to change. Ask for help
  if you can’t see why." when the message names no field.

These sentences appear with the default, an explicit `[]` and a list of codes
alike. A message whose code is listed is shown instead of them.

Give a refusal the best place you can, in this order:

1. Have the service name the property in the error's `target`, so the message
   sits on the field.
2. If it names something the person edits under another field, map it with
   [[attr:Problems.aliases]].
3. If it is about the whole record ("This project is closed."), check that the
   text is safe to show and list its code in `personal`.

`"all"` shows every server message as written. Use it only when every message
the service can send is written for the person.

```ts
form.personal = ["NoCustomer", "NotOffered"];
form.personal = "all";   // only when all of the service's text is written for people
```

## attr:Form.features

How the form behaves, as [[type:FormFeature]] descriptors. Default `[]`, which
keeps submit-time validation and no Enter save. Object-only list;
[[attr:Form.validateOn]] and [[attr:Form.saveOnEnter]] are sugar for one
descriptor each.

```ts
form.features = [{ kind: "validation", on: "exit" }, { kind: "save" }];
```

## attr:Form.validateOn

Sugar for a `validation` feature's timing: `"submit"` (the default),
`"change"` or `"exit"`. `"submit"` removes the descriptor. With `"change"` a
field revalidates after every edit; with `"exit"`, when focus leaves it. Both
use [[method:EditModel.validateField]], so a field that becomes valid clears
its error at once.

```ts
form.validateOn = "exit";
```

## attr:Form.saveOnEnter

Sugar for a `save` feature: Enter in a single-line field saves the model.
Default `false`. The form emits the cancelable [[event:Form.form-submit]]
before saving; a listener's `preventDefault()` vetoes the save. Enter in a
textarea, on a button, link or combobox, or with a command modifier keeps its
usual meaning.

```ts
form.saveOnEnter = true;
form.addEventListener("form-submit", (event) => {
  if (!confirm("Save these changes?")) event.preventDefault();
});
```

## event:Form.form-submit

Fired before the `saveOnEnter` default action, bubbling and cancelable.
`detail` is a [[object:FormSubmitDetail]]. `preventDefault()` stops the save.
The model's own validation still decides whether anything is written.

```ts
form.addEventListener("form-submit", (event) => {
  if (!form.model?.dirty.value) event.preventDefault();
});
```

## class:Problems

`aster-problems`: the action surface for a save. Place it once, beside the
action that saves. It shows one heading worded from the outcome, links to the
problems a person can fix where they are, and the recovery the outcome allows:
**Check status**, **Sign in** and **Copy reference**. It stays until the next
outcome, a successful save or [[method:Problems.dismiss]], and it is the one
live region for the outcome. [[class:Form]] places one itself.

A problem is claimed by a rendered, editable field bound to its target (an
element with `data-field`, such as a bound [[class:Field]]), or by a
destination that holds the field. Anything else is not fixable here: its
server text is shown only when its code is in [[attr:Problems.personal]]. The
surface says there is a problem elsewhere, and a development warning names it
in the console.

[Try each kind of failure](../playground/save-outcomes.html) in a wizard, a
grid and a toolbar action.

Sending again is never a second button. The surface's own action is the retry:
enable it with [[attr:Problems.canRetry]], which is `false` while the outcome
is unknown and unchecked.

```ts
problems.model = request;
problems.destinations = () => [
  { id: "problem", label: "Problem", fields: ["summary", "description"] },
  { id: "category", label: "Category", fields: ["request_type_id"] },
];
problems.aliases = { install_type: "dep_architecture" };
problems.reveal = (destination) => wizard.go(destination.id);
problems.actions = { check: () => lookUp(request), signIn: () => auth.start() };
```

Default wording is in the `aster.outcome` message catalog:

Only the service's proof that a write didn't apply (`applied: "no"`) is worded
as not saved. Without it the heading says the result couldn't be confirmed,
whatever the status, so the person checks before trying again.

| Outcome | Heading |
|---|---|
| Fields to fix | Check 1 problem before saving. / Check {count} problems before saving. |
| Proven not applied: a server failure | We couldn’t save your changes. Something went wrong on our side. |
| Proven not applied: busy, unavailable, a limit or a dependency | We couldn’t save your changes. The service is busy or unavailable. Try again shortly. |
| Not proven either way: no answer, a 5xx, or a refusal nobody here can fix | We couldn’t confirm whether your changes were saved. Check before trying again. |
| Signed out | Sign in again to continue. |
| Forbidden | the server's message when its code is personal, else: You don’t have access to do this. |
| Saved, but not reloaded | Saved, but we couldn’t load the updated record. |
| Conflict or gone, in a run of writes | Your {record} was changed by someone else. Reload it to see the changes. / Your {record} no longer exists. |

With [[attr:Problems.wording]] `"action"`, the save sentences become "We
couldn’t complete the action.", "We couldn’t confirm whether the action
finished. Check before trying again." and "Done, but we couldn’t load the
updated record." Steps a run didn't attempt are added after the heading
whatever became of the failed one: "The next step wasn’t attempted."

Override any key through the page's messages, for example
`"aster.outcome.ourSide"`.

### Checks before saving

[[class:Problems]] reports what a write returned. A check that stops the
save before anything is sent stays the application's: the first invalid
step, a missing password, or files that haven't finished uploading. Say it
in the page's own status near the action, and send nothing:

```ts
async function raise() {
  const failed = uploads.filter(u => u.state === "failed").length;
  const pending = uploads.filter(u => u.state === "uploading").length;
  if (failed) return say(failed === 1 ? "1 file hasn’t uploaded. Retry or remove it." : `${failed} files haven’t uploaded. Retry or remove them.`, firstFailedRow());
  if (pending) return say(pending === 1 ? "1 file is still uploading." : `${pending} files are still uploading.`);
  problems.outcome = await runWrites([{ write: () => request.save() }]);
}
```

A file still uploading is a state, not a failure: word and style it as one.
Link the failure to the file's row, where Retry and Remove are.

## staticMethod:showOutcome

`showOutcome(toaster, outcome, { personal?, host?, wording? })` shows a failed write that
has no surface of its own, such as an action run from a toolbar, as an error
toast that stays until dismissed. It says what kind of failure it was, any
message whose code is in `personal`, and the reference with **Copy
reference**. It returns the toast's id, or `undefined` when `outcome` isn't a
failure. `host` supplies the page's messages. `wording` is `"action"` by
default; pass `"save"` when the toast reports saved changes.

```ts
const run = await runWrites([{ write: () => ctx.action("Deployments", "Portal.restart", {}, { key }) }]);
if (!run.ok) problems ? (problems.outcome = run) : showOutcome(toaster, run, { personal: ["NotRunning"] });
```

When the action belongs to a form or wizard, give the run to that surface's
[[class:Problems]] instead, so its problems link to the fields.

## attr:Problems.model

The [[class:EditModel]] being saved. Its [[attr:EditModel.outcome]] and field
errors are shown unless [[attr:Problems.outcome]] is set.

## attr:Problems.outcome

A [[object:WriteOutcome]] or the [[object:WriteRun]] from
[[staticMethod:runWrites]], shown instead of the model's. For a run, the heading
reflects the first failed write, named by its `record`, and says how many
later writes weren't attempted.

```ts
problems.outcome = await runWrites([{ write: () => saveDeployment(), record: "deployment" }, { write: () => request.save() }]);
```

## attr:Problems.destinations

A function returning the [[object:ProblemDestination]] list, re-read whenever
the surface renders, so conditional steps come and go. Default: none.

## attr:Problems.aliases

Server targets mapped to the field a person edits for them, such as a derived
value: `{ install_type: "dep_architecture" }`.

## attr:Problems.personal

Server codes whose messages are written for the person, or `"all"`. Default
`[]`. See [[attr:Form.personal]].

## attr:Problems.actions

A [[object:ProblemActions]]. **Check status** is offered while the outcome is
unknown and a `check` is given; **Sign in** when sign-in has ended and a
`signIn` is given.

## attr:Problems.reveal

Shows a destination, such as going to a step. It may return a promise; the
field is focused once it settles and the field has rendered.

## attr:Problems.wording

`"save"` (default) or `"action"`: whether the outcome is worded as saving
changes or as running an action. Use `"action"` when the surface reports an
action such as Restart.

## attr:Problems.autoFocus

Default `true`. After a failure, focus moves to the heading, or to the only
problem's field when it is the one problem and is on screen. Focus is never
taken from a control being edited.

## attr:Problems.origin

Read-only. The destination and field of the last link followed, or
`undefined`.

## attr:Problems.canRetry

Read-only. Whether the surface's own action may send again: `false` while the
outcome is unknown and unchecked, and when it must not be retried.

## method:Problems.returnTo

Reveals the destination the last followed link came from and clears
[[attr:Problems.origin]]. Call it from your own step navigation, such as
**Next** on the step the person was sent to. Resolves `false` when there is
no origin.

## method:Problems.marks

Returns problems per destination id, as a `Map`, for marking steps or tabs.
[[class:Steps]] reads it when given this element as `problems`; for tabs, put
the count in [[attr:TabItem.problems]].

## method:Problems.dismiss

Hides the current outcome until the next one.

## event:Problems.problems-change

Fired once per new outcome. `detail` is `{ outcome, canRetry }`.

## object:ProblemDestination

A place in the layout that holds fields: `id`, `label` (used in links, such as
"Category · Topic: …") and `fields`, the field names it holds now.

## object:ProblemActions

`check` and `signIn`, each a function.

## object:FormPolicy

Host restrictions for the whole form. Each restriction combines with shared
model state and field restrictions. False never relaxes another restriction.

```ts
const policy: FormPolicy = { readOnly: true, disabled: false };
```

## object:FormChrome

The presentation surfaces the form shows. Every option is optional and keeps
today's rendering when absent.

- `columns?: number`: sections without their own columns use this. Default `2`.
- `titleOrientation?: "top" | "start"`: labels above or beside. Default `"top"`.
- `showInlineErrors?: boolean`: draw errors under their fields. Default `true`.
- `errorSummary?: boolean`: list errors above the sections. Default `false`.
- `autoFocus?: boolean`: focus the first invalid field when validation finds
  errors. Default `false`.

## type:FormFeature

One behaviour descriptor; it says how, never whether a presentation surface is
shown.

- `{ kind: "validation", on?: "change" | "exit" }`: revalidate a field after
  each edit, or when focus leaves it. Absent means validation happens when the
  host validates or saves.
- `{ kind: "save" }`: Enter in a single-line field saves the model, after the
  cancelable [[event:Form.form-submit]].

```ts
const features: FormFeature[] = [{ kind: "validation", on: "change" }, { kind: "save" }];
```

## object:FormSubmitDetail

What [[event:Form.form-submit]] carries.

## attr:FormSubmitDetail.model

The [[class:EditModel]] that would save.

## object:FormField

A field of the model with a width, options, presentation overrides or static
host restrictions. A plain field name in [[attr:FormSection.items]] is the same
as `{ field: name }`.

```ts
const lead: FormField = {
  field: "leadId",
  span: 2,
  options: people,
  title: "Project lead",
  hint: "The person who answers for delivery",
};
```

## attr:FormField.field

The name of a field of the model's entity type, such as `"name"` or `"leadId"`.
It is passed to [[staticMethod:controlFor]] as `name`.

## attr:FormField.span

How many of the section's columns the field takes. Default `1`. A span greater
than the section's `columns` is capped at it. In a form 520 px wide or narrower,
every span is 1.

## attr:FormField.options

Makes a foreign-key field a picker: a [[class:Collection]] for a short list that
loads whole, or a [[class:PickerOptions]] for search, columns and "Create …"
(see [[group:fields]]). A [[class:TreeChoices]] makes it a tree picker instead,
for choosing one node of a hierarchy, with the choices narrowed by its
`choosable`. A field with `options` is always a picker, even if its
type is Boolean or it has allowed values. Without `options`, a foreign key into
a tree set gets a tree picker anyway (see "Which control a field gets"); any
other is drawn as a plain text field of its raw key, so such a foreign key
almost always needs this.

## attr:FormField.title

A label override for this screen. Default: the field's title from metadata,
then the field name. It sets [[attr:BoundField.label]].

```ts
const item: FormField = { field: "name", title: "Project name" };
```

## attr:FormField.hint

Help text under the control. It sets [[attr:BoundField.hint]], is included in
the control's `aria-describedby`, and doesn't replace the error.

```ts
const item: FormField = { field: "budget", hint: "Excluding tax" };
```

## attr:FormField.labelPosition

Places a visible label above the control or at its inline start.
A checkbox also accepts `"end"` to place the label after the box.
The default is `"above"`. An editable two-state Boolean checkbox omits
the Optional marker. A nullable checkbox retains its mixed state.

```ts
const item: FormField = { field: "technical", labelPosition: "end" };
```

## attr:FormField.placeholder

Placeholder text for the controls that have one: text, number, date, select
and picker. Checkboxes ignore it. For an editable nullable select, a
nonblank placeholder replaces "None" in the empty frame. The "None"
option still clears the field. The control supplies its default placeholder.

```ts
const item: FormField = { field: "name", placeholder: "Brand refresh" };
```

## attr:FormField.masked

Use a native password input for a single-line `Edm.String` field. Set
`true` to mask it or `{ reveal: true }` to include the reveal toggle. Use
the metadata-selected text editor or set `control: "text"`. The form uses
safe field errors both inline and in its summary. An empty required field
displays a required-field message. Supply record-level errors that omit
secret values, including in server responses. Read-only forms keep
the fixed-width mask even when a custom presentation is configured.
See [[attr:Field.masked]].

```yaml
sections:
  - items:
      - field: setupSecret
        title: Setup secret
        masked:
          reveal: true
        autocomplete: "off"
```

## attr:FormField.autocomplete

Browser autocomplete tokens for the text or multiline editor. This setting
also works on ordinary text fields. See [[attr:Field.autocomplete]].

## attr:FormField.actions

Inside a text field, textarea or tree picker, show a list of
[[object:FieldAction]] buttons. Use the same objects as
[[attr:Field.actions]]. The form reports a configuration error if the item
selects a different kind of control. A read-only display renderer still
replaces the entire control when configured.

## attr:FormField.readOnly

Restricts this field to read-only in this host. False cannot relax shared
model state or [[attr:Form.policy]]. Default false.

```ts
const item: FormField = { field: "budget", readOnly: true };
```

## attr:FormField.disabled

Disables this field in this host. False cannot enable a field disabled by
the model or [[attr:Form.policy]]. Default false.

```ts
const item: FormField = { field: "budget", disabled: true };
```


## attr:FormField.suggestions

Shows optional completions for a single-line, unmasked string field.
The form still stores the text and applies its usual validation. Give the
field an array of strings or a [[class:PickerOptions]] source. See
[[attr:Field.suggestions]] for matching and selection behaviour.

```yaml
items:
  - field: kasm_version
    suggestions: ["1.17.0", "1.16.1"]
  - field: server_os
    suggestions: { ref: model.operatingSystems }
```

The model exports `operatingSystems` as PickerOptions with a string
display field. Use [[attr:FormField.options]] for fields that store a
record key.

## attr:FormField.control

A typed editor override. A name picks one of the form's controls regardless of
the field's metadata; a function renders a custom editor and is JavaScript
only — the composition validator rejects it.

The names are `"text"`, `"multiline"`, `"number"`, `"slider"`, `"date"`, `"check"`,
`"select"`, `"radio"` and `"picker"`. `"radio"` is [[class:RadioGroup]], set up by
[[attr:FormField.radio]]. `"slider"` is [[class:Slider]], with the range and step
from the field's metadata. `"multiline"` is a text field that edits in a
textarea growing with the text, for unrestricted text whose metadata gives no
length (see [[attr:Field.multiline]]). The control still reads and writes the field's value using the
field's metadata type. A picker without `options` shows an empty list.

A custom renderer receives a [[object:FormControlContext]] and returns a
lit-html view. Use `context.id` for the control's element, `context.describedBy`
and `context.invalid` for its ARIA, and `context.write` to write a value; the
model refuses writes to a read-only or disabled field. The frame, label, hint
and error remain the form's.

```ts
const hue: FormField = {
  field: "hue",
  control: (c) => html`<aster-slider .label=${c.label} .value=${c.value} .min=${0} .max=${359} .step=${1}
    @value-change=${(e: CustomEvent) => c.write(e.detail.value)}
    .ticks=${[0, 90, 180, 270, 359]} .chrome=${{ input: true }}></aster-slider>`,
};
```

```yaml
items:
  - field: state
    control: text
```

## attr:FormField.radio

A [[object:RadioConfig]] for a field drawn with `control: "radio"`: which
options the [[class:RadioGroup]] offers and how it draws them. Given with any
other control, or none, it's refused, so a setting such as a disabled option
never looks as if it applied to a select. Plain data; a composition catalog
checks it.

```ts
const role: FormField = {
  field: "role",
  control: "radio",
  radio: {
    appearance: "cards",
    choiceDetails: {
      viewer: { description: "Reads projects and comments." },
      admin: { description: "Manages members, billing and settings." },
      owner: { description: "Only the current owner can hand over ownership.", disabled: true },
    },
  },
};
```

```yaml
items:
  - field: role
    control: radio
    radio:
      choiceDetails:
        viewer: { description: Reads projects and comments. }
        owner: { description: Only the current owner can hand over ownership., disabled: true }
```

## object:RadioConfig

A form field's radio settings: `choices` ([[attr:RadioGroup.choices]]) or
`choiceDetails` ([[attr:RadioGroup.choiceDetails]]), not both, and
`appearance` ([[attr:RadioGroup.appearance]]). All optional; with none the
group offers the field's allowed values as a list.

## type:FormControl

A typed editor override: a [[type:FormControlName]] or a
[[type:FormControlRender]]. Plain data in a composition catalog means the name
form only.

## attr:FormField.labelled

`false` keeps the field's label as the control's accessible name without
drawing it, for a field whose surroundings already say what it is. Default
`true`.

## attr:FormField.trailing

A [[type:View]] drawn beside a text or multiline field, after its frame: a
button for the field's own action, such as Invite beside a name. JavaScript
only; a composition catalog rejects it. Other controls ignore it. Default
`nothing`.

```ts
{ field: "name", trailing: html`<aster-button .label=${"Invite"} @click=${invite}></aster-button>` }
```

## attr:FormField.describeValue

An optional JavaScript function for custom controls. It turns the saved value
into a short plain-text description used for pending changes and Revert. Set it
when the control stores markup or another value whose raw text is hard to read.
The description changes only what the Form says about the saved value.

## type:FormControlName

One of `"text"`, `"multiline"`, `"number"`, `"slider"`, `"date"`, `"check"`,
`"select"`, `"radio"` or `"picker"`.

## type:FormControlRender

A function from a [[object:FormControlContext]] to a lit-html view. JavaScript
only.

## object:FormControlContext

What a custom editor gets: the bound field's [[object:ControlContext]] plus
the member below.

## attr:FormControlContext.write

Writes a value to the model's field. A read-only or disabled field refuses it
with an error, so a renderer needn't check the state first. Call it from the
control's input handler; the form re-renders from the model.

## type:FormItem

An entry in [[attr:FormSection.items]]: a field name (`string`), a
[[object:FormField]], or a [[object:FormValue]]. The form tells a
`FormValue` from a `FormField` by the presence of a `value` property, so a
`FormField` can't have one.

```ts
const items: FormItem[] = ["name", { field: "leadId", options: people }, { title: "Left", value: left }];
```

## object:FormSection

One group of fields. Its optional title adds a collapsible heading.

```ts
const budget: FormSection = { title: "Budget", columns: 3, open: false, items: ["budget", "spent", { title: "Left", value: left }] };
```

## attr:FormSection.title

The section's heading, shown as the [[attr:Section.heading]]. Optional: a
section without one is drawn as a plain grid of its fields, with no heading and
no collapsing, for a dialog, a short form whose own heading already names it, or
an expanded grid row. Binding, validation and [[attr:Form.saveOnEnter]] work the
same.

```ts
form.sections = [{ columns: 1, items: ["title", "assigneeId", "due"] }];
```

## attr:FormSection.columns

How many equal columns the section's grid has. Default: [[attr:Form.columns]],
which is `2` unless the form sets another count. Under 520 px of form width it
is 1.

## attr:FormSection.open

`false` starts a titled section collapsed. Default `true`. It is applied when the
form first draws the section, and again only if the value given changes; the
person's own opening and closing is otherwise kept. An invalid field opens the
section whatever this says. A collapsed section's heading shows how many of its
fields have changed. Untitled sections are always visible.

## attr:FormSection.items

The section's contents, as [[type:FormItem]]s, in order, filling the grid left
to right and wrapping by `columns`.

## object:FormValue

A figure shown read-only among the fields, such as a total derived from other
fields. It is drawn as a read-only text field with `title` as its label. It isn't
bound to the model: nothing is saved from it, it has no error or changed marking,
and it isn't counted in the section's "n changes".

```ts
const left = computed(() => String(Number(edit.values.value.budget) - Number(edit.values.value.spent)));
const item: FormValue = { title: "Left", value: left, span: 1 };
```

## attr:FormValue.title

The label shown above the value. Required.

## attr:FormValue.value

A signal of the text to show, for example from `computed`. The form reads it
while rendering, so the figure updates as the signal changes. A signal of a
string, not a number: format it yourself, such as with `formatFigure`.

## attr:FormValue.span

How many of the section's columns the value takes. Default `1`.

## staticMethod:controlFor

Returns the lit-html template of the control for one field. Use it to lay out
fields yourself in the way the form does, in a table cell or a card.

- `model`: the [[class:EditModel]] the field belongs to.
- `name`: the field's name. The control is chosen from `model.type`'s metadata for it.
- `opts.options`: a [[class:Collection]] or [[class:PickerOptions]]. When given,
  the control is always a picker.
- `opts.labelled`: required. `true` shows the label above the control; `false`
  keeps it as the accessible name only, as in a table cell where a column header
  already says it.
- `opts.span`: a column span, written as the `--span` custom property on the
  control. It matters only inside the form's grid.
- `opts.sharedReasons`: a map from a read-only or disabled reason to the id of
  an element that shows it once. A control whose reason is in the map points to
  that element instead of repeating the reason. Default: none.
- `opts.title`: a label override, passed to [[attr:BoundField.label]].
- `opts.hint`: help text, passed to [[attr:BoundField.hint]].
- `opts.placeholder`: passed to the controls that have one.
- `opts.control`: a [[type:FormControl]] override; a function renders an
  `aster-custom-field`.
- `opts.validateOn`: `"submit"` (default), `"change"` or `"exit"`, passed to
  [[attr:BoundField.validateOn]].
- `opts.showErrors`: whether to draw the error under the control. Default
  `true`, passed to [[attr:BoundField.showErrors]].

Returns a `TemplateResult` for one of `aster-picker`, `aster-tree-picker`,
`aster-check`, `aster-select`, `aster-date`, `aster-number-field`,
`aster-field`, or — for a renderer override — `aster-custom-field` (see the
order in the topic above). The tree picker comes from a [[class:TreeChoices]]
in `opts.options`, or from the foreign key's target being a tree. Nothing is
rendered until the template is. The
control isn't tracked or cached: call it again on each render, as the form does.
Importing it registers those elements.

```ts
import { html } from "lit-html";
import { controlFor } from "@getaster/elements";

const cell = (edit: EditModel, field: string) =>
  html`<td>${controlFor(edit, field, { labelled: false })}</td>`;
```

## attr:Form.fieldPresentation

Shared field and semantic-type display configuration, as [[object:FieldPresentations]].
Applies to read-only fields inside the existing bound label/error frame.

## attr:FormField.presentation

A local [[object:FieldPresentation]] whose supplied members override the host.

## Shared edit policy migration

Form previously assigned its static defaults to the borrowed EditModel and
cleared them on disconnect. A second host could overwrite those defaults or
remove requiredness. Form now owns only restrictions on its own controls.

Move session-wide defaults and requiredness to the edit session:

```ts
edit.applyPolicy({ fields: { behindDays: { required: true } } });
form.model = edit;
form.policy = { readOnly: true }; // only this host
```

`FormField.required` is rejected with its configuration path and a migration
message. Set requiredness through metadata, model policy or model rules. Page
rules continue to control shared validation and cannot relax a host restriction.
A field's `readOnly: false` or `disabled: false` no longer relaxes a form-wide
restriction. Configure restrictions on individual fields when only some fields
should be locked.

Custom controls receive the narrowed `context.state`; their `write` callback
checks current model state and host restrictions before every write. A custom
control should reflect these flags in its own interaction and accessibility.
The callback has no async lifetime or cleanup contract yet; retain it only for
the current field rendering.
