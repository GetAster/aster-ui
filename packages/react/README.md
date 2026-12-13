# Aster UI with React

`@getaster/react/data` connects React 19 to live Aster data. Use it with
ordinary React inputs, tables and buttons, including controls from
shadcn/ui. It imports neither Aster custom elements nor React DOM.

Install the headless integration in a React 19 app:

```sh
npm install @getaster/data @getaster/react
```

Install `@getaster/elements`, `lit-html` and React DOM as well when using
the JSX or workspace APIs. Keep all Aster UI packages at the same version.

Try the [Vite starter](https://github.com/GetAster/aster-ui/tree/main/apps/react-starter)
with its local issue tracker. Edit a title on the Issues route, then open
Workspace to see a React grid and an Aster form share the same records.
For server rendering, start with the
[Next.js starter](https://github.com/GetAster/aster-ui/tree/main/apps/react-next).

## Read and edit shared data

Pass the collection, selection and edit model your app already uses. Calling a
hook subscribes the component to that model. The model's owner still controls
its lifetime, paging and save commands.

```tsx
import { useCollection, useEditModel, useSelection } from "@getaster/react/data";
import type { Collection, EditModel, Selection } from "@getaster/data";

function SelectedIssue({ rows, selection, edit }: {
  rows: Collection;
  selection: Selection;
  edit: EditModel;
}) {
  const { count } = useCollection(rows);
  const { selected } = useSelection(selection);
  const { values, errors, formError, busy, dirty, valid, conflict } = useEditModel(edit);
  return (
    <section>
      <p>{count ?? "Loading"} issues. Selected: {String(selected?.title ?? "None")}</p>
      <label>
        Title
        <input value={String(values.title ?? "")}
          onChange={event => edit.set("title", event.currentTarget.value)} />
      </label>
      {(errors.title ?? []).map(error => <p role="alert" key={error}>{error}</p>)}
      {formError && <p role="alert">{formError}</p>}
      {conflict && <div role="alert">
        Another person changed this issue.
        <button type="button" onClick={() => edit.rebase()}>Keep my draft</button>
        <button type="button" onClick={() => edit.discard()}>Use the saved version</button>
      </div>}
      <button type="button" disabled={busy || !dirty || !valid || !!conflict}
        onClick={() => void edit.save()}>
        Save
      </button>
    </section>
  );
}
```

Keeping the draft rebases your edits on the latest record. Review the result and choose Save to submit it. Discarding the draft accepts the saved record immediately.

Use `useEditField(edit, name)` for the resolved policy of one field and
`useSummary(summary)` to observe a server-backed report. For a single public
signal, use `useAsterSignal(signal)`.

## Own a model for a route

When the route creates the model, put acquisition and disposal together in
`useDataResource`. Give it a stable callback. It returns `undefined` until
mounted and acquires a fresh resource when the callback changes. React
Strict Mode can mount and clean up once before keeping the active instance.

```tsx
const acquire = useCallback(() => {
  const rows = context.collection({ set: "Issues" });
  return { value: rows, dispose: () => context.release(rows) };
}, [context]);
const rows = useDataResource(acquire);
```

Keep saves in explicit event handlers. Mount effects can run more than once
in development. Existing `EditModel` validation and concurrent-save guards
apply when the handler calls `save()`.

Keep the Aster Web Data service URL and authentication boundary in your
application configuration. Any adaptation from REST APIs to OData belongs
in the service.

## Use an Aster control in JSX

The JSX entry needs `@getaster/elements`, `lit-html` and `react-dom` alongside React and the signals runtime. The data-only entry works without those three packages.

Import a binding from `@getaster/react`. Register the browser controls before
mounting it. Pass the documented Aster properties directly, native event
handlers by name in `events`, and a React ref when you need the public element
methods. The optional `host` property sets attributes such as `className` or
`aria-describedby`.

```tsx
import { Grid, registerAsterElements } from "@getaster/react";

await registerAsterElements();
// Render from your React tree:
<Grid ctx={context} set="Issues" label="Issues" selection={selection}
  events={{ "selection-change": event => reportSelection(event.detail.keys) }} />;
```

Property and event names come from the same API extraction as the Custom
Elements Manifest. The generated bindings also type the native events and
payloads declared in the integration's supplement. A documented custom event
whose detail has no declared type is a `CustomEvent<unknown>`.

Load the published Aster theme, base and component styles once in the app
shell. Use the component's host or Aster theme variables to style your own
surrounding interface.

Omit a property or pass `undefined` to release the binding. The element's
initial value is restored if the element still holds what React assigned.
An intervening change made by the element or its user takes precedence.
The bindings use the same signals and template runtimes as Aster. Configure
your package manager to resolve the matching peer versions when using the
JSX and content APIs.

## Render React content in a control

`useAsterContent()` supplies a `view(node)` function for Aster's existing cell,
toolbar and detail slots. Render its `portals` value beside the control in
the React tree. The content can use the surrounding React providers.

```tsx
const content = useAsterContent();
const toolbar = useMemo(() => ({
  extra: content.view(<button onClick={() => selection.clear()}>Clear selection</button>),
}), [content, selection]);
return <>
  <Grid ctx={context} set="Issues" selection={selection} toolbar={toolbar} />
  {content.portals}
</>;
```

Use the same bridge with `FieldPresentation.display` for cells and
`Expansion.content().view` for details. React content unmounts when Aster
removes the slot, including when a virtual row leaves view. Keep editor
drafts in an Aster model or a React owner above the slot if they need to
survive that removal.

## Embed an existing workspace

Pass a stable factory that creates a fresh Aster `Composite` to
`CompositeHost`. React owns the mount node. The host mounts the Composite
and disposes that instance on unmount or factory change. Share existing
collection, selection and edit-model references through the Composite's
usual inputs or model exports. Normal React components can read those
same objects with the headless hooks.

```tsx
import { useCallback } from "react";
import { CompositeHost } from "@getaster/react";
import { Composite } from "@getaster/elements";

// Inside your component, with a validated definition and its registry:
const create = useCallback(() => new Composite(definition, registry), [definition, registry]);
return <CompositeHost create={create} />;
```

See [the workspace source](https://github.com/GetAster/aster-ui/blob/main/apps/react-starter/src/workspace-demo.tsx)
for the registry, shared selection and editor lifetime.
