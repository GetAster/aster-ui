import { expect, test } from "@playwright/test";
import { open } from "./fixtures.ts";

test.describe("Sidebar orientation", () => {
  test("auto is a column on a desktop and a scrolling row on a phone, and arrow keys follow it", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.goto("/playground/mail.html");
    const nav = page.getByRole("navigation", { name: "Mail folders", exact: true });
    const items = nav.locator(".aster-sidebar-item");
    await expect(items).toHaveCount(3);
    await expect(nav).toHaveAttribute("data-orientation", "vertical");
    await items.nth(0).focus();
    await page.keyboard.press("ArrowRight");
    await expect(items.nth(0)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(items.nth(1)).toBeFocused();

    await page.setViewportSize({ width: 393, height: 851 });
    await expect(nav).toHaveAttribute("data-orientation", "horizontal");
    await items.nth(0).focus();
    await page.keyboard.press("ArrowDown");
    await expect(items.nth(0)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press("End");
    await expect(items.nth(2)).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(items.nth(1)).toBeFocused();
    // The current item is marked by an underline, not the vertical bar.
    const caret = nav.locator(".aster-caret");
    await expect.poll(async () => { const b = (await caret.boundingBox())!; return b.width > 10 && b.height <= 3; }).toBe(true);
  });

  test("the current item of a row that overflows scrolls into view, with 44px touch targets", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 393, height: 851 }, hasTouch: true });
    const page = await context.newPage();
    await page.goto("/?memory#showcase");
    const nav = page.getByRole("navigation", { name: "Showcase categories", exact: true });
    const items = nav.locator(".aster-sidebar-item");
    await expect(nav).toHaveAttribute("data-orientation", "horizontal");
    const row = nav.locator("aster-caret-group");
    expect(await row.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
    for (const item of await items.all()) expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    await expect(items.last()).not.toBeInViewport({ ratio: 0.99 });
    await page.locator("aster-sidebar", { has: nav }).evaluate(bar0 => {
      const bar = bar0 as HTMLElement & { items: { id: string }[]; value: string };
      bar.value = bar.items[bar.items.length - 1]!.id;
    });
    await expect(items.last()).toBeInViewport({ ratio: 0.99 });
    await context.close();
  });
});

test("TileGrid square shape draws square tiles and contentAction omits the Content action", async ({ page }) => {
  await page.goto("/playground/tiles.html");
  const grid = page.locator("#files .aster-tile-grid");
  await expect(grid).toHaveAttribute("data-shape", "square");
  const box = (await grid.locator(".aster-tile").first().boundingBox())!;
  expect(Math.abs(box.width - box.height)).toBeLessThan(2);

  await page.goto("/playground/collection-demo.html?view=tiles");
  await expect(page.locator("aster-tile-grid .aster-tile").first()).toBeAttached();
  await expect(page.locator("aster-tile-grid .aster-tile-actions button").first()).toBeAttached();
  await expect(page.locator('aster-tile-grid .aster-tile-actions button[aria-label^="View content of "]')).toHaveCount(0);
});

test("a composite child placed with fill takes the height of the list column", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto("/playground/mail.html");
  const list = page.locator(".mail-list");
  const grid = list.locator("aster-grid");
  await expect(grid).toBeVisible();
  await expect(list.locator("> .aster-composite-child")).toHaveAttribute("data-fill", "");
  const l = (await list.boundingBox())!, g = (await grid.boundingBox())!;
  expect(g.height).toBeGreaterThan(l.height * 0.7);
  expect(g.y + g.height).toBeLessThanOrEqual(l.y + l.height + 1);
  // The height settles: nothing feeds back into it.
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.waitForTimeout(300);
  const settled = (await grid.boundingBox())!.height;
  await page.waitForTimeout(300);
  expect((await grid.boundingBox())!.height).toBe(settled);
});

test("a wrapped ledger drops the divider of the figure that starts the second row", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const figures = page.locator(".ledger .aster-figure");
  expect(await figures.count()).toBeGreaterThan(2);
  const lefts = await figures.evaluateAll(els => els.map(el => el.querySelector("dt")!.getBoundingClientRect().left));
  const tops = await figures.evaluateAll(els => els.map(el => Math.round(el.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBeGreaterThan(1);
  const start = Math.min(...lefts);
  tops.forEach((top, index) => {
    if (tops.indexOf(top) === index) expect(Math.abs(lefts[index]! - start)).toBeLessThan(1);
    else expect(lefts[index]! - start).toBeGreaterThan(20);
  });
});
