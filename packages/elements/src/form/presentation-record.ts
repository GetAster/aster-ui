import type { EditModel, Entity, StoredRecord, Value } from "@getaster/data";

/** Stored projections supply current data; local edits override only their own fields. */
export function formPresentationRecord(model: EditModel): StoredRecord {
  const values = model.values.value;
  const key = model.key.value;
  const stored = key ? model.ctx.store.record(model.entitySet, key).value : undefined;
  const change = model.changes();
  const edited = change?.kind === "update" ? Object.keys(change.changes) : !key ? Object.keys(values) : [];
  const local = Object.fromEntries(edited.map(name => [name, values[name]!])) as Entity;
  const entity: Record<string, Value> = stored ? { ...stored.entity, ...local } : { ...values };
  const hidden = new Set([...stored?.hidden ?? [], ...model.hidden.value]);
  for (const name of hidden) if (Object.hasOwn(entity, name)) entity[name] = null;
  const known = stored?.known || hidden.size ? new Set([...stored?.known ?? Object.keys(entity), ...edited].filter(name => !hidden.has(name))) : undefined;
  return {
    entity,
    ...(known ? { known } : {}),
    hidden,
  };
}
