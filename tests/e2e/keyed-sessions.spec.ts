import { test, expect } from "@playwright/test";

test("session teardown disconnects the dashboard before widget registrations are released", async ({ page }) => {
  await page.goto("/playground/composition.html");
  const result = await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const registry = new lib.CompositeRegistry();
    const cleanupConnected: boolean[] = [];
    const errors: string[] = [];
    let refusedWhileConnected = false;
    registry.component("DashboardPage", {
      props: {},
      create: ({ lifetime }: { lifetime: import("@getaster/data").Lifetime }) => {
        const dashboard = document.createElement("aster-dashboard") as import("@getaster/elements").Dashboard;
        const unregister = dashboard.registerType("test", { create: () => ({ render: () => lib.html`Contents`, dispose() {} }) });
        dashboard.add({ id: "widget", type: "test", title: "Widget", width: 1, height: 1 });
        let registered = false;
        return {
          element: dashboard,
          setActive(active: boolean) {
            if (!active || registered) return;
            registered = true;
            lifetime.defer(() => { cleanupConnected.push(dashboard.isConnected); unregister(); });
          },
        };
      },
    });
    const sessions = new lib.CompositeSessions(registry.seal(), { onError: (error: Error) => errors.push(error.message) });
    sessions.reconcile([{ key: "dashboard", type: "DashboardPage" }]);
    sessions.activate("dashboard");
    const resource = await sessions.ensure("dashboard");
    document.querySelector("main")!.append(resource.element);
    const dashboard = resource.element.firstElementChild as import("@getaster/elements").Dashboard;
    const unregister = dashboard.registerType("guard", { create: () => ({ render: () => lib.html`Guard contents`, dispose() {} }) });
    dashboard.add({ id: "guard", type: "guard", title: "Guard", width: 1, height: 1 });
    try { unregister(); } catch { refusedWhileConnected = true; }
    sessions.remove("dashboard");
    unregister();
    document.querySelector("main")!.append(dashboard);
    await new Promise(requestAnimationFrame);
    const unavailable = dashboard.textContent?.includes("This widget type is unavailable") ?? false;
    dashboard.registerType("test", { create: () => ({ render: () => lib.html`Restored widget`, dispose() {} }) });
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    const restored = dashboard.textContent?.includes("Restored widget") ?? false;
    dashboard.remove();
    sessions.dispose();
    return { cleanupConnected, errors, refusedWhileConnected, unavailable, restored };
  });
  expect(result).toEqual({ cleanupConnected: [false], errors: [], refusedWhileConnected: true, unavailable: true, restored: true });
});

test("registered keyed sessions retain DOM, validate updates, guard close and release late factories", async ({ page }) => {
  await page.goto("/playground/composition.html");
  const result = await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    let created = 0; let disposed = 0; let accepted = false;
    const registry = new lib.CompositeRegistry();
    registry.component("Editor", {
      props: { id: lib.compositeTypes.number, title: lib.compositeTypes.string }, mutableInputs: ["title"],
      create: () => { created++; const element = document.createElement("input"); return { element, canClose: () => accepted, dispose: () => { disposed++; } }; },
      apply: (element: HTMLInputElement, props: { title: string }) => { element.title = props.title; },
    });
    const sessions = new lib.CompositeSessions(registry.seal());
    const descriptors = [{ key: "a", type: "Editor", inputs: { id: 1, title: "First" } }, { key: "b", type: "Editor", inputs: { id: 2, title: "Second" } }];
    sessions.reconcile(descriptors); const initiallyLazy = created === 0;
    sessions.activate("a"); const first = await sessions.ensure("a"); document.querySelector("main")!.append(first.element);
    const input = first.element.firstElementChild as HTMLInputElement; input.value = "Unsent text";
    sessions.activate("b"); await sessions.ensure("b"); const hidden = first.element.hidden && first.element.inert;
    sessions.reconcile([descriptors[1], { ...descriptors[0], inputs: { id: 1, title: "Updated" } }]);
    sessions.activate("a"); const retained = await sessions.ensure("a") === first && input.value === "Unsent text" && input.title === "Updated";
    let immutableRejected = false;
    try { sessions.reconcile([{ key: "a", type: "Editor", inputs: { id: 9, title: "Invalid" } }]); } catch { immutableRejected = true; }
    const refused = !await sessions.requestClose("a"); accepted = true; const closed = await sessions.requestClose("a"); sessions.dispose();
    let finish!: (session: { element: HTMLElement; dispose(): void }) => void; let lateDisposed = 0;
    const lateRegistry = new lib.CompositeRegistry(); lateRegistry.component("Late", { props: {}, create: () => new Promise(resolve => { finish = resolve; }) });
    const late = new lib.CompositeSessions(lateRegistry.seal()); late.reconcile([{ key: "x", type: "Late" }]); const pending = late.ensure("x");
    for (let i = 0; i < 8; i++) await Promise.resolve(); late.remove("x");
    finish({ element: document.createElement("div"), dispose() { lateDisposed++; } });
    await pending.catch(() => {}); late.dispose();
    return { initiallyLazy, hidden, retained, immutableRejected, refused, closed, created, disposed, lateDisposed };
  });
  expect(result).toEqual({ initiallyLazy: true, hidden: true, retained: true, immutableRejected: true, refused: true, closed: true, created: 2, disposed: 2, lateDisposed: 1 });
});

test("registered compiled composites inherit continue and pause activity without remounting", async ({ page }) => {
  await page.goto("/playground/composition.html");
  const result = await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    let modelActivity: any; let modelCreates = 0;
    const childRegistry = new lib.CompositeRegistry();
    childRegistry.model("Child", { inputs: {}, exports: {}, create: (_inputs: unknown, _lifetime: unknown, activity: unknown) => { modelCreates++; modelActivity = activity; return { values: {} }; } });
    childRegistry.component("View", { props: {}, create: () => ({ element: document.createElement("p") }) });
    const definition = lib.defineComposite({ version: 1, name: "Child", model: { type: "Child" }, children: { view: { type: "View" } }, layout: { child: "view" } });
    const registry = new lib.CompositeRegistry(); registry.component("Nested", lib.compositeComponent(definition, childRegistry.seal(), {}));
    const workspace = new lib.SessionActivity(); const sessions = new lib.CompositeSessions(registry.seal(), { activity: workspace });
    sessions.reconcile([{ key: "nested", type: "Nested", inactive: "continue" }]); sessions.activate("nested"); const first = await sessions.ensure("nested");
    sessions.activate(undefined); const continued = modelActivity.running.value;
    workspace.setActive(false); const paused = !modelActivity.running.value;
    workspace.setActive(true); const resumed = modelActivity.running.value;
    const retained = await sessions.ensure("nested") === first;
    sessions.dispose(); workspace.dispose();
    return { continued, paused, resumed, retained, modelCreates, disposed: modelActivity.lifetime.disposed };
  });
  expect(result).toEqual({ continued: true, paused: true, resumed: true, retained: true, modelCreates: 1, disposed: true });
});

test("retained page navigation preserves view state and bounds connected views and data", async ({ page }) => {
  await page.goto("/playground/composition.html");
  const result = await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const { createMockService } = await import("/lib/aster-ui-mock.js" as string);
    const metadata = await fetch("/lib/demo/metadata.json").then(res => res.json());
    const data = await fetch("/lib/demo/data.json").then(res => res.json());
    const mock = await createMockService({ metadata, data, wasm: new URL("/lib/odata_mock.wasm", location.href) });
    const ctx = await lib.DataContext.connect(mock.transport);
    const registry = new lib.CompositeRegistry();
    const counts: [number, number][] = [];
    let creates = 0;
    registry.component("Page", {
      props: {},
      create(mount: import("@getaster/elements").CompositeMount) {
        creates++;
        mount.data!.collection({ set: "Tasks" });
        mount.data!.groups({ set: "Tasks" }, "done");
        const element = document.createElement("div");
        element.style.cssText = "block-size: 8rem; overflow: auto";
        const draft = Object.assign(document.createElement("aster-field"), { label: "Draft", value: "" });
        const filter = Object.assign(document.createElement("aster-field"), { label: "Filter", value: "" });
        const spacer = document.createElement("div");
        spacer.style.blockSize = "20rem";
        element.append(draft, filter, spacer);
        return { element };
      },
    });
    const host = document.createElement("div");
    document.querySelector("main")!.append(host);
    const sessions = new lib.CompositeSessions(registry.seal(), { parentScope: new lib.PageScope(undefined, { ctx }), retention: { maxInactive: 3 } });
    const descriptors = Array.from({ length: 10 }, (_, i) => ({ key: String(i), type: "Page" }));
    sessions.reconcile(descriptors);
    async function visit(key: string) {
      sessions.activate(key);
      const resource = await sessions.ensure(key);
      if (!resource.element.isConnected) host.append(resource.element);
      return resource;
    }
    const a = await visit("0");
    await new Promise(requestAnimationFrame);
    const body = a.element.firstElementChild as HTMLElement;
    const [draft, filter] = body.querySelectorAll("aster-field") as NodeListOf<import("@getaster/elements").Field>;
    draft!.value = "Unsent text";
    filter!.value = "open";
    body.scrollTop = 64;
    await visit("1");
    const hidden = a.element.hidden && a.element.inert;
    const retained = await visit("0") === a && draft!.value === "Unsent text" && filter!.value === "open" && body.scrollTop === 64;
    await visit("1");
    const initialCreates = creates;
    for (let cycle = 0; cycle < 5; cycle++) {
      for (const { key } of descriptors) {
        await visit(key);
        counts.push([ctx.liveCollections, host.querySelectorAll("aster-field").length]);
      }
    }
    sessions.dispose();
    const closed = [ctx.liveCollections, host.querySelectorAll("aster-field").length];
    host.remove();
    ctx.dispose();
    return { hidden, retained, initialCreates, counts, closed };
  });
  expect(result.hidden).toBe(true);
  expect(result.retained).toBe(true);
  expect(result.initialCreates).toBe(2);
  expect(result.counts.slice(4)).toEqual(Array.from({ length: 46 }, () => [4, 8]));
  expect(result.closed).toEqual([0, 0]);
});
