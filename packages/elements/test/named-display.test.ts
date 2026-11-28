import { expect, test } from "bun:test";
import { DataContext, ODataSource, parseCsdl, keyText, type Transport, EditModel } from "@getaster/data";
import { CompositeRegistry } from "../src/composition/registry.ts";
import { defineCompositeRenderer } from "../src/composition/authoring.ts";
import { bindFieldPresentations, type DisplayModel } from "../src/field/named-display.ts";
import { formPresentationRecord } from "../src/form/presentation-record.ts";
import { presentField, type FieldPresentationContext } from "../src/field/presentation.ts";

const schema = parseCsdl({ $Version: "4.01", $EntityContainer: "Test.Container", Test: {
  Ticket: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, requester: { $Type: "Edm.Int32" }, subject: {} },
  Contact: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, name: {}, email: {}, secret: {}, restricted: { "@UI.Hidden": true, "@Core.Permissions": "None" } },
  Container: { $Kind: "EntityContainer", Ticket: { $Collection: true, $Type: "Test.Ticket" }, Contact: { $Collection: true, $Type: "Test.Contact" } },
} });
const model: DisplayModel = { types: { Ticket: { fields: { requester: { ref: "Contact" }, subject: { type: "text" } } }, Contact: { fields: { name: {type:"text"}, email: {type:"text"}, secret: {type:"text"}, restricted: {type:"text"} }, displayField: "name", display: { renderer: "person" } } } };
const tick = () => Bun.sleep(0);
function setup(dependencies: Record<string, readonly string[]> = { Contact: ["name", "email"] }, transport?: Transport) {
  const requests: string[] = [];
  const ctx = new DataContext(new ODataSource(schema, transport ?? (async request => {
    requests.push(request.url);
    return { status: 200, headers: {}, body: JSON.stringify({ value: [{ id: 1, name: "Ada", email: "ada@example.com" }] }) };
  })));
  const seen: FieldPresentationContext[] = [];
  const registry = new CompositeRegistry();
  registry.renderer("person", defineCompositeRenderer(["fieldPresentation"], (context: FieldPresentationContext) => { seen.push(context); return `${context.entity.name} · ${context.entity.email}`; }, { dependencies }));
  return { ctx, registry, seen, requests };
}
const context = (value: number | null = 1): FieldPresentationContext => ({ name: "requester", value, key: keyText([9]), entity: { id: 9, requester: value, subject: "Ticket" }, field: schema.set("Ticket").type.field("requester") });

test("related dependencies fill partial cache with selected fields in one batched request", async () => {
  const { ctx, registry, seen, requests } = setup();
  ctx.store.put("Contact", { entity: { id: 1, name: "Old", email: "stale" }, known: new Set(["id"]) }, { kind: "fetch" }, ["id"]);
  const binding = bindFieldPresentations(ctx, model, "Ticket", registry);
  const display = binding.presentation.fields!.requester!;
  expect(presentField(context(), display)).toBe("Unavailable");
  ctx.lookup("Contact", keyText([2]), ["secret"]);
  await tick();
  expect(requests).toHaveLength(1);
  const query = new URLSearchParams(requests[0]!.split("?")[1]);
  expect(new Set(query.get("$select")!.split(","))).toEqual(new Set(["id", "name", "email", "secret"]));
  expect(presentField(context(), display)).toBe("Ada · ada@example.com");
  expect(seen[0]!.entity).toEqual({ id: 1, name: "Ada", email: "ada@example.com" });
  expect(seen[0]!.key).toBe(keyText([1]));
  expect(seen[0]!.value).toBe(1);
  expect(Object.isFrozen(seen[0]!.entity)).toBe(true);
  binding.dispose();
  expect(presentField(context(3), display)).toBe("Unavailable");
  await tick(); expect(requests).toHaveLength(1);
});

test("hidden, stale and nested values never reach compact callbacks", () => {
  const { ctx, registry, seen } = setup();
  ctx.store.put("Contact", { entity: { id: 1, name: "Ada", email: "private", secret: { email: "nested secret" } as unknown as string }, known: new Set(["id", "name", "secret"]), hidden: new Set(["email"]) }, { kind: "fetch" });
  expect(presentField(context(), bindFieldPresentations(ctx, model, "Ticket", registry).presentation.fields!.requester)).toBe("Ada");
  expect(seen).toHaveLength(0);
  const allowed = setup({ Contact: ["name"] });
  allowed.ctx.store.put("Contact", { entity: { id: 1, name: "Ada", email: "private", secret: { email: "nested" } as unknown as string }, hidden: new Set(["email"]), known: new Set(["id", "name", "secret"]) }, { kind: "fetch" });
  presentField(context(), bindFieldPresentations(allowed.ctx, model, "Ticket", allowed.registry).presentation.fields!.requester);
  expect(allowed.seen[0]!.entity).toEqual({ id: 1, name: "Ada" });
});

test("null and missing related records are readable and never invoke callbacks", async () => {
  const { ctx, registry, seen } = setup({}, async () => ({ status: 200, body: JSON.stringify({ value: [] }), headers: {} }));
  const binding = bindFieldPresentations(ctx, model, "Ticket", registry);
  expect(presentField(context(null), binding.presentation.fields!.requester)).toBe("");
  expect(presentField(context(), binding.presentation.fields!.requester)).toBe("Unavailable");
  await tick();
  expect(presentField(context(), binding.presentation.fields!.requester)).toBe("Unavailable");
  expect(seen).toHaveLength(0);
});

test("unknown renderer, dependency type and field fail before reads", () => {
  const { ctx, registry } = setup();
  expect(() => bindFieldPresentations(ctx, { types: { ...model.types, Contact: { display: { renderer: "unknown" } } } }, "Ticket", registry)).toThrow();
  expect(() => bindFieldPresentations(ctx, model, "Ticket", setup({ Unknown: ["name"] }).registry)).toThrow("Unknown display dependency type");
  expect(() => bindFieldPresentations(ctx, model, "Ticket", setup({ Contact: ["unknown"] }).registry)).toThrow("Unknown display dependency field");
  expect(() => bindFieldPresentations(ctx, { types: { Ticket: { fields: { requester: { ref: "Unknown" } } } } }, "Ticket", registry)).toThrow();
});

test("view override wins and direct field callbacks retain the containing record", () => {
  const { ctx, registry, seen } = setup({ Ticket: ["subject"] });
  const fieldModel = { types: { ...model.types, Ticket: { fields: { subject: {type:"text"}, requester: { ref: "Contact", display: { renderer: "person" } } } } } };
  const binding = bindFieldPresentations(ctx, fieldModel, "Ticket", registry);
  presentField(context(), binding.presentation.fields!.requester);
  expect(seen[0]!.entity).toEqual(context().entity);
  const overridden = bindFieldPresentations(ctx, fieldModel, "Ticket", registry, { fields: { requester: { display: () => "View" } } });
  expect(presentField(context(), overridden.presentation.fields!.requester)).toBe("View");
  const formatted = bindFieldPresentations(ctx, fieldModel, "Ticket", registry, { fields: { requester: { formatter: () => "View text" } } });
  expect(presentField(context(), formatted.presentation.fields!.requester)).toBe("View text");
});

test("lookup without selection retains full-read behavior and batches with selected callers", async () => {
  const { ctx, requests } = setup();
  ctx.lookup("Contact", keyText([1]), ["name"]);
  const full = ctx.lookup("Contact", keyText([2]));
  await tick();
  expect(requests).toHaveLength(1);
  expect(requests[0]).not.toContain("$select");
  expect(full.value).toBeUndefined();
  expect(ctx.lookup("Contact", keyText([1])).value?.name).toBe("Ada");
  expect(() => ctx.lookup("Contact", keyText([3]), ["unknown"])).toThrow("Unknown lookup field");
});

test("server-denied dependencies preserve labels without callbacks or repeated reads", async () => {
  const requests: string[] = [];
  const { ctx, registry, seen } = setup(undefined, async request => {
    requests.push(request.url);
    return { status: 200, headers: {}, body: JSON.stringify({ value: [{ id: 1, name: "Ada", email: null, "@AsterData.Hidden": ["email"] }] }) };
  });
  const binding = bindFieldPresentations(ctx, model, "Ticket", registry);
  presentField(context(), binding.presentation.fields!.requester);
  await tick();
  expect(presentField(context(), binding.presentation.fields!.requester)).toBe("Ada");
  await tick();
  expect(requests).toHaveLength(1);
  expect(seen).toHaveLength(0);
  expect(ctx.store.get("Contact", keyText([1]))!.hidden?.has("email")).toBe(true);
});

test("field metadata overrides custom-type display and null dependencies stay loaded values", () => {
  const { ctx, registry } = setup();
  registry.renderer("scalar", defineCompositeRenderer(["fieldPresentation"], ({ value }: FieldPresentationContext) => `Scalar: ${value}`, { dependencies: {} }));
  registry.renderer("field", defineCompositeRenderer(["fieldPresentation"], ({ value }: FieldPresentationContext) => `Field: ${value}`, { dependencies: {} }));
  const metadata = { types: { Ticket: { fields: { requester: { type: "ReferenceText" } } } }, customTypes: { ReferenceText: { display: { renderer: "scalar" } } } };
  expect(presentField(context(), bindFieldPresentations(ctx, metadata, "Ticket", registry).presentation.fields!.requester)).toBe("Scalar: 1");
  metadata.types.Ticket.fields.requester = { ...metadata.types.Ticket.fields.requester, ...{ display: { renderer: "field" } } };
  expect(presentField(context(), bindFieldPresentations(ctx, metadata, "Ticket", registry).presentation.fields!.requester)).toBe("Field: 1");
  const related = setup();
  related.ctx.store.put("Contact", { entity: { id: 1, name: "Ada", email: null } }, { kind: "fetch" });
  expect(presentField(context(), bindFieldPresentations(related.ctx, model, "Ticket", related.registry).presentation.fields!.requester)).toBe("Ada · null");
});

test("direct displays consume fetched dependencies while preserving edits and host masking", async () => {
  const { ctx, registry, seen, requests } = setup({ Ticket: ["subject"] }, async request => {
    requests.push(request.url);
    return { status: 200, headers: {}, body: JSON.stringify({ value: [{ id: 9, subject: "Server subject" }] }) };
  });
  const metadata = { types: { Ticket: { fields: { requester: { display: { renderer: "person" } }, subject: { type: "text" } } } } };
  const binding = bindFieldPresentations(ctx, metadata, "Ticket", registry);
  const display = binding.presentation.fields!.requester!;
  const narrow = { ...context(), entity: { id: 9, requester: 1 } };
  ctx.store.put("Ticket", { entity: narrow.entity }, { kind: "fetch" }, ["id", "requester"]);
  expect(presentField(narrow, display)).toBe("1");
  await tick();
  presentField(narrow, display);
  expect(seen.at(-1)?.entity.subject).toBe("Server subject");
  presentField({ ...narrow, entity: { ...narrow.entity, subject: "Unsaved subject" } }, display);
  expect(seen.at(-1)?.entity.subject).toBe("Unsaved subject");
  const calls = seen.length;
  expect(presentField({ ...narrow, hidden: new Set(["subject"]) }, display)).toBe("1");
  expect(seen).toHaveLength(calls);
  ctx.store.put("Ticket", { entity: { id: 9, subject: null }, hidden: new Set(["subject"]) }, { kind: "fetch" }, ["subject"]);
  expect(presentField({ ...narrow, entity: { ...narrow.entity, subject: "Local secret" } }, display)).toBe("1");
  expect(seen).toHaveLength(calls);
  binding.dispose();
});

test("legacy full lookup completes a previously selected cache", async () => {
  const { ctx, requests } = setup(undefined, async request => {
    requests.push(request.url);
    const selected = request.url.includes("$select");
    return { status: 200, headers: {}, body: JSON.stringify({ value: [{ id: 1, name: "Ada", ...(selected ? {} : { email: "ada@example.com", secret: "Complete" }) }] }) };
  });
  ctx.lookup("Contact", keyText([1]), ["name"]);
  await tick();
  expect(ctx.store.get("Contact", keyText([1]))!.known?.has("email")).toBe(false);
  const full = ctx.lookup("Contact", keyText([1]));
  await tick();
  expect(full.value?.email).toBe("ada@example.com");
  expect(requests).toHaveLength(2);
  expect(requests[1]).not.toContain("$select");
  ctx.store.put("Contact", { entity: { id: 1 }, etag: "new-version" }, { kind: "fetch" }, ["id"]);
  ctx.lookup("Contact", keyText([1]));
  await tick();
  expect(requests).toHaveLength(3);
  expect(ctx.store.get("Contact", keyText([1]))!.entity.email).toBe("ada@example.com");
});


test("Form projection uses current selected data and preserves edits without promoting stale or hidden values", () => {
  const { ctx } = setup();
  const key = keyText([9]);
  ctx.store.put("Ticket", { entity: { id: 9, requester: 1, subject: "Stale subject" }, etag: "old" }, { kind: "fetch" });
  ctx.store.put("Ticket", { entity: { id: 9, requester: 1 }, etag: "current" }, { kind: "fetch" }, ["id", "requester"]);
  const edit = new EditModel(ctx, "Ticket", key);
  expect(formPresentationRecord(edit).known?.has("subject")).toBe(false);
  ctx.store.put("Ticket", { entity: { id: 9, subject: "Loaded subject" }, etag: "current" }, { kind: "fetch" }, ["subject"]);
  expect(edit.values.value.subject).toBe("Stale subject");
  expect(formPresentationRecord(edit).entity.subject).toBe("Loaded subject");
  edit.set("subject", "Unsaved subject");
  expect(formPresentationRecord(edit).entity.subject).toBe("Unsaved subject");
  expect(formPresentationRecord(edit).known?.has("subject")).toBe(true);
  ctx.store.put("Ticket", { entity: { id: 9, subject: null }, etag: "current", hidden: new Set(["subject"]) }, { kind: "fetch" }, ["subject"]);
  const projection = formPresentationRecord(edit);
  expect(projection.hidden?.has("subject")).toBe(true);
  expect(projection.entity.subject).toBeNull();
  expect(projection.known?.has("subject")).toBe(false);
  let invoked = false;
  presentField({ ...projection, name: "requester", value: projection.entity.requester, field: undefined, key }, { display: context => { invoked = true; expect(context.entity.subject).toBeUndefined(); return "Safe"; } });
  expect(invoked).toBe(true);
  edit.dispose();
});


test("a selected cache with every readable field needs no full lookup", async () => {
  const { ctx, requests } = setup();
  ctx.store.put("Contact", { entity: { id: 1, name: "Ada", email: "ada@example.com", secret: null } }, { kind: "fetch" }, ["id", "name", "email", "secret"]);
  ctx.lookup("Contact", keyText([1]));
  await tick();
  expect(requests).toHaveLength(0);
});
