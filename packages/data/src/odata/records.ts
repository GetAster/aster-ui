import type { Value } from "../schema/model.ts";
import type { StoredRecord } from "../store/store.ts";

/** Instance annotations aster-odata writes (`Aster.Data.V1`, alias `AsterData`). */
export const HIDDEN = ["@AsterData.Hidden", "@Aster.Data.V1.Hidden"];

/**
 * A control annotation of a payload by its short name (`count`, `nextLink`).
 * OData 4.01 JSON drops the `odata.` prefix; a 4.0 service keeps it, and a
 * reader accepts both.
 */
export function control(json: Record<string, unknown>, name: string): unknown {
  return json[`@odata.${name}`] ?? json[`@${name}`];
}

/**
 * Splits control information (`@odata.*`) and operation advertisements
 * (`#Namespace.Operation`) from the entity's properties.
 * `@AsterData.Hidden` lists the fields the caller may not see on this
 * record; they arrive as `null`.
 */
export function toRecord(json: Record<string, unknown>, selected: readonly string[] = []): StoredRecord {
  const entity: Record<string, Value> = {};
  const types: Record<string, string> = {};
  let etag: string | undefined;
  let editLink: string | undefined;
  let hidden: ReadonlySet<string> | undefined;
  for (const [name, v] of Object.entries(json)) {
    if (name.endsWith("@odata.type") && !name.startsWith("@")) types[name.slice(0, -11)] = String(v);
    else if (name.endsWith("@type") && !name.startsWith("@")) types[name.slice(0, -5)] = String(v);
    else if (name === "@odata.etag" || name === "@etag") etag = String(v);
    else if ((name === "@odata.editLink" || name === "@editLink") && typeof v === "string" && v !== "") editLink = v;
    else if (HIDDEN.includes(name) && Array.isArray(v) && v.length > 0) hidden = new Set(v.map(String));
    else if (!name.includes("@") && !name.startsWith("#")) entity[name] = v as Value;
  }
  for (const path of selected.filter(path => path.includes("/"))) {
    let current: unknown = json;
    let masked = false;
    for (const part of path.split("/")) {
      if (current === null) break;
      if (!current || typeof current !== "object" || Array.isArray(current)) { current = undefined; break; }
      const object = current as Record<string, unknown>;
      masked ||= HIDDEN.some(annotation => Array.isArray(object[annotation]) && object[annotation].includes(part));
      current = object[part];
    }
    if (masked) { hidden = new Set([...hidden ?? [], path]); entity[path] = null; }
    else if (current === null || ["string", "number", "boolean"].includes(typeof current)) entity[path] = current as Value;
  }
  for (const name of Object.keys(entity)) if (entity[name] !== null && typeof entity[name] === "object") delete entity[name];
  return { entity, ...(Object.keys(types).length ? { types } : {}), ...(etag === undefined ? {} : { etag }), ...(editLink === undefined ? {} : { editLink }), ...(hidden ? { hidden } : {}) };
}
