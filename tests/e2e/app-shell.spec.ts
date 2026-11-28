import { expect, test, type Page } from "@playwright/test";

const shellBox = (page: Page) => page.locator(".app-shell").evaluate((el) => {
  const r = el.getBoundingClientRect();
  const root = document.documentElement;
  return { x: Math.round(r.x), y: Math.round(r.y), right: Math.round(innerWidth - r.right), bottom: Math.round(innerHeight - r.bottom),
    pageScrolls: root.scrollHeight > root.clientHeight || root.scrollWidth > root.clientWidth };
});

test.describe("on a desktop browser tab", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the automatic shell is a window inset on the page, and only its content scrolls", async ({ page }) => {
    await page.goto("/playground/app-shell.html");
    await expect(page.locator("aster-tile-grid")).toBeVisible();
    expect(await shellBox(page)).toEqual({ x: 28, y: 18, right: 28, bottom: 18, pageScrolls: false });

    const heading = page.getByRole("heading", { name: "My devices" });
    const top = (await heading.boundingBox())!.y;
    const scroller = page.locator(".content");
    await scroller.evaluate((el) => { el.scrollTop = 400; });
    expect(await scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect((await heading.boundingBox())!.y).toBe(top);
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  test("the list view's grid fills the frame and scrolls itself", async ({ page }) => {
    await page.goto("/playground/app-shell.html?view=list");
    const grid = page.locator("aster-grid");
    await expect(grid.getByRole("grid")).toBeVisible();
    const gridBottom = await grid.evaluate((el) => el.getBoundingClientRect().bottom);
    const frameBottom = await page.locator(".app-shell").evaluate((el) => el.getBoundingClientRect().bottom);
    expect(frameBottom - gridBottom).toBeGreaterThanOrEqual(0);
    expect(frameBottom - gridBottom).toBeLessThanOrEqual(24);
    expect((await shellBox(page)).pageScrolls).toBe(false);
  });

  test("the plain shell fills the viewport", async ({ page }) => {
    await page.goto("/playground/app-shell.html?shell=plain");
    await expect(page.locator("aster-tile-grid")).toBeVisible();
    expect(await shellBox(page)).toEqual({ x: 0, y: 0, right: 0, bottom: 0, pageScrolls: false });
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });
  test.skip(({ browserName }) => browserName === "firefox", "Firefox has no mobile emulation");

  test("the automatic shell is plain", async ({ page }) => {
    await page.goto("/playground/app-shell.html");
    await expect(page.locator("aster-tile-grid")).toBeVisible();
    expect(await shellBox(page)).toEqual({ x: 0, y: 0, right: 0, bottom: 0, pageScrolls: false });
  });
});

test.describe("in a small desktop window", () => {
  test.use({ viewport: { width: 800, height: 700 } });

  test("the automatic shell is plain", async ({ page }) => {
    await page.goto("/playground/app-shell.html");
    await expect(page.locator("aster-tile-grid")).toBeVisible();
    expect((await shellBox(page)).x).toBe(0);
  });
});
