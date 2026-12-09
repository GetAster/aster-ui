// The tree grid on the Tasks page: levels on demand, the treegrid
// keyboard, filtering with the paths to matches kept, and deep links.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import type { Grid } from "@getaster/elements";
import { expect, pageUrl, test } from "./cdp.ts";
import { NOW } from "./fixtures.ts";

const grid = (page: Page) => page.locator(".aster-grid-scroll");
const row = (page: Page, id: number) => page.locator(`.aster-grid-row[data-key="[${id}]"]`);

async function tasks(page: Page, hash = "#tasks") {
  if (process.env.ASTER_CDP_URL) {
    await page.goto("about:blank");
    await page.addInitScript(origin => {
      if (location.origin === origin) localStorage.removeItem("aster-grid:tasks");
    }, new URL(process.env.ASTER_BASE_URL!).origin);
  }
  await page.goto(pageUrl(`/?memory&debug&clients=2000&time=200&now=${NOW}${hash}`));
  await expect(page.locator(".aster-grid-row[data-key]").first()).toBeVisible();
}

interface Task { id: number; projectId: number; parentId: number | null; title: string; due: string | null }
const all = async (page: Page): Promise<Task[]> =>
  page.evaluate(async () => (await (globalThis as unknown as { aster: { mock: { dump(): Promise<{ data: { Tasks: Task[] } }> } } }).aster.mock.dump()).data.Tasks);

test("a tree count is opt-in and describes the top level", async ({ page }) => {
  await tasks(page);
  const counter = page.locator(".aster-grid-total");
  await expect(counter).toHaveCount(0);
  const data = await all(page);
  const roots = data.filter(task => task.parentId === null);
  const parent = roots.find(task => data.some(child => child.parentId === task.id))!;
  const element = page.locator("aster-grid").first();
  await element.evaluate((el: Grid) => { el.toolbar = { ...el.toolbar, count: true }; });
  const caption = `${new Intl.NumberFormat("en-GB").format(roots.length)} rows at the top level`;
  await expect(counter).toHaveText(caption);
  await row(page, parent.id).locator(".aster-grid-opener").click();
  await expect(row(page, parent.id)).toHaveAttribute("aria-expanded", "true");
  await expect(row(page, data.find(task => task.parentId === parent.id)!.id)).toBeVisible();
  await expect(counter).toHaveText(caption);
  const rowCount = (await grid(page).getAttribute("aria-rowcount"))!;
  const total = `${data.length} tasks total`;
  await element.evaluate((el: Grid, text) => { el.toolbar = { ...el.toolbar, count: { text } }; }, total);
  await expect(counter).toHaveText(total);
  await expect(grid(page)).toHaveAttribute("aria-rowcount", rowCount);
  await element.evaluate((el: Grid) => { el.showToolbar = false; });
  await expect(counter).toHaveClass(/aster-sr-only/);
  await expect(counter).toHaveText(total);
});

test("top-level tasks, each with its place among its siblings; an opener loads the level under it", async ({ page }) => {
  await tasks(page);
  await expect(grid(page)).toHaveAttribute("role", "treegrid");
  const data = await all(page);
  const top = data.filter((t) => t.parentId === null);
  const first = row(page, top[0]!.id);
  await expect(first).toHaveAttribute("aria-level", "1");
  await expect(first).toHaveAttribute("aria-posinset", "1");
  await expect(first).toHaveAttribute("aria-setsize", String(top.length));
  const parent = top.find((t) => data.some((c) => c.parentId === t.id))!;
  const children = data.filter((c) => c.parentId === parent.id);
  const r = row(page, parent.id);
  await r.scrollIntoViewIfNeeded();
  await expect(r).toHaveAttribute("aria-expanded", "false");
  await r.locator("button.aster-grid-opener").click();
  await expect(r).toHaveAttribute("aria-expanded", "true");
  await expect(row(page, children[0]!.id)).toHaveAttribute("aria-level", "2");
  await expect(row(page, children[0]!.id)).toHaveAttribute("aria-setsize", String(children.length));
  const opener = await r.locator(".aster-grid-opener").boundingBox();
  const parentGrip = await r.locator(".aster-grid-tree-handle").boundingBox();
  const childGrip = await row(page, children[0]!.id).locator(".aster-grid-tree-handle").boundingBox();
  expect(parentGrip!.x).toBeGreaterThanOrEqual(opener!.x + opener!.width);
  expect(childGrip!.x).toBeGreaterThan(parentGrip!.x);
  await r.locator("button.aster-grid-opener").click();
  await expect(row(page, children[0]!.id)).toHaveCount(0);
  // A leaf has no opener and no expanded state.
  const leaf = top.find((t) => !data.some((c) => c.parentId === t.id))!;
  await expect(row(page, leaf.id)).not.toHaveAttribute("aria-expanded", /./);
  await expect(row(page, leaf.id).locator("button.aster-grid-opener")).toHaveCount(0);
});

test("the keyboard: → opens and then goes to the first child, ← goes to the parent and then closes", async ({ page }) => {
  await tasks(page);
  const data = await all(page);
  const parent = data.filter((t) => t.parentId === null).find((t) => data.some((c) => c.parentId === t.id))!;
  const child = data.find((c) => c.parentId === parent.id)!;
  const index = data.filter((t) => t.parentId === null).indexOf(parent);
  await grid(page).focus();
  for (let i = 0; i < index; i++) await page.keyboard.press("ArrowDown");
  const active = async () => page.locator(`#${await grid(page).getAttribute("aria-activedescendant")}`).locator("xpath=..");
  await expect(await active()).toHaveAttribute("data-key", `[${parent.id}]`);
  await page.keyboard.press("ArrowRight");
  await expect(row(page, parent.id)).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("ArrowRight");
  await expect(await active()).toHaveAttribute("data-key", `[${child.id}]`);
  await page.keyboard.press("ArrowLeft");
  await expect(await active()).toHaveAttribute("data-key", `[${parent.id}]`);
  await page.keyboard.press("ArrowLeft");
  await expect(row(page, parent.id)).toHaveAttribute("aria-expanded", "false");
  // Away from the tree's column the arrows move between cells.
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(`#${await grid(page).getAttribute("aria-activedescendant")}`)).toHaveAttribute("aria-colindex", "4");
});

test("a filter keeps the path to each match, opened, and says while it's finding it", async ({ page }) => {
  await tasks(page);
  const total = "All tasks";
  await page.locator("aster-grid").first().evaluate((el: Grid, text) => { el.toolbar = { ...el.toolbar, count: { text } }; }, total);
  const counter = page.locator(".aster-grid-total");
  await expect(counter).toHaveText(total);
  const data = await all(page);
  const deepest = data.find((t) => t.title.startsWith("Level 9"))!;
  const path: Task[] = [];
  for (let t: Task | undefined = deepest; t; t = data.find((p) => p.id === t!.parentId)) path.unshift(t);
  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByRole("textbox", { name: "Filter Task" }).fill("Level 9");
  await page.getByRole("textbox", { name: "Filter Task" }).press("Enter");
  for (const [i, t] of path.entries()) {
    await expect(row(page, t.id)).toHaveAttribute("aria-level", String(i + 1));
  }
  const keys = await page.locator(".aster-grid-row[data-key]").evaluateAll((rs) => rs.map((r) => r.getAttribute("data-key")));
  expect(keys).toEqual(path.map((t) => `[${t.id}]`));
  for (const t of path.slice(0, -1)) await expect(row(page, t.id)).toHaveAttribute("aria-expanded", "true");
  await expect(counter).toHaveText("1 match");
  const filter = page.getByRole("textbox", { name: "Filter Task" });
  await filter.fill("");
  await filter.press("Enter");
  await expect(counter).toHaveText(total);
});

test("a deep link opens each level and puts the task at the top, in a level of 3,000", async ({ page }) => {
  const data0 = (await (async () => {
    await tasks(page);
    return all(page);
  })());
  const wide = data0.filter((t) => t.title.startsWith("Item ")).at(-1)!;
  await page.evaluate((id) => (location.hash = `#tasks/${id}`), wide.id);
  const r = row(page, wide.id);
  await expect(r).toBeVisible();
  await expect(r).toHaveAttribute("aria-posinset", "3000");
  await expect(r).toHaveAttribute("aria-selected", "true");
  const [box, scroll] = [(await r.boundingBox())!, (await page.locator(".aster-grid-scroll").boundingBox())!];
  expect(box.y - scroll.y).toBeLessThan(120);
});

for (const scheme of ["light", "dark"] as const) {
  test(`axe: the tree grid with a level open, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await tasks(page);
    const data = await all(page);
    // Unknown child counts temporarily give leaves an opener too.
    const parent = data.find(t => t.parentId === null && data.some(c => c.parentId === t.id))!;
    const child = data.find(t => t.parentId === parent.id)!;
    await row(page, parent.id).locator("button.aster-grid-opener").click();
    await expect(row(page, child.id)).toHaveAttribute("aria-level", "2");
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
  });
}

test("dragging a row onto another moves it under that one; onto its own subtree is refused; Undo puts it back", async ({ page }) => {
  await tasks(page);
  const data = await all(page);
  const top = data.filter((t) => t.parentId === null && t.projectId === 1);
  const parent = top.find((t) => data.some((c) => c.parentId === t.id))!;
  const child = data.find((c) => c.parentId === parent.id)!;
  const moving = top.find((t) => t.id !== parent.id && !data.some((c) => c.parentId === t.id))!;
  const drag = async (from: number, to: number) => {
    const [a, b] = [(await row(page, from).locator("[data-col='0']").boundingBox())!, (await row(page, to).locator("[data-col='0']").boundingBox())!];
    await page.mouse.move(a.x + 10, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + 30, a.y + a.height / 2 + 10, { steps: 3 });
    await page.mouse.move(b.x + 20, b.y + b.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await row(page, moving.id).scrollIntoViewIfNeeded();
  await drag(moving.id, parent.id);
  await expect.poll(async () => (await all(page)).find((t) => t.id === moving.id)!.parentId).toBe(parent.id);
  await expect(row(page, parent.id)).toHaveAttribute("aria-expanded", "true");
  await expect(row(page, moving.id)).toHaveAttribute("aria-level", "2");
  await expect(page.locator(".aster-toast")).toContainText(`Moved ${moving.title} under ${parent.title}`);
  // The parent can't go under its own child.
  await drag(parent.id, child.id);
  await expect(page.locator('.aster-toast[data-variant="warning"]')).toContainText("A row can’t move under itself or its own subtree.");
  await expect(page.locator(".aster-grid-refused")).toHaveCount(0);
  expect((await all(page)).find((t) => t.id === parent.id)!.parentId).toBe(null);
  await page.locator(".aster-toast").getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await all(page)).find((t) => t.id === moving.id)!.parentId).toBe(null);
});

test("the move grip uses the same policy for keyboard destinations and drops at the top level", async ({ page }) => {
  await tasks(page);
  const data = await all(page);
  const top = data.filter(task => task.parentId === null && task.projectId === 1);
  const [parent, moving] = top;
  await page.locator("aster-grid").evaluate(el => {
    const grid = el as Grid;
    grid.tree = { ...grid.tree!, canMove: move => move.kind === "reparent" && move.toParent === undefined ? "Keep this task in its group." : undefined };
  });
  const grip = row(page, moving!.id).getByRole("button", { name: `Move ${moving!.title}`, exact: true });
  await grip.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Move to top level" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Move to…" }).press("Enter");
  const dialog = page.getByRole("dialog", { name: `Move ${moving!.title}` });
  await expect(dialog.getByRole("button", { name: "Move to top level" })).toBeDisabled();
  await dialog.getByRole("button", { name: `Move under ${parent!.title}` }).press("Enter");
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await all(page)).find(task => task.id === moving!.id)?.parentId).toBe(parent!.id);
  await grip.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Move to top level" })).toBeDisabled();
  await page.keyboard.press("Escape");

  const header = grid(page).getByRole("columnheader", { name: /Task/ });
  const headingPosition = await header.boundingBox();
  const from = (await grip.boundingBox())!;
  const parentCell = (await row(page, parent!.id).locator("[data-col='0']").boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(parentCell.x + 90, parentCell.y + parentCell.height / 2, { steps: 6 });
  await expect(page.locator(".aster-grid-drag")).toBeVisible();
  await expect(row(page, parent!.id)).not.toHaveAttribute("data-drop");
  await page.mouse.up();
  await expect(page.locator('.aster-toast[data-variant="warning"], .aster-grid-refused')).toHaveCount(0);
  expect((await all(page)).find(task => task.id === moving!.id)?.parentId).toBe(parent!.id);

  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 8, from.y + from.height / 2);
  const root = page.locator(".aster-grid-root-drop");
  await expect(root).toBeVisible();
  expect(await header.boundingBox()).toEqual(headingPosition);
  const to = (await root.boundingBox())!;
  expect(to.y + to.height).toBeLessThanOrEqual(headingPosition!.y);
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 6 });
  await expect(root).toHaveAttribute("data-drop", "refused");
  await page.mouse.up();
  await expect(page.locator('.aster-toast[data-variant="warning"]')).toContainText("Keep this task in its group.");
  await expect(page.locator(".aster-grid-refused")).toHaveCount(0);
  expect((await all(page)).find(task => task.id === moving!.id)?.parentId).toBe(parent!.id);
  await page.locator("aster-grid").evaluate(el => {
    const grid = el as Grid;
    grid.tree = { ...grid.tree!, canMove: () => undefined };
  });
  await grip.press("Enter");
  await page.getByRole("menuitem", { name: "Move to top level" }).press("Enter");
  await expect.poll(async () => (await all(page)).find(task => task.id === moving!.id)?.parentId).toBe(null);
});

test("a sibling-only tree saves the position by anchor from both the grip and keyboard", async ({ page }) => {
  await tasks(page);
  const [moving, sibling] = (await all(page)).filter(task => task.projectId === 1 && task.parentId === null);
  await page.locator("aster-grid").evaluate(async (el, [moving, sibling]) => {
    const grid = el as Grid;
    const key = (id: number) => JSON.stringify([id]);
    grid.base = { op: "in", field: "id", values: [moving!, sibling!] };
    await grid.ctx!.update(grid.set, key(moving!), { due: "1900-01-01" });
    await grid.ctx!.update(grid.set, key(sibling!), { due: "1900-01-02" });
    grid.view = { ...grid.view!, sort: [{ field: "due" }] };
    grid.tree = { ...grid.tree!, reparent: false, async reorder(move) {
      if (move.key !== key(moving!) || move.anchor !== key(sibling!) || move.parent !== undefined) throw new Error("Wrong sibling move.");
      await grid.ctx!.update(grid.set, move.key, { due: move.position === "after" ? "1900-01-03" : "1900-01-01" });
    } };
  }, [moving!.id, sibling!.id]);
  await expect(row(page, moving!.id)).toHaveAttribute("aria-posinset", "1");
  const grip = row(page, moving!.id).getByRole("button", { name: `Move ${moving!.title}`, exact: true });
  const from = (await grip.boundingBox())!;
  const to = (await row(page, sibling!.id).locator("[data-col='0']").boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 20, to.y + to.height - 3, { steps: 8 });
  await expect(row(page, sibling!.id)).toHaveAttribute("data-drop-position", "after");
  await expect(page.locator(".aster-grid-drag")).toHaveText(`Move after ${sibling!.title}`);
  await expect(page.locator(".aster-grid-root-drop")).toHaveCount(0);
  await page.mouse.up();
  await expect(row(page, moving!.id)).toHaveAttribute("aria-posinset", "2");
  expect((await all(page)).find(task => task.id === moving!.id)).toMatchObject({ due: "1900-01-03", parentId: null });
  await grip.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Move to…" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Move up" }).press("Enter");
  await expect(row(page, moving!.id)).toHaveAttribute("aria-posinset", "1");
  expect((await all(page)).find(task => task.id === moving!.id)).toMatchObject({ due: "1900-01-01", parentId: null });
});

test("tree move callbacks work without cell editing and explicit policy can veto them", async ({ page }) => {
  await tasks(page);
  const data = await all(page);
  const parent = data.find(task => task.parentId === null && data.filter(child => child.parentId === task.id).length >= 2)!;
  const [moving, sibling] = data.filter(task => task.parentId === parent.id).slice(0, 2) as [Task, Task];
  const element = page.locator("aster-grid").first();
  await element.evaluate(async (el, ids) => {
    const grid = el as Grid;
    const mock = (globalThis as any).aster.mock;
    const changes: { set: string; external: boolean }[] = [];
    const patch = async (key: string, changes: object) => {
      const response = await mock.external({
        method: "PATCH", url: `Tasks(${JSON.parse(key)[0]})`,
        headers: { "content-type": "application/json" }, body: JSON.stringify(changes),
      });
      if (response.status >= 400) throw new Error(JSON.stringify(response.body));
    };
    await patch(JSON.stringify([ids.moving]), { due: "1900-01-01" });
    await patch(JSON.stringify([ids.sibling]), { due: "1900-01-02" });
    mock.onChange((change: { set: string; external: boolean }) => changes.push(change));
    (globalThis as any).treeSaveCalls = [];
    (globalThis as any).treeChanges = changes;
    grid.base = { op: "in", field: "id", values: [ids.parent, ids.moving, ids.sibling] };
    grid.view = { ...grid.view!, sort: [{ field: "due" }] };
    grid.policy = {};
    grid.tree = { ...grid.tree!, async reorder(move) {
      await patch(move.key, { due: move.position === "after" ? "1900-01-03" : "1900-01-01" });
    } };
    (globalThis as any).enableReparent = () => {
      grid.tree = { ...grid.tree!, async saveReparent(move) {
        (globalThis as any).treeSaveCalls.push(move);
        await patch(move.key, { parentId: move.toParent === undefined ? null : JSON.parse(move.toParent)[0] });
      } };
    };
  }, { parent: parent.id, moving: moving.id, sibling: sibling.id });
  await row(page, parent.id).locator(".aster-grid-opener").click();
  await expect(row(page, moving.id)).toBeVisible();
  const grip = row(page, moving.id).getByRole("button", { name: `Move ${moving.title}`, exact: true });
  await expect(grip).toBeEnabled();
  await element.evaluate(el => { (el as Grid).expansion = undefined; });
  await row(page, moving.id).locator("[data-col='0']").dblclick();
  await expect(row(page, moving.id)).not.toHaveAttribute("data-editing");
  await grip.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Move to…" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Move down" }).press("Enter");
  await expect(row(page, moving.id)).toHaveAttribute("aria-posinset", "2");
  await page.evaluate(() => (globalThis as any).enableReparent());
  await grip.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Move to top level" })).toBeVisible();
  await element.evaluate(el => { (el as Grid).policy = { editable: false }; });
  await expect(element.locator(".aster-grid-tree-handle")).toHaveCount(0);
  await expect(element.locator(".aster-grid-root-drop")).toHaveCount(0);
  await expect(element.locator("[data-draggable]")).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: /^Move (up|down|to)/ })).toHaveCount(0);
  await grid(page).press("Shift+F10");
  await expect(page.getByRole("menuitem", { name: /^Move (up|down|to)/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => (globalThis as any).treeSaveCalls)).toEqual([]);
  await element.evaluate(el => { (el as Grid).policy = {}; });
  await grip.press("Enter");
  await page.getByRole("menuitem", { name: "Move to top level" }).press("Enter");
  await expect(row(page, moving.id)).toHaveAttribute("aria-level", "1");
  expect(await element.evaluate((el, id) => (el as Grid).ctx!.store.get("Tasks", JSON.stringify([id]))?.entity.parentId, moving.id)).toBeNull();
  const from = (await grip.boundingBox())!;
  const to = (await row(page, parent.id).locator("[data-col='0']").boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await expect(row(page, parent.id)).toHaveAttribute("data-drop", "ok");
  await page.mouse.up();
  await expect(row(page, moving.id)).toHaveAttribute("aria-level", "2");
  expect(await page.evaluate(() => (globalThis as any).treeSaveCalls)).toEqual([
    { kind: "reparent", key: JSON.stringify([moving.id]), fromParent: JSON.stringify([parent.id]) },
    { kind: "reparent", key: JSON.stringify([moving.id]), toParent: JSON.stringify([parent.id]) },
  ]);
  expect(await page.evaluate(() => (globalThis as any).treeChanges.map((change: { external: boolean }) => change.external))).toEqual([true, true, true]);
});

test("a callback reparent refuses a cycle through an ancestor missing from the cache", async ({ page }) => {
  await tasks(page);
  const data = await all(page);
  const path: Task[] = [];
  for (let node = data.find(task => task.title.startsWith("Level 9")); node; node = data.find(task => task.id === node!.parentId)) {
    path.unshift(node);
  }
  const [root, middle, target] = path as [Task, Task, Task, ...Task[]];
  const element = page.locator("aster-grid").first();
  await element.evaluate(async (el, ids) => {
    const grid = el as Grid;
    (globalThis as any).cycleSaveCalls = 0;
    grid.base = { op: "in", field: "id", values: [ids.root, ids.middle, ids.target] };
    grid.tree = { ...grid.tree!, async saveReparent() { (globalThis as any).cycleSaveCalls++; } };
    await grid.refresh();
    await grid.reveal(JSON.stringify([ids.target]));
  }, { root: root.id, middle: middle.id, target: target.id });
  await expect(row(page, target.id)).toBeVisible();
  const from = (await row(page, root.id).locator(".aster-grid-tree-handle").boundingBox())!;
  const to = (await row(page, target.id).locator("[data-col='0']").boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await expect(row(page, target.id)).toHaveAttribute("data-drop", "refused");
  // Evict only the cached record. The loaded level still supplies the drawn row keys.
  const cached = await element.evaluate((el, keys) => {
    const grid = el as Grid;
    const tree = grid.treeModel!;
    grid.ctx!.store.remove(grid.set, JSON.stringify([keys.middle]), {
      kind: "fetch", collection: tree.level(JSON.stringify([keys.root])),
    });
    return [tree.entity(JSON.stringify([keys.middle])) === undefined, tree.entity(JSON.stringify([keys.target])) !== undefined];
  }, { root: root.id, middle: middle.id, target: target.id });
  expect(cached).toEqual([true, true]);
  await page.mouse.up();
  await expect(page.locator('.aster-toast[data-variant="warning"]')).toContainText("A row can’t move under itself or its own subtree.");
  expect(await page.evaluate(() => (globalThis as any).cycleSaveCalls)).toBe(0);
});

test("callback reparent keeps move restrictions and separates a rejected save from a failed refresh", async ({ page }) => {
  await tasks(page);
  const data = await all(page);
  const parent = data.find(task => task.projectId === 1 && task.parentId === null && data.some(child => child.parentId === task.id))!;
  const moving = data.find(task => task.parentId === parent.id)!;
  const leaf = data.find(task => task.projectId === 1 && task.parentId === null && !data.some(child => child.parentId === task.id))!;
  const element = page.locator("aster-grid").first();
  await element.evaluate((el, ids) => {
    const grid = el as Grid;
    const mock = (globalThis as any).aster.mock;
    const state = { attempts: 0, moved: 0 };
    Object.assign(globalThis, { moveGuardTest: state });
    grid.addEventListener("moved", () => state.moved++);
    grid.base = { op: "in", field: "id", values: ids };
    grid.expansion = undefined;
    grid.tree = {
      ...grid.tree!, reparent: false, dropOnLeaves: false, async reorder() {},
      async saveReparent(move) {
        if (++state.attempts === 1) throw new Error("The move was rejected.");
        const response = await mock.external({
          method: "PATCH", url: `Tasks(${JSON.parse(move.key)[0]})`,
          headers: { "content-type": "application/json" }, body: JSON.stringify({ parentId: null }),
        });
        if (response.status >= 400) throw new Error(JSON.stringify(response.body));
        mock.faults.failNext(503, { code: "MockFault", message: "Refresh failed." });
      },
    };
  }, [parent.id, moving.id, leaf.id]);
  await row(page, parent.id).locator(".aster-grid-opener").click();
  const grip = row(page, moving.id).getByRole("button", { name: `Move ${moving.title}`, exact: true });
  await grip.press("Enter");
  await expect(page.getByRole("menuitem", { name: /^Move to/ })).toHaveCount(0);
  await expect(element.locator(".aster-grid-root-drop")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await element.evaluate(el => {
    const grid = el as Grid;
    grid.tree = { ...grid.tree!, reparent: true, canMove: move => move.kind === "reparent" && move.toParent === undefined ? "Keep this task in its group." : undefined };
    grid.editable = true;
    grid.editMode = "cell";
  });
  await row(page, moving.id).locator("[data-col='0']").dblclick();
  await expect(row(page, moving.id)).toHaveAttribute("data-editing", "");
  await expect(grip).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(grip).toBeEnabled();
  await grip.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Move to top level" })).toBeDisabled();
  await page.getByRole("menuitem", { name: "Move to…" }).press("Enter");
  const dialog = page.getByRole("dialog", { name: `Move ${moving.title}` });
  await expect(dialog.getByRole("button", { name: `Move under ${leaf.title}` })).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel" }).press("Enter");
  expect(await page.evaluate(() => (globalThis as any).moveGuardTest.attempts)).toBe(0);
  await element.evaluate(el => {
    const grid = el as Grid;
    grid.tree = { ...grid.tree!, canMove: () => undefined };
  });
  await grip.press("Enter");
  await page.getByRole("menuitem", { name: "Move to top level" }).press("Enter");
  await expect(page.locator('.aster-toast[data-variant="error"]')).toContainText("The move was rejected.");
  await expect(row(page, moving.id)).toHaveAttribute("aria-level", "2");
  await expect(grip).toBeEnabled();
  await grip.press("Enter");
  await page.getByRole("menuitem", { name: "Move to top level" }).press("Enter");
  await expect(page.locator('.aster-toast[data-variant="warning"]')).toContainText("The move was saved. Refresh to see the latest tree.");
  await expect(page.locator('.aster-toast[data-variant="error"]')).toHaveCount(0);
  expect(await page.evaluate(() => (globalThis as any).moveGuardTest)).toEqual({ attempts: 2, moved: 1 });
  expect((await all(page)).find(task => task.id === moving.id)?.parentId).toBeNull();
});

test("dragging the grip left on its row previews each depth and saves the chosen parent on release", async ({ page }) => {
  await tasks(page);
  const data = await all(page);
  const path: Task[] = [];
  for (let node = data.find(task => task.title.startsWith("Level 9")); node; node = data.find(task => task.id === node!.parentId)) {
    path.unshift(node);
  }
  const [top, grandparent, parent, moving] = path;
  await page.locator("aster-grid").evaluate((el, id) => (el as Grid).reveal(JSON.stringify([id])), moving!.id);
  const grip = row(page, moving!.id).locator(".aster-grid-tree-handle");
  await expect(grip).toBeVisible();
  await grid(page).evaluate((el, height) => { el.scrollTop -= height * 3; }, (await row(page, moving!.id).boundingBox())!.height);
  const original = (await grip.boundingBox())!;
  const parentGrip = (await row(page, parent!.id).locator(".aster-grid-tree-handle").boundingBox())!;
  const indent = original.x - parentGrip.x;
  expect(indent).toBeGreaterThan(0);
  const x = original.x + original.width / 2, y = original.y + original.height / 2;
  const guide = page.locator('.aster-grid-level-guide[data-drop="ok"]');
  const label = page.locator(".aster-grid-drag");
  const startDrag = async () => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - indent * 1.2, y, { steps: 6 });
  };
  const readParent = async () => (await all(page)).find(task => task.id === moving!.id)?.parentId;

  await startDrag();
  await expect(label).toHaveText(`Move under ${grandparent!.title}`);
  await expect(guide).toBeVisible();
  expect((await guide.boundingBox())!.x).toBeCloseTo(parentGrip.x + parentGrip.width / 2, 0);
  await page.mouse.move(x - indent * 2.2, y, { steps: 6 });
  await expect(label).toHaveText(`Move under ${top!.title}`);
  await page.mouse.move(x - indent * 3.1, y, { steps: 6 });
  await expect(label).toHaveText("Move to top level");
  expect(await readParent()).toBe(parent!.id);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(guide).toHaveCount(0);
  expect(await readParent()).toBe(parent!.id);

  await startDrag();
  await expect(label).toHaveText(`Move under ${grandparent!.title}`);
  await page.mouse.up();
  await expect.poll(readParent).toBe(grandparent!.id);
  await expect(row(page, moving!.id)).toHaveAttribute("aria-level", "3");
  await expect(guide).toHaveCount(0);
});
