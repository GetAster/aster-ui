import { expect, spyOn, test } from "bun:test";
import { KeyedSessions, DataContext, PageScope, type SessionDescriptor, type SessionResource } from "@getaster/data";
import { createMockService } from "@getaster/mock";
import metadata from "../../fixtures/aster/metadata.json";
import data from "../../fixtures/aster/data.json";

const query = { set: "Tasks" } as const;
const connect = async () => DataContext.connect((await createMockService({ metadata, data })).transport);

test("session-owned data and publications release on failure, removal and superseded creation", async () => {
  const ctx = await connect();
  const borrowed = ctx.collection(query);
  await borrowed.ensure(0, 1);
  let finish!: (value: SessionResource) => void;
  let lastScope!: PageScope;
  const sessions = new KeyedSessions({
    parentScope: new PageScope(undefined, { ctx }),
    create(descriptor: SessionDescriptor, mount): SessionResource | Promise<SessionResource> {
      mount.data!.collection(query);
      mount.data!.collection(query);
      mount.data!.collection(query);
      mount.data!.groups(query, "done");
      lastScope = mount.scope;
      mount.scope.publish("page", { values: {} });
      if (descriptor.key === "throw") throw new Error("sync failed");
      if (descriptor.key === "reject") return Promise.reject(new Error("async failed"));
      if (descriptor.key === "late") return new Promise(resolve => { finish = resolve; });
      return {};
    },
  });
  sessions.reconcile(["throw", "reject", "late", "ready"].map(key => ({ key, type: "page", inputs: { borrowed } })));
  await expect(sessions.ensure("throw")).rejects.toThrow("sync failed");
  await expect(sessions.ensure("reject")).rejects.toThrow("async failed");
  expect(lastScope.keys()).toEqual([]);
  expect(ctx.liveCollections).toBe(1);
  const late = sessions.ensure("late");
  await Promise.resolve();
  expect(ctx.liveCollections).toBe(4);
  sessions.remove("late");
  expect(ctx.liveCollections).toBe(1);
  await sessions.ensure("ready");
  finish({});
  await expect(late).rejects.toThrow();
  expect(ctx.liveCollections).toBe(4);
  sessions.dispose();
  expect(ctx.liveCollections).toBe(1);
  await borrowed.refresh();
  expect(borrowed.keys.value[0]).toBeDefined();
  ctx.release(borrowed);
  ctx.dispose();
});

test("development diagnostics identify unowned acquisitions and a leftover collection", async () => {
  const ctx = await connect();
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  let borrowed!: ReturnType<typeof ctx.collection>;
  let released!: ReturnType<typeof ctx.collection>;
  const sessions = new KeyedSessions({
    parentScope: new PageScope(undefined, { ctx }),
    create(_descriptor: SessionDescriptor, mount) {
      mount.data!.collection(query);
      mount.data!.groups(query, "done");
      borrowed = mount.scope.ctx!.collection(query);
      released = mount.scope.ctx!.collection(query);
      return {};
    },
  });
  try {
    sessions.reconcile([{ key: "dashboard", type: "page" }]);
    await sessions.ensure("dashboard");
    expect(warn.mock.calls).toHaveLength(2);
    expect(warn.mock.calls[0]?.[0]).toContain("dashboard");
    expect(warn.mock.calls[0]?.[0]).toContain("unowned collection");
    ctx.release(released);
    sessions.dispose();
    expect(warn.mock.calls).toHaveLength(3);
    expect(warn.mock.calls[2]?.[0]).toContain("1 unowned collection(s) live after teardown");
  } finally {
    sessions.dispose();
    if (borrowed) ctx.release(borrowed);
    if (released) ctx.release(released);
    ctx.dispose();
    warn.mockRestore();
  }
});

test("session diagnostics ignore collections acquired by the shell", async () => {
  const ctx = await connect();
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  let shell: ReturnType<typeof ctx.collection> | undefined;
  const sessions = new KeyedSessions({
    parentScope: new PageScope(undefined, { ctx }),
    create(_descriptor: SessionDescriptor, mount) {
      mount.data!.collection(query);
      return {};
    },
  });
  try {
    sessions.reconcile([{ key: "page", type: "page" }]);
    await sessions.ensure("page");
    shell = ctx.collection(query);
    sessions.remove("page");
    expect(ctx.liveCollections).toBe(1);
    expect(warn.mock.calls).toEqual([]);
  } finally {
    sessions.dispose();
    if (shell) ctx.release(shell);
    ctx.dispose();
    warn.mockRestore();
  }
});

test("ten lazily mounted pages cycled five times stay within the inactive limit", async () => {
  const ctx = await connect();
  const reported: unknown[] = [];
  let creates = 0;
  const sessions = new KeyedSessions<SessionDescriptor, SessionResource & { readonly id: number }>({
    parentScope: new PageScope(undefined, { ctx }),
    retention: { maxInactive: 3 },
    onError: error => reported.push(error),
    create(descriptor, mount) {
      mount.data!.collection(query);
      mount.data!.groups(query, "done");
      return { id: ++creates, dispose() { if (descriptor.key === "page-0") throw new Error("cleanup error"); } };
    },
  });
  const descriptors = Array.from({ length: 10 }, (_, i) => ({ key: `page-${i}`, type: "page" }));
  sessions.reconcile(descriptors);
  for (let cycle = 0; cycle < 5; cycle++) {
    for (const [index, { key }] of descriptors.entries()) {
      sessions.activate(key);
      await sessions.ensure(key);
      const expected = cycle === 0 ? Math.min(index + 1, 4) : 4;
      expect(ctx.liveCollections).toBe(expected);
      expect(sessions.sessions.value.filter(entry => entry.status.value === "ready")).toHaveLength(expected);
    }
  }
  expect(creates).toBe(50);
  expect(reported).toHaveLength(5);
  sessions.dispose();
  expect(ctx.liveCollections).toBe(0);
  ctx.dispose();
});

test("retention skips pinned and dirty pages and uses the least recent eligible one", async () => {
  let dirty = true;
  const closePrompts: string[] = [];
  const sessions = new KeyedSessions({
    retention: { maxInactive: 3 },
    create: (descriptor: SessionDescriptor) => ({
      canEvict: () => descriptor.key !== "dirty" || !dirty,
      canClose: () => { closePrompts.push(descriptor.key); return false; },
    }),
  });
  sessions.reconcile(["pinned", "dirty", "older", "newer", "current"].map(key => ({ key, type: "page", pinned: key === "pinned" })));
  const show = async (key: string) => { sessions.activate(key); return sessions.ensure(key); };
  const pinned = await show("pinned");
  const draft = await show("dirty");
  const older = await show("older");
  await show("newer");
  expect(await show("older")).toBe(older);
  await show("current");
  expect(sessions.get("newer")!.status.value).toBe("idle");
  expect(sessions.get("pinned")!.value.value).toBe(pinned);
  expect(sessions.get("dirty")!.value.value).toBe(draft);
  dirty = false;
  await show("newer");
  expect(sessions.get("dirty")!.status.value).toBe("idle");
  expect(closePrompts).toEqual([]);
  sessions.dispose();
});

test("disposal cascades through child sessions before parent data is released", async () => {
  const ctx = await connect();
  const counts: number[] = [];
  const sessions = new KeyedSessions({
    parentScope: new PageScope(undefined, { ctx }),
    async create(_descriptor: SessionDescriptor, mount) {
      const child = new KeyedSessions({
        parentScope: mount.scope,
        create(_descriptor: SessionDescriptor, childMount) {
          childMount.data!.collection(query);
          return { dispose: () => counts.push(ctx.liveCollections) };
        },
      });
      child.reconcile([{ key: "child", type: "page" }]);
      await child.ensure("child");
      mount.data!.collection(query);
      return { child, dispose() {} };
    },
  });
  sessions.reconcile([{ key: "parent", type: "page" }]);
  const resource = await sessions.ensure("parent");
  sessions.dispose();
  expect(resource.child.sessions.value).toEqual([]);
  expect(counts).toEqual([2]);
  expect(ctx.liveCollections).toBe(0);
  ctx.dispose();
});

test("retained inactive data defers reads and refreshes only when invalidated", async () => {
  const mock = await createMockService({ metadata, data });
  const requests: string[] = [];
  const ctx = await DataContext.connect(request => {
    requests.push(request.url);
    return mock.transport(request);
  });
  const sessions = new KeyedSessions({
    parentScope: new PageScope(undefined, { ctx }),
    create(_descriptor: SessionDescriptor, mount) {
      return {
        collection: mount.data!.collection(query),
        groups: mount.data!.groups(query, "done"),
        dispose() {},
      };
    },
  });
  sessions.reconcile([{ key: "a", type: "page" }, { key: "b", type: "page" }]);
  sessions.activate("a");
  const a = await sessions.ensure("a");
  await a.collection.ensure(0, 1);
  sessions.activate("b");
  const b = await sessions.ensure("b");
  await b.collection.ensure(0, 1);
  const base = requests.length;
  sessions.activate("a");
  expect(await sessions.ensure("a")).toBe(a);
  expect(requests).toHaveLength(base);
  sessions.activate("b");
  expect(await sessions.ensure("b")).toBe(b);
  expect(requests).toHaveLength(base);
  await a.collection.refresh();
  await a.groups.refresh();
  expect(requests).toHaveLength(base);
  sessions.activate("a");
  expect(requests).toHaveLength(base + 2);
  expect(requests.slice(base).filter(url => url.includes("$apply"))).toHaveLength(1);
  sessions.dispose();
  ctx.dispose();
});
