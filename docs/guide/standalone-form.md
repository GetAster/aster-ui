# Building a standalone form

A contact, sign-up or feedback form often has no record behind it: it posts to
an endpoint and the browser does the rest. Aster's text field, choice and
button work inside a plain `<form>` with no edit model or data service. The
form keeps native submission, Enter to submit, browser autofill and `reset`,
and the controls show errors, hints and focus the way a bound form does.

Use [`aster-form`](../reference/#class:Form) instead when the form edits a
record from a data service; it adds change tracking, field rules and saving.

## Try the form

Choose **Send enquiry** with the fields empty. The first invalid field takes
focus and each message sits under its field. Fill it in and send it. Open the
example [with `?fail-first`](../playground/standalone-form.html?fail-first) to
see a failed send keep the person's input, and retry it.

```embed
src: ../playground/standalone-form.html?embedded=1
title: A contact form built from standalone Aster controls
```

## Import only what the form uses

Each control has its own entry, so a form loads three small modules and one
stylesheet rather than the whole library:

```ts
import "@getaster/elements/styles/theme-lamplight.css";
import "@getaster/elements/field";
import "@getaster/elements/choice";
import "@getaster/elements/button";
import type { Field } from "@getaster/elements/field";
import type { Choice } from "@getaster/elements/choice";
import type { Button } from "@getaster/elements/button";
```

The bare imports register the controls at runtime. The type imports let TypeScript check the examples below. The theme entry composes the base,
element and identity styles in the required order; see
[installation](library.md#stylesheets) for the layer order if your build
splits them.

## Write the markup

The form is native HTML. Aster elements go where inputs would:

```html
<form method="post" action="/api/enquiry" data-density="consumer">
  <fieldset>
    <aster-field id="sender"></aster-field>
    <aster-field id="email"></aster-field>
    <aster-choice id="topic"></aster-choice>
    <aster-field id="message"></aster-field>
  </fieldset>
  <aster-button id="send"></aster-button>
  <p id="status" role="status" tabindex="-1"></p>
</form>
```

`data-density="consumer"` on the form scopes the larger, touch-friendly
[density](density-and-typography.md) to this form. The `fieldset` groups the
controls so the form can disable them together while it sends. Leave
`novalidate` off: the browser then validates before `submit` fires, and your
handler runs only for a valid form.

## Configure each control

Elements are configured through properties, never attributes. Set them in a
script once the elements exist; the controls render as soon as they connect, so
there is no need to wait a frame or reach into the field's input.

```ts
const field = (id: string, props: Partial<Field>) =>
  Object.assign(document.querySelector<Field>(`#${id}`)!, { labelled: true }, props);

field("sender", { label: "Your name", name: "sender", required: true, maxLength: 100,
  autocomplete: "name", validationMessages: { required: "Enter your name." } });
field("email", { label: "Email address", name: "email", type: "email", required: true,
  maxLength: 254, autocomplete: "email",
  validationMessages: { invalidType: "Enter an address such as name@example.com." } });
field("message", { label: "How can we help?", name: "message", required: true,
  maxLength: 2000, rows: 5, hint: "Leave out passwords and private files." });

Object.assign(document.querySelector<Choice>("#topic")!, {
  label: "What is it about?", labelled: true, name: "topic", required: true,
  options: ["Sales", "Support", "Other"].map(label => ({ label, value: label })),
  defaultValue: "Support", value: "Support",
});
Object.assign(document.querySelector<Button>("#send")!,
  { type: "submit", tone: "primary", label: "Send enquiry", busyLabel: "Sending…" });
```

| Property | On | What it does |
|---|---|---|
| `name` | Field, Choice | The name the value submits under in `FormData`. Without one the control isn't submitted. |
| `required` | Field, Choice | `true` blocks an empty value. `false` adds the "Optional" marker beside a shown label. Unset shows neither. |
| `maxLength` | Field | The input's `maxlength`. |
| `type` | Field | `"text"` (default), `"email"`, `"tel"`, `"url"` or `"search"`: the input's type, keyboard and native validity. |
| `autocomplete` | Field | The browser's autofill token, such as `"name"` or `"email"`. |
| `rows` | Field | Shows a multiline field of that many lines. Enter adds a line. |
| `defaultValue` | Field, Choice | What `form.reset()` restores. |
| `validationMessages` | Field, Choice | Replacement text for `required`, `tooLong` and `invalidType`. |
| `label`, `labelled`, `hint` | Field, Choice | The same label and help text a bound field has. |

The real `<input>` or `<textarea>` carries `name`, `type`, `autocomplete`,
`maxlength` and `required`, so password managers and browser autofill treat
it like any other input. A Choice has no input; it joins `FormData` through the
browser's form association, so `new FormData(form).get("topic")` returns the
chosen value.

## Validation, errors and focus

When the browser validates the form (a click on the submit button, Enter in a
field, `form.requestSubmit()` or `form.reportValidity()`), each invalid control
replaces the browser's bubble with its own message under the control:

- the message is a paragraph with `role="alert"`, so it is announced;
- the input gets `aria-invalid="true"` and `aria-describedby` naming the
  message, then the hint;
- the first invalid control, in document order, takes focus;
- while a message shows, editing the field revalidates it, so it clears as soon
  as the value is fine.

Set `validateOn` to `"change"` to validate after every edit or `"exit"` to
validate when focus leaves a field. Without messages of your own the text comes
from the page's [message catalog](../reference/#group:messages) under
`aster.field.required`, `aster.field.tooLong` and `aster.field.invalidType`,
so it follows the page language.

For a rule the browser can't know, such as an address the server already has,
set a custom message and report it:

```ts
email.setCustomValidity("That address is already registered.");
email.reportValidity();
```

The message stays until the person edits the field or the form resets. The
`checkValidity()` and `reportValidity()` methods on Field and Choice follow the
platform: the first returns the answer silently, the second also shows the
message and focuses the control.

## Send it, and retry

Read the values, disable the form while the request runs, and put it back if
the request fails. The person's input is never cleared by a failure.

```ts
const form = document.querySelector<HTMLFormElement>("form")!;
const fieldset = form.querySelector("fieldset")!;
const send = form.querySelector<Button>("#send")!;
const status = form.querySelector<HTMLElement>("#status")!;

form.addEventListener("submit", async event => {
  event.preventDefault();
  const body = new FormData(form);          // read before the fieldset disables
  fieldset.disabled = true;
  send.busy = true;                         // shows "Sending…" and ignores clicks
  status.textContent = "";
  try {
    const response = await fetch(form.action, { method: "POST", body });
    if (!response.ok) throw new Error(String(response.status));
    form.reset();                           // fields and choice return to their defaults
    status.textContent = "Thanks. We will reply by email.";
  } catch {
    status.textContent = "We couldn't send that. Your details are still here; try again.";
  } finally {
    fieldset.disabled = false;
    send.busy = false;
    status.focus();
  }
});
```

A disabled `fieldset` disables the Aster controls too,
and a disabled control is left out of `FormData`, which is why the values are
read first. The status element is `role="status"` with `tabindex="-1"`, so the
result is announced and focus lands on it when the controls it left are
disabled.

To post JSON instead, use `Object.fromEntries(new FormData(form))`.

## Right to left and themes

The controls follow the page direction: set `dir="rtl"` on the form or an
ancestor and the labels, errors and caret mirror. An email or other
left-to-right value keeps its own direction through `inputDirection="ltr"` on
that field. The colour scheme and identity come from the page, as for every
Aster element.

## Check the code

`aster-lint` treats a `<form>` that wraps standalone Aster controls as the
native wrapper they are made for, so no `aster-allow native-form` comment is
needed. A form that wraps an `aster-form`, a bound control or a native input
is still reported. See [Check an application](aster-lint.md).

## What this does not cover

- Only Field and Choice take part in a form. Check, Switch, NumberField,
  DateField, Select and Picker don't submit natively; read them from your own
  state.
- Choice isn't restored by the browser's back and forward history.
- A form over a record uses [`aster-form`](../reference/#class:Form) and an
  edit model, which already shows the same errors, hints and focus.
