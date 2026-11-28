import { effect } from "@preact/signals-core";
import { expect, test } from "bun:test";
import { DataContext, ODataSource, exportCsv, toQueryString, type ODataRequest } from "../src/index.ts";
import { navigatorSchema as schema, response } from "./fixtures/navigator-transport.ts";

const query = { set: "Roots", select: ["title", "owner/name", "owner/secret"] };

test("navigation selections compile as one to-one expansion, including identity", () => {
  const params = new URLSearchParams(toQueryString(query, schema));
  expect(params.get("$select")).toBe("title,tenant,id");
  expect(params.get("$expand")).toBe("owner($select=name,secret,id)");
  expect(toQueryString(query, schema)).toContain("%24select%3D");
  for (const path of ["readings/title", "owner/unknown", "owner//name", "unknown/name"]) {
    expect(() => toQueryString({ set: "Roots", select: [path] }, schema)).toThrow();
  }
});

test("paged related projections retain scalar values and masks without separate related requests", async () => {
  const requests: ODataRequest[] = [];
  const ctx = new DataContext(new ODataSource(schema, async request => {
    requests.push(request);
    const skip = new URLSearchParams(request.url.split("?")[1]).get("$skip");
    return response({ value: [{ tenant: "a", id: skip ?? "0", title: "Root", owner: skip ? null : {
      id: "person", name: "Ada", secret: "Do not expose", undeclared: "Do not expose", "@AsterData.Hidden": ["secret"]
    } }], "@odata.count": 2 });
  }));
  const collection = ctx.collection(query, { pageSize: 1 });
  await collection.ensure(0, 1);
  expect(collection.recordAt(0)?.entity).toEqual({ tenant: "a", id: "0", title: "Root", "owner/name": "Ada", "owner/secret": null });
  expect(collection.recordAt(0)?.hidden?.has("owner/secret")).toBe(true);
  expect(collection.recordAt(0)?.known?.has("owner/secret")).toBe(false);
  await collection.ensure(1, 2);
  expect(collection.recordAt(1)?.entity["owner/name"]).toBeNull();
  expect(requests).toHaveLength(2);
  expect(requests.every(request => new URLSearchParams(request.url.split("?")[1]).get("$expand") === "owner($select=name,secret,id)")).toBe(true);
  collection.dispose();
});

test("an absent selected related field clears stale path values and remains unknown", async () => {
  let name: string | undefined = "Ada";
  const ctx = new DataContext(new ODataSource(schema, async () => response({ value: [{ tenant: "a", id: "0", owner: { ...(name ? { name } : {}) } }] })));
  const collection = ctx.collection(query);
  await collection.ensure(0, 1);
  name = undefined;
  await collection.refresh();
  expect(collection.recordAt(0)?.entity["owner/name"]).toBeUndefined();
  expect(collection.recordAt(0)?.known?.has("owner/name")).toBe(false);
  collection.dispose();
});

test("permission rejection never inserts related projection values", async () => {
  const ctx = new DataContext(new ODataSource(schema, async () => response({ error: { code: "Forbidden", message: "Not allowed" } }, 403)));
  const collection = ctx.collection(query);
  await expect(collection.ensure(0, 1)).rejects.toThrow("Not allowed");
  expect(ctx.store.retainedRecords).toBe(0);
  collection.dispose();
});

test("query CSV uses projected related scalars and blanks hidden related fields", async () => {
  const ctx = new DataContext(new ODataSource(schema, async () => response({ value: [{ tenant: "a", id: "0", owner: { name: "Ada", secret: "hidden", "@AsterData.Hidden": ["secret"] } }] })));
  const csv = await exportCsv(ctx, query, [{ field: "owner/name" }, { field: "owner/secret" }]);
  expect(csv).toContain('"Ada",""');
  expect(csv).not.toContain('"hidden"');
});

test("related writes refresh the owning projection rather than keeping an old related label", async () => {
  let name = "Ada";
  let calls = 0;
  let requested!: () => void;
  const refreshed = new Promise<void>(resolve => { requested = resolve; });
  const ctx = new DataContext(new ODataSource(schema, async () => {
    if (++calls === 2) requested();
    return response({ value: [{ tenant: "a", id: "0", owner: { name } }] });
  }));
  const collection = ctx.collection(query);
  await collection.ensure(0, 1);
  name = "Updated";
  ctx.store.put("People", { entity: { id: "person", name } }, { kind: "external" });
  await refreshed;
  await new Promise<void>(resolve => {
    const stop = effect(() => {
      if (collection.recordAt(0)?.entity["owner/name"] === "Updated") { queueMicrotask(() => stop()); resolve(); }
    });
  });
  expect(collection.recordAt(0)?.entity["owner/name"]).toBe("Updated");
  expect(calls).toBe(2);
  collection.dispose();
});
