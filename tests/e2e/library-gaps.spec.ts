// Library features the showcase used to work around: a stacked button, the
// monospace token, 44px touch targets for fields and their options, print
// rules, and a tile button whose width holds across Select and Deselect.
import { expect, test, pageUrl } from "./cdp.ts";

test("a stacked button draws its label under its icon and is a 44px target", async ({ page }) => {
  await page.goto(pageUrl("/playground/composition.html"));
  const result = await page.evaluate(async () => {
    await import("/lib/aster-ui.js" as string);
    const host = document.createElement("div");
    host.innerHTML = '<aster-button id="s"></aster-button><aster-button id="i"></aster-button>';
    document.body.append(host);
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 16 16");
    icon.innerHTML = '<circle cx="8" cy="8" r="6"/>';
    for (const id of ["s", "i"]) {
      const b = host.querySelector<HTMLElement & Record<string, unknown>>(`#${id}`)!;
      b.label = "Theme";
      b.tone = "quiet";
      b.layout = id === "s" ? "stacked" : "inline";
      b.icon = icon.cloneNode(true);
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const geometry = (id: string) => {
      const b = host.querySelector(`#${id} button`)!;
      const s = b.querySelector("svg")!.getBoundingClientRect();
      const l = b.querySelector(".aster-label-swap")!.getBoundingClientRect();
      return { h: b.getBoundingClientRect().height, iconBottom: s.bottom, labelTop: l.top, iconRight: s.right, labelLeft: l.left };
    };
    let message = "";
    try {
      (host.querySelector("#s") as unknown as { layout: string }).layout = "sideways";
    } catch (e) {
      message = (e as Error).message;
    }
    return { stacked: geometry("s"), inline: geometry("i"), message };
  });
  expect(result.stacked.labelTop).toBeGreaterThanOrEqual(result.stacked.iconBottom - 0.5);
  expect(result.stacked.h).toBeGreaterThanOrEqual(44);
  expect(result.inline.labelLeft).toBeGreaterThanOrEqual(result.inline.iconRight - 0.5);
  expect(result.inline.h).toBeLessThan(44);
  expect(result.message).toContain("layout");
});

test("--aster-font-mono is a monospace stack in both themes", async ({ page }) => {
  await page.goto(pageUrl("/playground/composition.html"));
  for (const identity of ["lamplight", "harbour"]) {
    const family = await page.evaluate((id) => {
      document.documentElement.dataset.identity = id;
      return getComputedStyle(document.documentElement).getPropertyValue("--aster-font-mono");
    }, identity);
    expect(family).toMatch(/monospace/);
  }
});

test("a tile's Select and Deselect button keeps one width", async ({ page }) => {
  await page.goto("/playground/tiles.html?debug");
  const fleet = page.getByRole("grid", { name: "Device fleet" });
  await page.getByRole("button", { name: "Load large collection", exact: true }).click();
  const tile = fleet.getByRole("gridcell", { name: "Device 000001", exact: true });
  await expect(tile).toBeVisible();
  const select = tile.getByRole("button", { name: "Select Device 000001", exact: true });
  const before = (await select.boundingBox())!.width;
  await tile.click();
  const deselect = tile.getByRole("button", { name: "Deselect Device 000001", exact: true });
  await expect(deselect).toBeAttached();
  expect((await deselect.boundingBox())!.width).toBeCloseTo(before, 1);
});

test("print drops the tab strip and the list editor's controls but keeps the rows", async ({ page }) => {
  await page.goto(pageUrl("/playground/finance.html"));
  const strip = page.locator(".aster-tabs-strip").first();
  await expect(strip).toBeVisible();
  const controls = page.locator("aster-list-editor :is(.aster-list-edit-handle, .aster-list-edit-actions, .aster-list-edit-add)");
  await expect(controls.first()).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(strip).toBeHidden();
  for (const control of await controls.all()) await expect(control).toBeHidden();
  await expect(page.locator(".aster-list-edit-row").first()).toBeVisible();
});

test.describe("touch", () => {
  test.use({ hasTouch: true });
  test("a field and the options of its list reach 44px", async ({ page }) => {
    await page.goto(pageUrl("/playground/foundations.html"));
    test.skip(!(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)), "this engine does not emulate a coarse pointer");
    const choice = page.locator("aster-choice").first();
    await expect(choice).toBeVisible();
    expect((await choice.locator(".aster-field").first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await choice.locator("[role=combobox]").first().click();
    const option = page.locator(".aster-picker-list:popover-open .aster-option").first();
    await expect(option).toBeVisible();
    expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
});
