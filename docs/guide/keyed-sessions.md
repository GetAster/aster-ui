# Keep work open across views

An application can have several editors, messages or dashboards open at once.
Each needs a stable identity and its own resources. Switching views should retain
unfinished work; closing a view should release its subscriptions and pending work.

`CompositeSessions` manages registered components by key. It uses the same registry
and contracts as JS and compiled YAML compositions. The mail workspace uses it for
message panels and drafts; its YAML still binds ordinary Tabs items and selection.

## Register the panel

A factory receives validated inputs, an owned lifetime, a local scope and activity.
With a DataContext on the parent PageScope, use `data.collection()` or
`data.groups()` to acquire resources the panel owns. Acquire them during
mount, so the attempt can release them if setup fails. Shared inputs are
borrowed. Use the mount's `effect()` for reactive work that ends with the
panel and `lifetime.defer()` for other resources that need cleanup.

```ts
const registry = new CompositeRegistry();
registry.component("Editor", {
  props: { recordId: compositeTypes.string },
  create: ({ props, data, lifetime }) => {
    const history = data?.collection({ set: "CustomerHistory" });
    const editor = createEditor(props.recordId, history);
    lifetime.defer(() => editor.releaseSubscriptions());
    return {
      element: editor.element,
      canClose: async signal => !editor.dirty || await confirmDiscard(signal),
      canEvict: () => !editor.dirty,
      dispose: () => editor.dispose(),
    };
  },
});
const catalog = registry.seal();
```

`createEditor` and `confirmDiscard` are application functions. For a nested compiled
composition, register `compositeComponent(definition, catalog)` instead. Its model
receives the inherited activity as the optional third factory argument.

## Open, select and close

```diagram
{
  "source": "docs/diagrams/retained-view-lifecycle.svg",
  "narrow": "docs/diagrams/retained-view-lifecycle-narrow.svg",
  "description": "Switching views retains the component while its work pauses by default; an accepted user close disposes its owned resources."
}
```

These are view and resource states, not the handle’s `status` values. Returning
to a retained view reuses its component. The diagram assumes an active ancestor;
activity policy determines whether registered work may run. User close asks the
guard, while removal and owner disposal release resources unconditionally.



```ts
const sessions = lifetime.own(new CompositeSessions(catalog, {
  parentScope: new PageScope(undefined, { ctx }),
  retention: { maxInactive: 3 },
  onError: (error, key) => reportPageError(error, key),
}));
sessions.reconcile([
  { key: "customer-42", type: "Editor", inputs: { recordId: "42" } },
  { key: "customer-19", type: "Editor", inputs: { recordId: "19" } },
]);
sessions.activate("customer-42");
const panel = await sessions.ensure("customer-42");
container.append(panel.element);

// Asks the component's close guard, then removes an accepted session.
await sessions.requestClose("customer-42");
```

Creation is lazy by default. `ensure` and activation share one in-flight creation.
Reconcile the complete desired descriptor list to add, remove or reorder sessions;
existing keys retain their component and host. Duplicate keys and changes to a
key's component type or immutable inputs are rejected. A component may declare
`mutableInputs` when its registered `apply` hook supports updates.

`get(key)` exposes the handle's `status`, `value`, `error`, `activity` and lifetime.
Use these signals in a renderer to show loading or an error and to place the ready
host. `sessions` is the ordered readonly signal of handles. The stable host is
hidden and inert when inactive; retention does not grant permission to run data work.

`remove`, reconciliation removal and owner disposal release resources unconditionally.
They do not ask a user close guard. Pending factories receive an aborted lifetime;
a factory that finishes late still has its returned resource disposed. Use
`requestClose` for a user action that must protect unsaved work.

For page navigation, register the known routes once and call
`activate(key)` as the route changes. A page you return to is shown again,
not reloaded. Retention caps how many inactive pages stay mounted, without
forgetting their routes: above the cap, the pages used longest ago are
unmounted and load again on their next visit. Mark a descriptor
`pinned: true` to keep its page mounted. Use `canEvict` to say whether a
page is clean without prompting. Protected pages can take the count above
the cap.

## Choose background activity

Logical activity is separate from DOM retention. A session's `inactive` policy is
`"pause"` by default; `"continue"` permits work while another session is selected.
A paused ancestor still pauses descendants. This is useful for a retained chart
that should stop polling, or unread counts that should continue within an active
workspace.

```ts
const activity = lifetime.own(new SessionActivity());
const refresh = activity.run(async ({ signal, refresh, markFresh }) => {
  if (refresh) {
    await loadLatest({ signal });
    markFresh();
  }
  return subscribeToChanges({ signal }); // returns an unsubscribe function
});

activity.setActive(false); // aborts this run and releases its subscription
refresh.invalidate();      // records staleness while paused
activity.setActive(true);  // starts a fresh run, with refresh: true
```

Each run gets its own AbortSignal and guarded `markFresh`. A late completion from
an aborted run cannot clear a newer run's staleness. Check the signal before
publishing results when an underlying library cannot cancel its operation. Errors
are exposed through `task.error`; the application chooses its recovery UI.

Owned collections and groups follow the session's activity automatically.
When a hidden page becomes active, its valid data is reused and deferred
refreshes run. Use `run` for custom polling and subscriptions. Shared
collections and the borrowed context remain usable throughout.
The mail sample owns a polling timer through this hook and pauses its workspace
activity when the document becomes hidden. Document visibility is an application
choice, rather than an implicit rule for every component.

Sessions and draft values live for the current application visit. Reload restoration
and credential storage require separate application policies.

[Open the mail workspace](../playground/mail.html) ·
[CompositeSessions API](../reference/#class:CompositeSessions)
