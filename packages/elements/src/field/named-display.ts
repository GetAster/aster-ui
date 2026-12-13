import { keyText, type DataContext, type Entity, type EntityType, type StoredRecord, type Value } from "@getaster/data";
import type { CompositeResolver } from "../composition/registry.ts";
import { maskPresentationEntity, type FieldPresentation, type FieldPresentationContext, type FieldPresentations } from "./presentation.ts";
import { defineMessages } from "../messages/messages.ts";

const NAMED_TEXT = defineMessages("aster.namedDisplay", { unavailable: "Unavailable" });

export interface DisplayReference { readonly renderer: string }
export interface DisplayFieldDefinition {
  readonly type?: string;
  readonly ref?: string;
  readonly many?: boolean;
  readonly computed?: unknown;
  readonly display?: DisplayReference;
}
export interface DisplayTypeDefinition {
  readonly inherits?: string;
  readonly mixins?: readonly string[];
  readonly display?: DisplayReference;
  readonly displayField?: string;
  readonly fields?: Readonly<Record<string, DisplayFieldDefinition>>;
}
export interface DisplayModel {
  readonly types: Readonly<Record<string, DisplayTypeDefinition>>;
  readonly mixins?: Readonly<Record<string, { readonly fields: Readonly<Record<string, DisplayFieldDefinition>> }>>;
  readonly customTypes?: Readonly<Record<string, { readonly base?: string; readonly display?: DisplayReference }>>;
}

/** Bind trusted registrations to metadata. The caller disposes bindings with its view. */
export function bindFieldPresentations(ctx: DataContext, model: DisplayModel, set: string, registry: Pick<CompositeResolver, "renderer">, overrides: FieldPresentations = {}): { readonly presentation: FieldPresentations; dispose(): void } {
  let disposed = false;
  const type = ctx.schema.set(set).type;
  const ancestry = (name: string): string[] => {
    const result: string[] = [];
    while (name) {
      if (result.includes(name)) throw new TypeError(`Cyclic display type ${name}`);
      const definition = model.types[name];
      if (!definition) throw new TypeError(`Unknown display type ${name}`);
      result.push(name);
      name = definition.inherits ?? "";
    }
    return result;
  };
  const inherited = <K extends "display" | "displayField">(name: string, member: K): DisplayTypeDefinition[K] | undefined => {
    for (const owner of ancestry(name)) if (model.types[owner]![member] !== undefined) return model.types[owner]![member];
    return undefined;
  };
  const definitionsFor = (name: string): Record<string, DisplayFieldDefinition> => Object.assign({}, ...ancestry(name).reverse().flatMap(owner => [
    ...(model.types[owner]!.mixins ?? []).map(mixinName => {
      const mixin = model.mixins?.[mixinName];
      if (!mixin) throw new TypeError(`Unknown display mixin ${mixinName}`);
      return mixin.fields;
    }), model.types[owner]!.fields ?? {},
  ]));
  const permitted = (entityType: EntityType, record: StoredRecord): Entity => Object.freeze(Object.fromEntries(entityType.fields.filter(field =>
    !record.hidden?.has(field.name) && (!record.known || record.known.has(field.name)) && readable(entityType, field.name)
    && scalar(record.entity[field.name])).map(field => [field.name, record.entity[field.name]!])));
  const compile = (reference: DisplayReference, target: string, entityType: EntityType) => {
    if (!reference || typeof reference.renderer !== "string" || !/^[A-Za-z][A-Za-z0-9_.-]{0,127}$/.test(reference.renderer) || Object.keys(reference).some(key => key !== "renderer")) throw new TypeError(`Invalid display renderer for ${target}`);
    const registration = registry.renderer(reference.renderer);
    if (!registration.accepts("fieldPresentation")) throw new TypeError(`Renderer ${reference.renderer} does not accept fieldPresentation`);
    if (!registration.dependencies) throw new TypeError(`Renderer ${reference.renderer} must declare dependencies`);
    const allowed = ancestry(target);
    const fields = new Set<string>();
    for (const [dependencyType, names] of Object.entries(registration.dependencies)) {
      if (!model.types[dependencyType]) throw new TypeError(`Unknown display dependency type ${dependencyType}`);
      if (!allowed.includes(dependencyType)) throw new TypeError(`Renderer ${reference.renderer} cannot read ${dependencyType} from ${target}`);
      if (!Array.isArray(names)) throw new TypeError(`Display dependencies for ${dependencyType} must be fields`);
      for (const name of names) {
        if (!entityType.field(name) || !definitionsFor(dependencyType)[name] && !entityType.key.includes(name)) throw new TypeError(`Unknown display dependency field ${dependencyType}.${name}`);
        fields.add(name);
      }
    }
    return { fields: [...fields], render: registration.render as (context: FieldPresentationContext) => ReturnType<NonNullable<FieldPresentation["display"]>> };
  };
  ancestry(set);
  const definitions = definitionsFor(set);
  const fields: Record<string, FieldPresentation> = {};
  for (const field of type.fields) {
    const definition = definitions[field.name];
    if (!definition) continue;
    const own = definition.display ?? (definition.type ? model.customTypes?.[definition.type]?.display : undefined);
    if (own) {
      const renderer = compile(own, set, type);
      fields[field.name] = { display: context => {
        if (disposed) return String(context.value ?? "");
        if (context.key && renderer.fields.length) ctx.lookup(set, context.key, renderer.fields.filter(name => readable(type, name))).value;
        const record = context.key ? ctx.store.record(set, context.key).value : undefined;
        const loaded = record ? permitted(type, record) : {};
        const dependencies = Object.fromEntries(renderer.fields.filter(name => Object.hasOwn(loaded, name)).map(name => [name, loaded[name]!]));
        const entity = permitted(type, {
          entity: maskPresentationEntity(context, { ...dependencies, ...context.entity }),
          ...(record?.hidden ? { hidden: record.hidden } : {}),
        });
        if (renderer.fields.some(name => !Object.hasOwn(entity, name))) return String(context.value ?? "");
        return renderer.render({ ...context, entity });
      } };
      continue;
    }
    if (!definition.ref || definition.many) continue;
    const target = definition.ref;
    const relatedType = ctx.schema.set(target).type;
    const reference = inherited(target, "display");
    const label = inherited(target, "displayField") ?? relatedType.titleField;
    if (label && !relatedType.field(label)) throw new TypeError(`Unknown display field ${target}.${label}`);
    if (!reference && !label) continue;
    if (relatedType.key.length !== 1) throw new TypeError(`Compact display requires a single key on ${target}`);
    const renderer = reference ? compile(reference, target, relatedType) : undefined;
    const requested = [...new Set([...(renderer?.fields ?? []), ...(label ? [label] : [])])].filter(name => readable(relatedType, name));
    fields[field.name] = { display: context => {
      if (context.value === null) return "";
      if (disposed) return NAMED_TEXT.in(context.messages, "unavailable");
      const key = keyText([context.value as Value]);
      ctx.lookup(target, key, requested).value;
      const record = ctx.store.record(target, key).value;
      if (!record) return NAMED_TEXT.in(context.messages, "unavailable");
      const entity = permitted(relatedType, record);
      const fallback = label && Object.hasOwn(entity, label) ? String(entity[label] ?? "") : NAMED_TEXT.in(context.messages, "unavailable");
      if (!renderer || renderer.fields.some(name => !Object.hasOwn(entity, name))) return fallback;
      return renderer.render({ ...context, key, entity });
    } };
  }
  const names = new Set([...Object.keys(fields), ...Object.keys(overrides.fields ?? {})]);
  const presentation: FieldPresentations = {
    ...(overrides.types ? { types: overrides.types } : {}),
    fields: Object.fromEntries([...names].map(name => [name, overrides.fields?.[name] ?? fields[name]!])),
  };
  return { presentation, dispose() { disposed = true; } };
}

function scalar(value: unknown): value is Value {
  return value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}
function readable(type: EntityType, name: string): boolean {
  const annotations = type.field(name)?.annotations;
  return !!annotations && annotations["UI.Hidden"] !== true && !["None", "Write", "Org.OData.Core.V1.Permission/None", "Org.OData.Core.V1.Permission/Write"].includes(String(annotations["Core.Permissions"] ?? ""));
}
