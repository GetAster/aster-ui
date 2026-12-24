# Edit drafts in an SAP CAP service

Some services keep a working copy of a record while someone edits it, and
publish it in a separate step. SAP CAP calls these drafts. This guide shows how
to edit, publish and discard one, and how to put the service's objections on the
form. It was checked against SAP's `cap-sflight` sample on CAP 10; other
services may name their actions differently.

## Two saves, not one

Saving the form changes only the draft. Other people see nothing until the
draft is activated:

| Step | What to call | Who sees it |
| --- | --- | --- |
| Start editing | the `draftEdit` action on the active record | the person editing |
| Save the form | `edit.save()` on the draft | the person editing |
| Publish | the `draftActivate` action on the draft | everyone |
| Give up | `ctx.remove()` on the draft | nobody: the active record is unchanged |

Label the buttons for what happens. "Save" can do both steps, as below, or you
can offer "Save draft" and "Publish" separately.

## Keep the two records apart

The draft and the active record share an id and differ in `IsActiveEntity`,
which is part of the key. Lists should ask for active records, or each trip
being edited appears twice:

```ts
import { DataContext, EditModel, keyText, type Entity } from "@getaster/data";

const active = (id: string) => keyText([id, true]);
const draft = (id: string) => keyText([id, false]);

const trips = ctx.collection({
  set: "Travel",
  select: ["TravelID", "BeginDate", "EndDate", "HasDraftEntity", "to_Agency/Name"],
  filter: { op: "eq", field: "IsActiveEntity", value: true },
}, { pageSize: 30 });
```

Load the draft before you create its `EditModel`. An edit sends only what
changed, so it needs the values it started from.

```ts
async function edit(trip: Entity): Promise<EditModel> {
  const id = trip.TravelUUID as string;
  if (!trip.HasDraftEntity) {
    await ctx.action("Travel", "TravelService.draftEdit", { PreserveChanges: true }, { key: active(id) });
  }
  await ctx.reload("Travel", draft(id));
  return new EditModel(ctx, "Travel", draft(id));
}
```

A draft belongs to the person who started it. If the reload finds none though
`HasDraftEntity` is true, someone else is editing: say so and leave the record
read-only.

## Save and publish

```ts
async function publish(trip: EditModel, id: string): Promise<boolean> {
  if (trip.dirty.value && !(await trip.save())) return false;
  try {
    await ctx.action("Travel", "TravelService.draftActivate", {}, { key: draft(id) });
  } catch (error) {
    trip.showFailure(error);
    return false;
  }
  trip.dispose();
  await ctx.reload("Travel", active(id));
  return true;
}
```

Many checks run only on activation, so a draft that saved can still be refused.
`showFailure` puts "End Date must be after Begin Date." on the end date, even
though the service aims it at `in/EndDate`, and an `aster-form` over the model
links to it. Keep the form open: the draft holds everything already saved.

Activation can also change the record. The sample recalculates the trip's total,
so read the active record again rather than showing the draft's values.

When the connection drops during activation, the outcome is unknown. Reload the
active record and compare it before trying again.

## Discard

```ts
await ctx.remove("Travel", draft(id));
await ctx.reload("Travel", active(id));
```

Ask first. Discarding removes every edit saved in the draft, including those
from an earlier visit.

## Messages without a field

A refusal that names no field is not shown as the service wrote it. See
[Form.personal](../reference/#attr:Form.personal) for how to approve one. Have
the service give each such refusal a code of its own: the sample answers many of
them with the code `400`, which says nothing about whether its text is safe to
show.
