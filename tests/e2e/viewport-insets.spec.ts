// Viewport insets and the on-screen keyboard measurement, with the visual
// viewport and the VirtualKeyboard API stubbed in the page.
import type { Dialog } from "@getaster/elements";
import type { Page } from "@playwright/test";
import { expect, pageUrl, test } from "./cdp";

declare global {
  interface Window {
    __stub: { height: number; vv: EventTarget & { height: number; offsetTop: number; scale: number }; vk: EventTarget & { overlaysContent: boolean; boundingRect: Record<string, number> } };
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const vv = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, scale: 1 });
    const vk = Object.assign(new EventTarget(), { overlaysContent: false, boundingRect: { top: 0, bottom: 0, height: 0 } });
    window.__stub = { height: innerHeight, vv, vk };
    Object.defineProperty(window, "visualViewport", { configurable: true, value: vv });
    Object.defineProperty(window, "innerHeight", { configurable: true, get: () => window.__stub.height });
  });
  await page.goto(pageUrl("/playground/composition.html"));
});

/** Moves the stubbed keyboard: the layout height, the visual viewport and its scale, then announces it. */
const setViewport = (page: Page, v: { height?: number; visual?: number; offsetTop?: number; scale?: number }) =>
  page.evaluate((v) => {
    const s = window.__stub;
    if (v.height !== undefined) s.height = v.height;
    s.vv.height = v.visual ?? s.height;
    s.vv.offsetTop = v.offsetTop ?? 0;
    s.vv.scale = v.scale ?? 1;
    s.vv.dispatchEvent(new Event("resize"));
  }, v);

const root = (page: Page, name: string) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
const measured = (page: Page) => page.evaluate(() => document.documentElement.style.getPropertyValue("--aster-measured-keyboard"));

async function openDialog(page: Page, id: string, parent?: string): Promise<void> {
  await page.evaluate(async ([id, parent]) => {
    const { html } = await import("/lib/aster-ui.js" as string);
    const dialog = document.createElement("aster-dialog") as Dialog;
    dialog.id = id;
    dialog.title = id;
    dialog.modal = false;
    dialog.footer = html`<button type="button" id=${`${id}-ok`}>OK</button>`;
    dialog.content = html`<input id=${`${id}-input`} type="text" aria-label=${`${id} field`}>`;
    (parent ? document.querySelector(`#${parent} .aster-dialog-body`)! : document.body).append(dialog);
    dialog.show(document.activeElement as HTMLElement | null);
  }, [id, parent] as const);
}

test("no input set: the insets are zero and the usable rectangle is the viewport", async ({ page }) => {
  for (const edge of ["top", "right", "bottom", "left"]) expect(await root(page, `--aster-inset-${edge}`)).toBe("0px");
  expect(await measured(page)).toBe("");
});

test("the keyboard is measured while an editable element in a dialog has focus, and cleared on blur and close", async ({ page }) => {
  await openDialog(page, "one");
  await page.locator("#one-input").focus();
  await setViewport(page, { visual: page.viewportSize()!.height - 300 });
  expect(await measured(page)).toBe("300px");
  expect(await root(page, "--aster-inset-bottom")).toBe("300px");

  await setViewport(page, { visual: page.viewportSize()!.height - 120 });
  expect(await root(page, "--aster-inset-bottom")).toBe("120px");

  await page.locator("#one-input").blur();
  expect(await measured(page)).toBe("");
  expect(await root(page, "--aster-inset-bottom")).toBe("0px");

  await page.locator("#one-input").focus();
  await setViewport(page, { visual: page.viewportSize()!.height - 200 });
  expect(await root(page, "--aster-inset-bottom")).toBe("200px");
  await page.evaluate(() => (document.querySelector("#one") as Dialog).close());
  expect(await measured(page)).toBe("");
});

test("a rotation recomputes from the new height", async ({ page }) => {
  await openDialog(page, "one");
  await page.locator("#one-input").focus();
  await setViewport(page, { visual: page.viewportSize()!.height - 300 });
  expect(await measured(page)).toBe("300px");
  await setViewport(page, { height: 390, visual: 240 });
  expect(await measured(page)).toBe("150px");
});

test("zoom yields no measurement", async ({ page }) => {
  await openDialog(page, "one");
  await page.locator("#one-input").focus();
  await setViewport(page, { visual: page.viewportSize()!.height - 300 });
  expect(await measured(page)).toBe("300px");
  await setViewport(page, { visual: page.viewportSize()!.height - 300, scale: 2 });
  expect(await measured(page)).toBe("0px");
  expect(await root(page, "--aster-inset-bottom")).toBe("0px");
});

test("an element that is not editable does not start a measurement", async ({ page }) => {
  await openDialog(page, "one");
  await page.locator("#one-ok").focus();
  await setViewport(page, { visual: page.viewportSize()!.height - 300 });
  expect(await measured(page)).toBe("");
});

test("two overlays share one measurement; the last to close clears it", async ({ page }) => {
  await openDialog(page, "outer");
  await page.locator("#outer-input").focus();
  await openDialog(page, "inner", "outer");
  await page.locator("#inner-input").focus();
  await setViewport(page, { visual: page.viewportSize()!.height - 260 });
  expect(await measured(page)).toBe("260px");

  // Closing the inner overlay returns focus to the outer field, which still holds it.
  await page.evaluate(() => (document.querySelector("#inner") as Dialog).close());
  await expect(page.locator("#outer-input")).toBeFocused();
  await expect.poll(() => measured(page)).toBe("260px");

  await page.evaluate(() => (document.querySelector("#outer") as Dialog).close());
  expect(await measured(page)).toBe("");
});

test("a host override wins over the computed edge and survives the keyboard clearing", async ({ page }) => {
  await page.evaluate(() => document.documentElement.style.setProperty("--aster-host-inset-bottom", "12px"));
  await openDialog(page, "one");
  await page.locator("#one-input").focus();
  await setViewport(page, { visual: page.viewportSize()!.height - 300 });
  expect(await measured(page)).toBe("300px");
  expect(await root(page, "--aster-inset-bottom")).toBe("12px");
  await page.locator("#one-input").blur();
  expect(await root(page, "--aster-inset-bottom")).toBe("12px");
  await page.evaluate(() => document.documentElement.style.removeProperty("--aster-host-inset-bottom"));
  expect(await root(page, "--aster-inset-bottom")).toBe("0px");
});

test("the keyboard and the title bar combine with their safe areas by max", async ({ page }) => {
  await page.evaluate(() => {
    const style = document.documentElement.style;
    style.setProperty("--aster-safe-bottom", "34px");
    style.setProperty("--aster-safe-top", "10px");
    style.setProperty("--aster-measured-title-bar", "30px");
  });
  expect(await root(page, "--aster-inset-bottom")).toBe("34px");
  expect(await root(page, "--aster-inset-top")).toBe("30px");

  await openDialog(page, "one");
  await page.locator("#one-input").focus();
  await setViewport(page, { visual: page.viewportSize()!.height - 20 });
  expect(await root(page, "--aster-inset-bottom")).toBe("34px");
  await setViewport(page, { visual: page.viewportSize()!.height - 300 });
  expect(await root(page, "--aster-inset-bottom")).toBe("300px");
});

test("a docked keyboard counts through the VirtualKeyboard API and a floating one does not", async ({ page }) => {
  await openDialog(page, "one");
  await page.locator("#one-input").focus();
  const height = page.viewportSize()!.height;
  const send = (rect: { top: number; height: number }) => page.evaluate((r) => {
    const vk = window.__stub.vk;
    Object.defineProperty(navigator, "virtualKeyboard", { configurable: true, value: vk });
    vk.overlaysContent = true;
    vk.boundingRect = { top: r.top, height: r.height, bottom: r.top + r.height };
    window.__stub.vv.dispatchEvent(new Event("resize"));
  }, rect);
  // The stub attaches on the next focus; refocus so the module sees the API.
  await send({ top: height - 280, height: 280 });
  await page.locator("#one-input").blur();
  await page.locator("#one-input").focus();
  await send({ top: height - 280, height: 280 });
  expect(await measured(page)).toBe("280px");
  await send({ top: 200, height: 200 });
  expect(await measured(page)).toBe("0px");
});

test("a maximised window and a dialog's cap follow the usable rectangle", async ({ page }) => {
  await page.evaluate(() => document.documentElement.style.setProperty("--aster-host-inset-bottom", "50px"));
  await page.evaluate(() => document.documentElement.style.setProperty("--aster-host-inset-top", "20px"));
  await openDialog(page, "one");
  const max = await page.locator("#one dialog").evaluate((el) => parseFloat(getComputedStyle(el).maxHeight));
  expect(Math.round(max)).toBe(page.viewportSize()!.height - 70 - 32);
});

test("a modal dialog centres in the usable rectangle and a tall one scrolls its body", async ({ page }) => {
  await page.evaluate(() => {
    document.documentElement.style.setProperty("--aster-host-inset-top", "40px");
    document.documentElement.style.setProperty("--aster-host-inset-bottom", "360px");
  });
  await page.evaluate(async () => {
    const { html } = await import("/lib/aster-ui.js" as string);
    const dialog = document.createElement("aster-dialog") as Dialog;
    dialog.id = "tall";
    dialog.title = "Tall";
    dialog.content = html`<div style="block-size: 2000px">Long</div>`;
    dialog.footer = html`<button type="button">OK</button>`;
    document.body.append(dialog);
    // This page styles every dialog with padding outside Aster's layer.
    dialog.querySelector("dialog")!.style.padding = "0";
    dialog.show();
  });
  await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== "running"));
  const box = await page.locator("#tall .aster-dialog-panel").evaluate(el => {
    const r = el.getBoundingClientRect();
    const body = el.querySelector(".aster-dialog-body")!;
    return { top: r.top, bottom: r.bottom, scrolls: body.scrollHeight > body.clientHeight };
  });
  const height = page.viewportSize()!.height;
  expect(box.top).toBeGreaterThanOrEqual(40);
  expect(box.bottom).toBeLessThanOrEqual(height - 360 + 1);
  expect(box.scrolls).toBe(true);
  await expect(page.locator("#tall .aster-dialog-footer")).toBeInViewport();
  const body = page.locator("#tall .aster-dialog-body");
  await body.hover();
  await page.mouse.wheel(0, 150);
  await expect.poll(() => body.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
});

test("a centred modal contains overscroll on an app with an inner scroller", async ({ page }) => {
  const root = page.locator("html");
  const original = await root.evaluate(element => ({ overflow: getComputedStyle(element).overflowY, overscroll: getComputedStyle(element).overscrollBehaviorY }));
  await page.evaluate(async () => {
    const { html } = await import("/lib/aster-ui.js" as string);
    const frame = document.createElement("main");
    frame.id = "app-frame";
    frame.style.cssText = "position: fixed; inset: 0; overflow: auto";
    const content = document.createElement("div");
    content.style.blockSize = "2000px";
    const dialog = document.createElement("aster-dialog") as Dialog;
    dialog.id = "short-modal";
    dialog.title = "Short modal";
    dialog.content = html`<p>All content fits.</p>`;
    frame.append(content, dialog);
    document.body.replaceChildren(frame);
    dialog.show();
  });
  const native = page.locator("#short-modal dialog");
  const body = native.locator(".aster-dialog-body");
  await expect(native).toBeVisible();
  expect(await root.evaluate(() => document.scrollingElement!.scrollHeight - document.scrollingElement!.clientHeight)).toBe(0);
  expect(await body.evaluate(element => element.scrollHeight - element.clientHeight)).toBe(0);
  await expect(root).toHaveCSS("overscroll-behavior-y", "none");
  await expect(root).toHaveCSS("overflow-y", original.overflow);
  await expect(body).toHaveCSS("overscroll-behavior-y", "none");
  await page.mouse.move(10, 10);
  await page.mouse.wheel(0, 150);
  await body.hover();
  await page.mouse.wheel(0, 150);
  const frame = page.locator("#app-frame");
  expect(await frame.evaluate(element => element.scrollHeight - element.clientHeight)).toBeGreaterThan(0);
  expect(await frame.evaluate(element => [document.scrollingElement!.scrollTop, element.scrollTop])).toEqual([0, 0]);

  await frame.evaluate(element => {
    const second = document.createElement("aster-dialog") as Dialog;
    second.id = "second-modal";
    second.title = "Second modal";
    element.append(second);
    second.show();
  });
  const second = page.locator("#second-modal");
  await expect(second.locator("dialog")).toBeVisible();
  await second.evaluate((element: Dialog) => element.close());
  await expect(second.locator("dialog")).toBeHidden();
  await expect(root).toHaveCSS("overscroll-behavior-y", "none");

  const host = page.locator("#short-modal");
  await host.evaluate((element: Dialog) => element.close());
  await expect(native).toBeHidden();
  await expect(root).toHaveCSS("overflow-y", original.overflow);
  await expect(root).toHaveCSS("overscroll-behavior-y", original.overscroll);

  await host.evaluate((element: Dialog) => { element.modal = false; element.show(); });
  await expect(native).toBeVisible();
  await expect(root).toHaveCSS("overflow-y", original.overflow);
  await expect(root).toHaveCSS("overscroll-behavior-y", original.overscroll);
  await expect(body).toHaveCSS("overscroll-behavior-y", "contain");
});

test("a modal dialog nested in a sheet keeps the centred dialog's bounds", async ({ page }) => {
  await page.evaluate(() => {
    document.documentElement.style.setProperty("--aster-host-inset-top", "40px");
    document.documentElement.style.setProperty("--aster-host-inset-bottom", "360px");
  });
  await page.evaluate(async () => {
    const { html } = await import("/lib/aster-ui.js" as string);
    const sheet = document.createElement("aster-dialog") as Dialog;
    sheet.title = "Sheet";
    sheet.presentation = "sheet";
    sheet.content = html`<p>Sheet</p>`;
    document.body.append(sheet);
    sheet.show();
    await new Promise(requestAnimationFrame);
    const inner = document.createElement("aster-dialog") as Dialog;
    inner.id = "inner";
    inner.title = "Inner";
    inner.content = html`<div style="block-size: 2000px">Long</div>`;
    inner.footer = html`<button type="button">OK</button>`;
    sheet.querySelector(".aster-dialog-body")!.append(inner);
    // This page styles every dialog with padding outside Aster's layer.
    inner.querySelector("dialog")!.style.padding = "0";
    inner.show();
  });
  await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== "running"));
  const box = await page.locator("#inner .aster-dialog-panel").evaluate(el => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, padding: getComputedStyle(el).paddingBlockEnd };
  });
  expect(box.top).toBeGreaterThanOrEqual(40);
  expect(box.bottom).toBeLessThanOrEqual(page.viewportSize()!.height - 360 + 1);
  expect(box.padding).toBe("0px");
});

test("a released claim stops counting while another remains", async ({ page }) => {
  const value = await page.evaluate(async () => {
    const { claimInset } = await import("/lib/aster-ui.js" as string);
    const read = () => document.documentElement.style.getPropertyValue("--aster-measured-title-bar");
    const a = claimInset("--aster-measured-title-bar");
    const b = claimInset("--aster-measured-title-bar");
    a.set(90);
    b.set(30);
    const both = read();
    a.release();
    const after = read();
    b.release();
    return { both, after, none: read() };
  });
  expect(value).toEqual({ both: "90px", after: "30px", none: "" });
});
