import { resolvePath, type EntityType, type Field, type Schema } from "@getaster/data";
import type { GridView } from "./view.ts";

export function columnField(path: string, type: EntityType, schema: Schema): Field | undefined {
  if (!path.includes("/")) return type.field(path);
  try { return resolvePath(path, type, schema); } catch { return undefined; }
}

/** Only to-one navigation leaves describe one scalar cell per row. */
export function columnPath(path: string, type: EntityType, schema: Schema): boolean {
  const parts = path.split("/");
  for (const name of parts.slice(0, -1)) {
    const navigation = type.navigation(name);
    if (!navigation || navigation.collection) return false;
    type = schema.set(navigation.target).type;
  }
  const field = type.field(parts.at(-1)!);
  return !!field && readableColumn(field);
}

export function columnPathTitle(path: string, type: EntityType, schema: Schema): string {
  const labels: string[] = [];
  for (const name of path.split("/").slice(0, -1)) {
    const navigation = type.navigation(name);
    if (!navigation) return path;
    const key = navigation.keys.length === 1 ? type.field(navigation.keys[0]![0]) : undefined;
    labels.push(navigation.title ?? key?.title ?? name);
    type = schema.set(navigation.target).type;
  }
  labels.push(type.field(path.split("/").at(-1)!)?.title ?? path.split("/").at(-1)!);
  return labels.join(" › ");
}

export function offerStoredColumnPaths(stored: GridView, offered: GridView, type: EntityType, schema: Schema): GridView {
  const known = new Set(offered.columns.map(column => column.field));
  const nested = stored.columns.filter(column => column.field.includes("/") && !known.has(column.field) && columnPath(column.field, type, schema));
  return { ...offered, columns: [...offered.columns, ...nested] };
}

export function readableColumn(field: Field): boolean {
  return field.annotations["UI.Hidden"] !== true && !["None", "Write", "Org.OData.Core.V1.Permission/None", "Org.OData.Core.V1.Permission/Write"].includes(String(field.annotations["Core.Permissions"] ?? ""));
}

export function columnFieldSource(schema: Schema): Schema {
  const sets = new Map([...schema.sets].map(([name, set]) => {
    const fields = set.type.fields.filter(readableColumn);
    const navigations = set.type.navigations;
    const type: EntityType = { ...set.type, fields, field: name => fields.find(field => field.name === name), navigations,
      navigation: name => navigations.find(navigation => navigation.name === name) };
    return [name, { ...set, type }] as const;
  }));
  return { ...schema, sets, set: name => { const set = sets.get(name); if (!set) throw new Error(`Unknown entity set '${name}'`); return set; } };
}
