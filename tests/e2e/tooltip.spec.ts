// The tooltip, and the library hints that use it: a button's reason, a column hint, a status reason.
import type { Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

async function lab(page: Page, markup: string): Promise<void> {
  await page.goto("/playground/composition.html");
  await page.evaluate(async (markup) => {
    await import("/lib/aster-ui.js" as string);
    const host = document.createElement("div");
    host.id = "lab";
    host.style.cssText = "padding: 80px 40px; display: flex; gap: 24px; align-items: center;";
    host.innerHTML = markup;
    document.body.append(host);
    (window as any).clicks = 0;
    host.querySelectorAll("button").forEach(b => b.addEventListener("click", () => (window as any).clicks++));
  }, markup);
}

const tip = (page: Page, id: string) => page.locator(`#${id}`).locator("xpath=..").locator(".aster-tooltip");

test("hover shows the hint after a delay, the hint can be hovered, and leaving hides it", async ({ page }) => {
  await lab(page, `<aster-tooltip id="t1"><button id="save">Save</button></aster-tooltip>`);
  await page.evaluate(() => Object.assign(document.querySelector("#lab aster-tooltip")!, { text: "Saves a draft; nothing is sent" }));
  const save = page.locator("#save");
  await expect(save).toHaveAccessibleDescription("Saves a draft; nothing is sent");
  await expect(tip(page, "save")).toBeHidden();
  await save.hover();
  await expect(tip(page, "save")).toBeVisible();
  await expect(tip(page, "save")).toHaveRole("tooltip");
  // Placed above the trigger by anchor positioning.
  const [t, b] = [await tip(page, "save").boundingBox(), await save.boundingBox()];
  expect(t!.y + t!.height).toBeLessThanOrEqual(b!.y + 1);
  await tip(page, "save").hover();
  await page.waitForTimeout(300);
  await expect(tip(page, "save")).toBeVisible();
  await page.mouse.move(5, 5);
  await expect(tip(page, "save")).toBeHidden();
  // A press on the hint does not reach the trigger's host.
  await save.hover();
  await expect(tip(page, "save")).toBeVisible();
  await tip(page, "save").click();
  expect(await page.evaluate(() => (window as any).clicks)).toBe(0);
});

test("keyboard focus shows the hint at once; Escape and blur hide it; Escape closes the hint before a dialog", async ({ page }) => {
  await lab(page, `<button id="before">Before</button><aster-tooltip><button id="save">Save</button></aster-tooltip><button id="after">After</button>`);
  await page.evaluate(() => Object.assign(document.querySelector("#lab aster-tooltip")!, { text: "Saves a draft" }));
  await page.locator("#before").focus();
  await page.keyboard.press("Tab");
  await expect(page.locator("#save")).toBeFocused();
  await expect(tip(page, "save")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tip(page, "save")).toBeHidden();
  await expect(page.locator("#save")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(tip(page, "save")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(tip(page, "save")).toBeHidden();

  // Inside an open dialog the first Escape closes only the hint.
  await page.evaluate(() => {
    const dialog = document.createElement("dialog");
    dialog.id = "lab-dialog";
    dialog.innerHTML = `<aster-tooltip><button id="inner">Inner</button></aster-tooltip>`;
    document.body.append(dialog);
    Object.assign(dialog.querySelector("aster-tooltip")!, { text: "Inside the dialog" });
    dialog.showModal();
  });
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(page.locator("#inner")).toBeFocused();
  await expect(tip(page, "inner")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tip(page, "inner")).toBeHidden();
  await expect(page.locator("#lab-dialog")).toHaveJSProperty("open", true);
});

test("one hint at a time, and a neighbour shows at once after one closes", async ({ page }) => {
  await lab(page, `<aster-tooltip><button id="a">A</button></aster-tooltip><aster-tooltip><button id="b">B</button></aster-tooltip>`);
  await page.evaluate(() => document.querySelectorAll("#lab aster-tooltip").forEach((t, i) => Object.assign(t, { text: `Hint ${i}`, delayMs: 1500 })));
  await page.evaluate(() => (document.querySelectorAll("#lab aster-tooltip")[0] as any).show());
  await expect(tip(page, "a")).toBeVisible();
  await page.evaluate(() => (document.querySelectorAll("#lab aster-tooltip")[1] as any).show());
  await expect(tip(page, "a")).toBeHidden();
  await expect(tip(page, "b")).toBeVisible();
  // Within the group delay the next one skips its 1.5 s delay.
  await page.evaluate(() => (document.querySelectorAll("#lab aster-tooltip")[1] as any).hide());
  await page.locator("#a").hover();
  await expect(tip(page, "a")).toBeVisible({ timeout: 700 });
});

test("a non-interactive trigger takes focus only with focusable; disabled and empty hints describe nothing", async ({ page }) => {
  await lab(page, `<aster-tooltip id="plain"><span id="code">GL-4100</span></aster-tooltip><aster-tooltip id="off"><button id="off-button">Off</button></aster-tooltip>`);
  await page.evaluate(() => {
    Object.assign(document.querySelector("#plain")!, { text: "General ledger: operating costs" });
    Object.assign(document.querySelector("#off")!, { text: "Never shown", disabled: true });
  });
  await expect(page.locator("#code")).not.toHaveAttribute("tabindex");
  await page.evaluate(() => Object.assign(document.querySelector("#plain")!, { focusable: true }));
  await expect(page.locator("#code")).toHaveAttribute("tabindex", "0");
  await page.locator("#code").focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(tip(page, "code")).toBeVisible();
  await page.evaluate(() => Object.assign(document.querySelector("#plain")!, { text: "" }));
  await expect(page.locator("#code")).not.toHaveAttribute("tabindex");
  await expect(page.locator("#code")).not.toHaveAttribute("aria-describedby");
  await expect(page.locator("#off-button")).not.toHaveAttribute("aria-describedby");
  await page.locator("#off-button").hover();
  await page.waitForTimeout(600);
  await expect(tip(page, "off-button")).toBeHidden();
  const errors = await page.evaluate(() => {
    const t = document.querySelector("#plain") as any;
    return ["placement", "delayMs"].map(name => { try { t[name] = name === "placement" ? "left" : -1; return "accepted"; } catch (e) { return (e as Error).name; } });
  });
  expect(errors).toEqual(["TypeError", "TypeError"]);
});

test.describe("touch", () => {
  test.use({ hasTouch: true });
  test("a tap activates the trigger, a long press shows the hint, and a tap elsewhere hides it", async ({ page }) => {
    await lab(page, `<aster-tooltip><button id="save">Save</button></aster-tooltip><p id="away">Elsewhere</p>`);
    await page.evaluate(() => Object.assign(document.querySelector("#lab aster-tooltip")!, { text: "Saves a draft" }));
    await page.locator("#save").tap();
    expect(await page.evaluate(() => (window as any).clicks)).toBe(1);
    await page.waitForTimeout(700);
    await expect(tip(page, "save")).toBeHidden();
    await page.locator("#save").dispatchEvent("pointerdown", { pointerType: "touch", isPrimary: true });
    await expect(tip(page, "save")).toBeVisible();
    await page.locator("#away").tap();
    await expect(tip(page, "save")).toBeHidden();
  });
});

test("a button's reason is its tooltip and description, not a native title", async ({ page }) => {
  await page.goto("/playground/composition.html");
  await page.evaluate(async () => {
    await import("/lib/aster-ui.js" as string);
    const post = Object.assign(document.createElement("aster-button"), { label: "Post entry", reason: "Fix the lines marked first." });
    const copy = Object.assign(document.createElement("aster-button"), { label: "Copy", labelled: false, icon: document.createElement("span") });
    document.body.append(post, copy);
  });
  const post = page.getByRole("button", { name: "Post entry" });
  await expect(post).toHaveAttribute("aria-disabled", "true");
  await expect(post).not.toHaveAttribute("title");
  await expect(post).toHaveAccessibleDescription("Fix the lines marked first.");
  await post.hover();
  await expect(page.getByRole("tooltip", { name: "Fix the lines marked first." })).toBeVisible();
  // An icon button keeps the native title, which only repeats its name.
  await expect(page.getByRole("button", { name: "Copy" })).toHaveAttribute("title", "Copy");
});

test("a column hint is the header's tooltip, over the sort and move instructions", async ({ page }) => {
  await page.goto("/playground/composition.html");
  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const mockLib = await import("/lib/aster-ui-mock.js" as string);
    const metadata = { $Version: "4.01", $EntityContainer: "Test.Container", Test: {
      Line: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, name: {}, variance: { $Type: "Edm.Int32" } },
      Container: { $Kind: "EntityContainer", Lines: { $Collection: true, $Type: "Test.Line" } },
    } };
    const mock = await mockLib.createMockService({ metadata, data: { Lines: [{ id: 1, name: "Rent", variance: 4 }] }, wasm: new URL("/lib/odata_mock.wasm", location.href) });
    const ctx = await lib.DataContext.connect(mock.transport);
    const grid = document.createElement("aster-grid") as HTMLElement & Record<string, unknown>;
    grid.id = "lines";
    Object.assign(grid, { ctx, set: "Lines", label: "Lines", view: lib.defaultView(ctx.schema.set("Lines").type),
      presentation: { columns: { variance: { hint: "Actual less budget, in thousands" } } } });
    grid.style.cssText = "display:block; height:200px; width:600px; margin-top: 80px;";
    document.body.append(grid);
  });
  const header = page.locator('#lines .aster-grid-header[data-field="variance"] .aster-grid-sort');
  await expect(header).not.toHaveAttribute("title");
  await expect(header).toHaveAccessibleDescription(/^Actual less budget, in thousands.*Sort by/);
  await header.hover();
  const hint = page.getByRole("tooltip");
  await expect(hint).toBeVisible();
  await expect(hint).toContainText("Actual less budget, in thousands");
  await hint.click();
  await expect(page.locator('#lines .aster-grid-header[data-field="variance"]')).not.toHaveAttribute("aria-sort");
  // Without a hint the header keeps its native title.
  await expect(page.locator('#lines .aster-grid-header[data-field="name"] .aster-grid-sort')).toHaveAttribute("title", /Sort by/);
});

test("a status reason shows as the icon's tooltip on keyboard focus", async ({ page }) => {
  await page.goto("/playground/control-states.html");
  await expect(page.locator("#statuses")).toHaveAttribute("data-ready", "true");
  await page.locator("#status-reasons .aster-status-icon").first().focus();
  await expect(page.getByRole("tooltip", { name: "Payment is 12 days past due" })).toBeVisible();
});

for (const theme of ["lamplight", "harbour"]) for (const scheme of ["light", "dark"]) {
  test(`${theme} ${scheme} tooltip`, async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 400 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/playground/control-states.html?theme=${theme}&scheme=${scheme}`);
    await expect(page.locator("#statuses")).toHaveAttribute("data-ready", "true");
    await page.evaluate(() => document.fonts.ready);
    const icon = page.locator("#status-reasons .aster-status-icon").first();
    await icon.focus();
    const hint = page.getByRole("tooltip", { name: "Payment is 12 days past due" });
    await expect(hint).toBeVisible();
    const [a, b] = [await icon.boundingBox(), await hint.boundingBox()];
    const clip = { x: 0, y: Math.min(a!.y, b!.y) - 8, width: 360, height: a!.y + a!.height - Math.min(a!.y, b!.y) + 16 };
    await expect(page).toHaveScreenshot(`tooltip-${theme}-${scheme}.png`, { clip, animations: "disabled", caret: "hide", maxDiffPixels: 20 });
    expect((await new AxeBuilder({ page }).include("#statuses").analyze()).violations).toEqual([]);
    await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
    await expect(hint).toHaveCSS("border-top-width", "1px");
  });
}

test("a trigger added or replaced later is bound, and the one it replaced is released", async ({ page }) => {
  await lab(page, ``);
  await page.evaluate(() => {
    const t = Object.assign(document.createElement("aster-tooltip"), { text: "Late hint" });
    document.querySelector("#lab")!.append(t);
    const b = document.createElement("button"); b.id = "late"; b.textContent = "Late";
    t.append(b);
  });
  await expect(page.locator("#late")).toHaveAccessibleDescription("Late hint");
  await page.evaluate(() => (document.querySelector("#lab aster-tooltip") as any).show());
  await expect(page.getByRole("tooltip", { name: "Late hint" })).toBeVisible();
  await page.evaluate(() => {
    const next = document.createElement("button"); next.id = "next"; next.textContent = "Next";
    const late = document.querySelector("#late")!;
    (window as any).old = late;
    late.replaceWith(next);
  });
  await expect(page.getByRole("tooltip", { name: "Late hint" })).toBeHidden();
  await expect(page.locator("#next")).toHaveAccessibleDescription("Late hint");
  expect(await page.evaluate(() => (window as any).old.hasAttribute("aria-describedby"))).toBe(false);
});

test("a long press shows the hint without activating the trigger; a short tap still activates it", async ({ page }) => {
  await lab(page, `<aster-tooltip><button id="save">Save</button></aster-tooltip>`);
  await page.evaluate(() => Object.assign(document.querySelector("#lab aster-tooltip")!, { text: "Saves a draft" }));
  const save = page.locator("#save");
  const touch = { pointerType: "touch", isPrimary: true, pointerId: 7 };
  await save.dispatchEvent("pointerdown", touch);
  await page.waitForTimeout(650);
  await expect(page.getByRole("tooltip", { name: "Saves a draft" })).toBeVisible();
  await save.dispatchEvent("pointerup", touch);
  await save.dispatchEvent("click", { detail: 1 });
  expect(await page.evaluate(() => (window as any).clicks)).toBe(0);
  await save.dispatchEvent("pointerdown", touch);
  await save.dispatchEvent("pointerup", touch);
  await save.dispatchEvent("click", { detail: 1 });
  expect(await page.evaluate(() => (window as any).clicks)).toBe(1);
});

test("Escape in an unrelated modal closes that modal, not only a hint behind it", async ({ page }) => {
  await lab(page, `<aster-tooltip><button id="save">Save</button></aster-tooltip><dialog id="other"><button id="inside">Inside</button></dialog>`);
  await page.evaluate(() => {
    const t = Object.assign(document.querySelector("#lab aster-tooltip")!, { text: "Saves a draft" }) as any;
    t.show();
  });
  await expect(page.getByRole("tooltip", { name: "Saves a draft" })).toBeVisible();
  await page.evaluate(() => (document.querySelector("#other") as HTMLDialogElement).showModal());
  await page.locator("#inside").focus();
  await page.keyboard.press("Escape");
  await expect(page.locator("#other")).toHaveJSProperty("open", false);
});

test("moving straight from one hint to a neighbour does not wait the full delay", async ({ page }) => {
  await lab(page, `<aster-tooltip><button id="a">A</button></aster-tooltip><aster-tooltip><button id="b">B</button></aster-tooltip>`);
  await page.evaluate(() => {
    const [a, b] = document.querySelectorAll("#lab aster-tooltip") as unknown as any[];
    Object.assign(a, { text: "Hint A" }); Object.assign(b, { text: "Hint B", delayMs: 1200 });
  });
  await page.locator("#a").hover();
  await expect(page.getByRole("tooltip", { name: "Hint A" })).toBeVisible();
  await page.locator("#b").hover();
  await expect(page.getByRole("tooltip", { name: "Hint B" })).toBeVisible({ timeout: 600 });
});

test("an existing anchor name on the trigger is kept, and an empty tooltip claims none", async ({ page }) => {
  await lab(page, `<aster-tooltip><button id="save" style="anchor-name: --existing">Save</button></aster-tooltip>`);
  await page.evaluate(() => { (window as any).save = document.querySelector("#save"); });
  const anchor = () => page.evaluate(() => ((window as any).save as HTMLElement).style.getPropertyValue("anchor-name"));
  expect(await anchor()).toBe("--existing");
  await page.evaluate(() => Object.assign(document.querySelector("#lab aster-tooltip")!, { text: "Hint" }));
  expect(await anchor()).toContain("--existing");
  await page.evaluate(() => document.querySelector("#lab aster-tooltip")!.remove());
  expect(await anchor()).toBe("--existing");
});

test("a wrapped aster-button is described on the button that takes focus, with one tab stop", async ({ page }) => {
  await lab(page, `<aster-tooltip><aster-button id="host"></aster-button></aster-tooltip>`);
  await page.evaluate(() => {
    Object.assign(document.querySelector("#host")!, { label: "Archive" });
    Object.assign(document.querySelector("#lab aster-tooltip")!, { text: "Moves it out of the list", focusable: true });
  });
  await expect(page.getByRole("button", { name: "Archive" })).toHaveAccessibleDescription("Moves it out of the list");
  await expect(page.locator("#host")).not.toHaveAttribute("tabindex");
  await expect(page.locator("#host")).not.toHaveAttribute("aria-describedby");
});

test.describe("real touch", () => {
  test.use({ hasTouch: true });
  test("a held touch shows the hint and its release does not click; a tap clicks", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "CDP touch input");
    await lab(page, `<aster-tooltip><button id="save">Save</button></aster-tooltip>`);
    await page.evaluate(() => Object.assign(document.querySelector("#lab aster-tooltip")!, { text: "Saves a draft" }));
    await page.locator("#save").scrollIntoViewIfNeeded();
    const box = (await page.locator("#save").boundingBox())!;
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    await page.waitForTimeout(650);
    await expect(page.getByRole("tooltip", { name: "Saves a draft" })).toBeVisible();
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => (window as any).clicks)).toBe(0);
    await page.touchscreen.tap(point.x, point.y);
    await expect.poll(() => page.evaluate(() => (window as any).clicks)).toBe(1);
  });
});

test("a cancelled long press leaves the next keyboard activation alone", async ({ page }) => {
  await lab(page, `<aster-tooltip><button id="save">Save</button></aster-tooltip>`);
  await page.evaluate(() => Object.assign(document.querySelector("#lab aster-tooltip")!, { text: "Saves a draft" }));
  const save = page.locator("#save");
  const touch = { pointerType: "touch", isPrimary: true, pointerId: 7 };
  await save.dispatchEvent("pointerdown", touch);
  await page.waitForTimeout(650);
  await expect(page.getByRole("tooltip", { name: "Saves a draft" })).toBeVisible();
  await save.dispatchEvent("pointercancel", touch);
  await save.focus();
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => (window as any).clicks)).toBe(1);
});

test("a disabled wrapped control leaves the hint on a focusable host", async ({ page }) => {
  await lab(page, `<aster-tooltip><aster-button id="host"></aster-button></aster-tooltip>`);
  await page.evaluate(() => {
    Object.assign(document.querySelector("#host")!, { label: "Archive", disabled: true });
    Object.assign(document.querySelector("#lab aster-tooltip")!, { text: "Archived items can't move", focusable: true });
  });
  await expect(page.locator("#host")).toHaveAttribute("tabindex", "0");
  await expect(page.locator("#host")).toHaveAccessibleDescription("Archived items can't move");
  // Enabled again, the button itself takes the hint and the extra stop goes.
  await page.evaluate(() => Object.assign(document.querySelector("#host")!, { disabled: false }));
  await expect(page.getByRole("button", { name: "Archive" })).toHaveAccessibleDescription("Archived items can't move");
  await expect(page.locator("#host")).not.toHaveAttribute("tabindex");
});
