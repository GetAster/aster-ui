// Anchored overlays under a strict Content-Security-Policy (`style-src-attr
// 'none'`, as Tauri's nonce-bearing policy behaves): a style attribute is
// blocked, so an overlay positioned through one lands unplaced. Each overlay is
// mounted cold and its used geometry checked on first open, after an update and
// after removal. Run with `playwright test --config playwright.csp.config.ts`.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { NOW } from "./fixtures.ts";

interface Violation {
  directive: string;
  sample: string;
}

declare global {
  interface Window {
    __violations: Violation[];
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__violations = [];
    document.addEventListener("securitypolicyviolation", (e) => {
      window.__violations.push({ directive: e.effectiveDirective, sample: e.sample });
    });
  });
});

const violations = (page: Page) => page.evaluate(() => window.__violations);

/** Overlay geometry is the contract; any blocked style attribute means a library overlay wrote one. */
async function expectNoPlacementViolations(page: Page): Promise<void> {
  const blocked = (await violations(page)).filter((v) => v.directive === "style-src-attr");
  expect(blocked, "style attributes were blocked").toEqual([]);
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Whether `pop` touches `anchor` on one side, within the popover offset, and overlaps it along that side. */
function touching(a: Box, p: Box): boolean {
  const reach = 16;
  const overlapX = p.x < a.x + a.width && p.x + p.width > a.x;
  const overlapY = p.y < a.y + a.height && p.y + p.height > a.y;
  const gapY = p.y >= a.y + a.height - 1 ? p.y - (a.y + a.height) : a.y - (p.y + p.height);
  const gapX = p.x >= a.x + a.width - 1 ? p.x - (a.x + a.width) : a.x - (p.x + p.width);
  return (overlapX && gapY >= -1 && gapY <= reach) || (overlapY && gapX >= -1 && gapX <= reach);
}

async function expectAnchored(anchor: Locator, pop: Locator): Promise<void> {
  await expect(pop).toBeVisible();
  await expect
    .poll(async () => {
      const [a, p] = [await anchor.boundingBox(), await pop.boundingBox()];
      return a && p ? touching(a, p) : false;
    }, { message: "the overlay sits against its anchor, not at its static position" })
    .toBe(true);
  expect(await pop.evaluate((el) => el.matches(":popover-open"))).toBe(true);
}

test("canary: a style attribute is blocked and reported, so the policy and listener are live", async ({ page }) => {
  await page.goto(`/?memory&debug&time=200&now=${NOW}#project/1`);
  await page.evaluate(() => {
    const el = document.createElement("div");
    el.id = "canary";
    el.textContent = "canary";
    document.body.append(el);
    el.setAttribute("style", "color: rgb(255, 0, 0)");
  });
  await expect.poll(async () => (await violations(page)).filter((v) => v.directive === "style-src-attr").length).toBeGreaterThan(0);
  expect(await page.locator("#canary").evaluate((el) => getComputedStyle(el).color)).not.toBe("rgb(255, 0, 0)");
  // CSSOM writes are not attribute text and stay allowed.
  await page.locator("#canary").evaluate((el) => (el as HTMLElement).style.setProperty("color", "rgb(0, 128, 0)"));
  expect(await page.locator("#canary").evaluate((el) => getComputedStyle(el).color)).toBe("rgb(0, 128, 0)");
});

test("a select's list opens against its field, again after reopening, and is gone when closed", async ({ page }) => {
  await page.goto(`/?memory&debug&clients=2000&time=200&now=${NOW}#project/1`);
  const status = page.getByRole("combobox", { name: "Status" });
  const field = page.locator(".aster-field", { has: status });
  const list = page.getByRole("listbox", { name: "Status" });
  await status.click();
  await expectAnchored(field, list);
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await expect(page.locator(":popover-open")).toHaveCount(0);
  await status.click();
  await expectAnchored(field, list);
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await expectNoPlacementViolations(page);
});

test("a picker's list opens against its field, follows a layout shift, and closes", async ({ page }) => {
  await page.goto(`/?memory&debug&time=600&now=${NOW}#project/2`);
  const client = page.getByRole("combobox", { name: "Client" });
  const field = page.locator(".aster-field", { has: client });
  const listbox = page.getByRole("listbox", { name: "Client" });
  // With columns the popover is the listbox's parent.
  const list = page.locator(".aster-picker-list", { has: listbox });
  await expect(client).toBeVisible();
  await client.click();
  await expect(listbox.getByRole("option").first()).toBeVisible();
  await expectAnchored(field, list);
  // The anchor moves; CSS keeps the list attached.
  await field.evaluate((el) => (el.parentElement!.style.paddingTop = "60px"));
  await expectAnchored(field, list);
  await field.evaluate((el) => el.parentElement!.style.removeProperty("padding-top"));
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await expectNoPlacementViolations(page);
});

test("the calendar opens against its date field, reopens in place, and leaves nothing behind", async ({ page }) => {
  await page.goto(`/?memory&debug&clients=2000&time=200&now=${NOW}#project/1`);
  await page.getByRole("tab", { name: /Tasks/ }).click();
  const due = page.getByRole("textbox", { name: "Due" }).first();
  const field = page.locator(".aster-date", { has: due }).first();
  const button = page.getByRole("button", { name: "Choose Due" }).first();
  const dialog = page.getByRole("dialog", { name: "Choose Due" });
  await button.click();
  await expectAnchored(field, dialog);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await button.click();
  await expectAnchored(field, dialog);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expectNoPlacementViolations(page);
});

test("a menu and its submenu open against their anchors, follow the anchor, and are removed on close", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.goto("/playground/composition.html");
  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const anchor = document.createElement("button");
    anchor.id = "menu-anchor";
    anchor.textContent = "Actions";
    anchor.style.cssText = "position:fixed; left:420px; top:120px;";
    const menu = document.createElement("aster-menu");
    menu.id = "probe-menu";
    document.body.append(anchor, menu);
    Object.assign(window, { menuLib: lib });
  });
  const open = () => page.evaluate(() => {
    const el = document.getElementById("probe-menu") as HTMLElement & { openFrom(a: HTMLElement, items: unknown[], label: string): void };
    el.openFrom(document.getElementById("menu-anchor")!, [
      { label: "Rename", run() {} },
      { kind: "submenu", label: "Move to", items: [{ label: "Archive", run() {} }] },
    ], "Actions");
  });
  const anchor = page.locator("#menu-anchor");
  const menu = page.getByRole("menu", { name: "Actions" });
  await open();
  await expectAnchored(anchor, menu);

  const item = page.getByRole("menuitem", { name: "Move to" });
  await item.focus();
  await page.keyboard.press("Enter");
  const sub = page.getByRole("menu", { name: "Move to" });
  await expectAnchored(item, sub);

  // The anchor moves; both levels follow.
  await anchor.evaluate((el) => (el.style.left = "200px"));
  await expectAnchored(anchor, menu);
  await expectAnchored(item, sub);

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.locator("#probe-menu .aster-menu")).toHaveCount(0);
  await open();
  await expectAnchored(anchor, menu);
  await page.keyboard.press("Escape");
  await expect(page.locator("#probe-menu .aster-menu")).toHaveCount(0);
  await expectNoPlacementViolations(page);
});
