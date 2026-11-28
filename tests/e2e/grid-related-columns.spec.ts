import type { Locator, Page } from "@playwright/test";
import { test, expect, pageUrl } from "./cdp.ts";

async function openColumns(page: Page) {
  await page.goto(pageUrl("/playground/formatting.html"));
  const grid = page.locator("aster-grid");
  await expect(grid.locator(".compact-person")).toHaveText("Ada Exampleada@example.com");
  await grid.getByRole("button", { name: "Columns", exact: true }).click();
  const tree = grid.locator(".aster-grid-columns-panel").getByRole("tree", { name: "Columns" });
  return { grid, tree };
}
const item = (tree: Locator, path: string) => tree.locator(`[role="treeitem"][data-path="${path}"]`);
const paths = (tree: Locator) => tree.getByRole("treeitem").evaluateAll(rows => rows.map(row => (row as HTMLElement).dataset.path));
const headers = (grid: Locator) => grid.getByRole("columnheader").evaluateAll(cells => cells.map(cell => cell.getAttribute("aria-label") ?? cell.textContent!.trim()));
/** Makes a row the tree's active item by keyboard, from wherever it is. */
async function activate(page: Page, tree: Locator, path: string) {
  await tree.focus();
  const ids = await tree.getByRole("treeitem").evaluateAll(rows => rows.map(row => row.id));
  const id = (await item(tree, path).getAttribute("id"))!;
  const from = ids.indexOf((await tree.getAttribute("aria-activedescendant")) ?? ids[0]!);
  const to = ids.indexOf(id);
  for (let i = 0; i < Math.abs(to - from); i++) await page.keyboard.press(to > from ? "ArrowDown" : "ArrowUp");
  await expect(tree).toHaveAttribute("aria-activedescendant", id);
}

test("a ticked related field stays under its relationship and is ordered there", async ({ page }) => {
  const { grid, tree } = await openColumns(page);
  const author = item(tree, "author");
  await expect(author).toHaveAttribute("aria-expanded", "false");
  await activate(page, tree, "author");
  await page.keyboard.press("ArrowRight");
  await expect(author).toHaveAttribute("aria-expanded", "true");
  const natural = await paths(tree);
  await activate(page, tree, "author_ref/email");
  await page.keyboard.press("Space");
  const email = item(tree, "author_ref/email");
  await expect(email).toHaveAttribute("aria-checked", "true");
  await expect(email).toHaveAttribute("aria-level", "2");
  await expect(tree).toHaveAttribute("aria-activedescendant", (await email.getAttribute("id"))!);
  await expect(tree.getByRole("treeitem", { name: "Author › email" })).toHaveCount(1);
  expect(await paths(tree)).toEqual(natural);
  await expect(grid.getByRole("columnheader", { name: "Author › email" })).toBeVisible();

  await activate(page, tree, "author_ref/company");
  await page.keyboard.press("Space");
  expect(await paths(tree)).toEqual(natural);
  expect((await headers(grid)).slice(0, 5)).toEqual(["Commit", "Author", "Author › email", "Author › company", "Subject"]);
  // Alt+Up swaps company with the ticked field before it: their places and their columns.
  await page.keyboard.press("Alt+ArrowUp");
  const swapped = natural.map(path => path === "author_ref/email" ? "author_ref/company" : path === "author_ref/company" ? "author_ref/email" : path);
  await expect.poll(() => paths(tree)).toEqual(swapped);
  expect((await headers(grid)).slice(0, 5)).toEqual(["Commit", "Author", "Author › company", "Author › email", "Subject"]);

  // A top-level move carries the relationship's columns with it.
  await activate(page, tree, "author");
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(() => headers(grid).then(all => all.slice(0, 5))).toEqual(["Author", "Author › company", "Author › email", "Commit", "Subject"]);
  await expect(tree).toHaveAttribute("aria-activedescendant", (await author.getAttribute("id"))!);

  await page.keyboard.press("ArrowLeft");
  await expect(author).toHaveAttribute("aria-expanded", "false");
  await expect(author).toHaveAttribute("aria-label", "Author, 2 selected");
  await expect(item(tree, "author_ref/email")).toHaveCount(0);
  await expect(grid.getByRole("columnheader", { name: "Author › email" })).toBeVisible();
});

test("an expanded relationship holds its fields in a group, as the treeview pattern requires", async ({ page }) => {
  const { tree } = await openColumns(page);
  const author = item(tree, "author");
  await author.locator(":scope > .aster-field-selection-row .aster-field-selection-expand").click();
  await expect(author.locator(':scope > [role="group"] > [role="treeitem"][data-path="author_ref/email"]')).toHaveCount(1);
  await expect(tree.locator(':scope > [role="treeitem"][data-path="author_ref/email"]')).toHaveCount(0);
  await expect(tree.getByRole("treeitem", { name: "Author", exact: true }).getByRole("group").getByRole("treeitem", { name: "Author › email" })).toHaveCount(1);
});

test("related columns are read-only in the grid", async ({ page }) => {
  const { grid, tree } = await openColumns(page);
  await item(tree, "author").locator(":scope > .aster-field-selection-row .aster-field-selection-expand").click();
  await item(tree, "author_ref/email").locator(":scope > .aster-field-selection-row label").click();
  await page.keyboard.press("Escape");
  await expect(grid.locator('.aster-grid-row[data-index="0"]')).toContainText("ada@example.com");
  await grid.evaluate(element => {
    const editable = element as HTMLElement & { editable: boolean; features: unknown };
    editable.editable = true;
    editable.features = [{ kind: "edit", mode: "cell" }];
  });
  const order = await headers(grid);
  const first = grid.locator('.aster-grid-row[data-index="0"]');
  await first.locator(`[data-col="${order.indexOf("Author › email")}"]`).dblclick();
  await expect(first).not.toHaveAttribute("data-editing");
  await first.locator(`[data-col="${order.indexOf("Subject")}"]`).dblclick();
  await expect(first).toHaveAttribute("data-editing");
  await first.locator("input").press("Escape");
});

for (const input of ["pointer", "keyboard"] as const) {
  test(`related choices keep their own checked state when selected by ${input}`, async ({ page }) => {
    const { grid, tree } = await openColumns(page);
    await item(tree, "author").locator(":scope > .aster-field-selection-row .aster-field-selection-expand").click();
    const choose = async (path: string) => {
      if (input === "pointer") await item(tree, path).locator(":scope > .aster-field-selection-row label").click();
      else { await activate(page, tree, path); await page.keyboard.press("Space"); }
    };
    await choose("author_ref/company");
    await expect(item(tree, "author_ref/company")).toHaveAttribute("aria-checked", "true");
    await expect(item(tree, "author_ref/email")).toHaveAttribute("aria-checked", "false");
    await choose("author_ref/email");
    await expect(item(tree, "author_ref/email")).toHaveAttribute("aria-checked", "true");
    await expect(item(tree, "author_ref/company")).toHaveAttribute("aria-checked", "true");
    await expect(tree.locator('[role="treeitem"][aria-checked="true"][aria-level="2"]')).toHaveCount(2);
    await choose("author_ref/company");
    await expect(item(tree, "author_ref/company")).toHaveAttribute("aria-checked", "false");
    await expect(grid.getByRole("columnheader", { name: "Author › company" })).toHaveCount(0);
    await expect(grid.getByRole("columnheader", { name: "Author › email" })).toBeVisible();
  });
}

test("the grab handle leads each ticked row and a drag reorders within the relationship", async ({ page }) => {
  const { grid, tree } = await openColumns(page);
  await item(tree, "author").locator(":scope > .aster-field-selection-row .aster-field-selection-expand").click();
  await item(tree, "author_ref/email").locator(":scope > .aster-field-selection-row label").click();
  await item(tree, "author_ref/company").locator(":scope > .aster-field-selection-row label").click();
  const handle = item(tree, "author_ref/company").locator(":scope > .aster-field-selection-row .aster-field-selection-handle");
  const box = await handle.boundingBox();
  const label = await item(tree, "author_ref/company").locator(":scope > .aster-field-selection-row label").boundingBox();
  expect(box!.x).toBeLessThan(label!.x);
  await expect(item(tree, "author_ref/id").locator(":scope > .aster-field-selection-row .aster-field-selection-handle")).toHaveCount(0);
  const target = await item(tree, "author_ref/email").locator(":scope > .aster-field-selection-row").boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width / 2, target!.y + 4, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => headers(grid).then(all => all.slice(1, 4))).toEqual(["Author", "Author › company", "Author › email"]);
});

test("discovery hides unsupported collections and explicit branches while retaining authored columns", async ({ page }) => {
  const { grid, tree } = await openColumns(page);
  await item(tree, "author").locator(":scope > .aster-field-selection-row .aster-field-selection-expand").click();
  await expect(tree.getByText("Reports", { exact: true })).toHaveCount(0);
  await expect(tree.getByText("To many", { exact: true })).toHaveCount(0);
  await expect(item(tree, "author_ref/identity_ref")).toBeVisible();
  await item(tree, "author_ref/company").locator(":scope > .aster-field-selection-row label").click();
  await grid.evaluate(element => {
    (element as HTMLElement & { policy: unknown }).policy = { fields: { "author_ref/identity_ref": { discoverable: false } } };
  });
  await expect(item(tree, "author_ref/identity_ref")).toHaveCount(0);
  await expect(item(tree, "author_ref/email")).toBeVisible();
  await grid.evaluate(element => {
    (element as HTMLElement & { policy: unknown }).policy = { fields: { author_ref: { discoverable: false } } };
  });
  // The relationship is no longer offered; its chosen column stays, listed at the top level with its breadcrumb.
  await expect(item(tree, "author").locator(":scope > .aster-field-selection-row .aster-field-selection-expand")).toHaveCount(0);
  await expect(item(tree, "author_ref/company")).toHaveAttribute("aria-checked", "true");
  await expect(item(tree, "author_ref/company")).toHaveAttribute("aria-level", "1");
  await expect(item(tree, "author_ref/email")).toHaveCount(0);
});

test("ticking one column leaves the stored visibility of others alone, even under a temporary policy", async ({ page }) => {
  const { grid, tree } = await openColumns(page);
  await grid.evaluate(element => {
    const g = element as HTMLElement & { view: { columns: { field: string; hidden?: boolean }[] }; policy: unknown };
    g.view = { ...g.view, columns: g.view.columns.map(column => column.field === "author" ? { ...column, hidden: true } : column) };
    g.policy = { fields: { author: { hideable: false } } };
  });
  await expect(item(tree, "author")).toHaveAttribute("aria-checked", "true");
  await item(tree, "subject").locator(":scope > .aster-field-selection-row label").click();
  await expect(item(tree, "subject")).toHaveAttribute("aria-checked", "false");
  const stored = await grid.evaluate(element => {
    const g = element as HTMLElement & { view: { columns: { field: string; hidden?: boolean }[] }; policy: unknown };
    g.policy = {};
    return g.view.columns.map(column => `${column.field}${column.hidden ? " hidden" : ""}`);
  });
  expect(stored).toContain("author hidden");
  expect(stored).toContain("subject hidden");
  await expect(item(tree, "author")).toHaveAttribute("aria-checked", "false");
});

test("Grid discovery policy validates boolean and path allowlists as plain composition data", async ({ page }) => {
  await page.goto(pageUrl("/playground/formatting.html"));
  const result = await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const authoring = lib.defineCompositeRegistry({ models: { empty: lib.defineCompositeModel({ inputs: {}, exports: {}, create: () => ({ values: {} }) }) }, components: lib.asterComponents });
    const diagnostics = (policy: object) => authoring.diagnostics({ version: 1, name: "Discovery", model: { type: "empty" }, children: { grid: { type: "Grid", props: { policy } } }, layout: { child: "grid" } });
    return {
      valid: [diagnostics({ discoverable: false }), diagnostics({ discoverable: ["owner", "owner/name"] }), diagnostics({ fields: { "owner/identity": { discoverable: false } } })],
      invalid: [diagnostics({ discoverable: "owner" }), diagnostics({ fields: { owner: { discoverable: 1 } } })],
    };
  });
  for (const diagnostics of result.valid) expect(diagnostics).toEqual([]);
  for (const diagnostics of result.invalid) expect(diagnostics).toHaveLength(1);
});

test("a tree grid reads the related columns it shows", async ({ page }) => {
  await page.goto("/?memory&debug#tasks");
  const grid = page.locator("aster-grid.tasks-grid");
  await expect(grid.locator(".aster-grid-row[data-key]").first()).toBeVisible();
  await grid.getByRole("button", { name: "Columns", exact: true }).click();
  const tree = grid.locator(".aster-grid-columns-panel").getByRole("tree", { name: "Columns" });
  await item(tree, "projectId").locator(":scope > .aster-field-selection-row .aster-field-selection-expand").click();
  await item(tree, "project/state").locator(":scope > .aster-field-selection-row label").click();
  await page.keyboard.press("Escape");
  const order = await headers(grid);
  const state = order.findIndex(header => header.includes("›") && header.includes("State"));
  expect(state).toBeGreaterThan(0);
  const first = grid.locator(".aster-grid-row[data-key]").first();
  await expect(first.locator(`[aria-colindex="${state + 1}"]`)).not.toHaveText("");
});
