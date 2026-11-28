import type { Dialog } from "@getaster/elements";
import type { Page } from "@playwright/test";
import { expect, pageUrl, test } from "./cdp";

type Config = Partial<Pick<Dialog, "dismissOnEscape" | "dismissOnBackdrop" | "showCloseButton" | "modal" | "presentation">>;

/** Mounts a sheet with a button opener and counts its `close` events on `window.closes`. */
async function mount(page: Page, config: Config = {}) {
  await page.goto(pageUrl("/playground/toasts.html"));
  await page.evaluate(() => document.querySelectorAll("aster-dialog").forEach(d => d.remove()));
  await page.evaluate(async config => {
    const { html } = await import("/lib/aster-ui.js" as string);
    const opener = document.createElement("button");
    opener.id = "opener";
    opener.textContent = "Open sheet";
    const dialog = document.createElement("aster-dialog") as Dialog;
    dialog.presentation = "sheet";
    dialog.title = "Share";
    dialog.content = html`<label>Name <input id="name"></label>`;
    dialog.footer = html`<button type="button" id="done" @click=${() => dialog.close()}>Done</button>`;
    Object.assign(dialog, config);
    (window as any).closes = 0;
    dialog.addEventListener("close", () => { (window as any).closes++; });
    document.body.append(opener, dialog);
    opener.addEventListener("click", () => dialog.show(opener));
  }, config);
}

const scroller = (page: Page) => page.locator(".aster-sheet-scroller");
const openAt = (page: Page) => scroller(page).evaluate(el => el.scrollHeight - el.clientHeight);
const atOpen = async (page: Page) => {
  await expect.poll(async () => scroller(page).evaluate(el => Math.abs(el.scrollTop - (el.scrollHeight - el.clientHeight)))).toBeLessThan(2);
};
const open = async (page: Page) => {
  await page.locator("#opener").click();
  await expect(page.getByRole("dialog", { name: "Share" })).toBeVisible();
  await atOpen(page);
};
const closes = (page: Page) => page.evaluate(() => (window as any).closes as number);
/**
 * The panel's content box, without the viewport of its own background it carries below its content so that a drag
 * past open shows more sheet.
 */
const content = (page: Page) => page.locator(".aster-sheet-scroller .aster-dialog-panel").evaluate(el => {
  const r = el.getBoundingClientRect();
  const viewport = el.closest("dialog")!.clientHeight;
  return { top: r.top, bottom: r.bottom - viewport, height: r.height - viewport, innerHeight, floor: r.bottom };
});

test("a sheet opens at the bottom edge, at the height of its content", async ({ page }) => {
  await mount(page);
  await open(page);
  const box = await content(page);
  expect(Math.abs(box.bottom - box.innerHeight)).toBeLessThan(2);
  expect(box.height).toBeLessThan(box.innerHeight);
  // Below the open sheet's content is a viewport more of sheet, off screen.
  expect(box.floor - box.innerHeight).toBeGreaterThanOrEqual(box.innerHeight - 2);
  expect(await page.evaluate(() => (document.querySelector("aster-dialog") as Dialog).presentation)).toBe("sheet");
});

test("opening focuses the first control, not the handle, and Escape closes and returns focus", async ({ page }) => {
  await mount(page);
  await open(page);
  await expect(page.locator("#name")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.locator("#opener")).toBeFocused();
  expect(await closes(page)).toBe(1);
});

test("the header close button closes once", async ({ page }) => {
  await mount(page, { showCloseButton: true });
  await open(page);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.locator("#opener")).toBeFocused();
  expect(await closes(page)).toBe(1);
});

test("the handle is a named button that closes the sheet from the keyboard, and a tap passes through it", async ({ page }) => {
  await mount(page);
  await open(page);
  const handle = page.getByRole("button", { name: "Close sheet" });
  expect(await handle.evaluate(el => getComputedStyle(el).pointerEvents)).toBe("none");
  const box = (await handle.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(400);
  await expect(page.getByRole("dialog")).toBeVisible();
  await handle.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.locator("#opener")).toBeFocused();
  expect(await closes(page)).toBe(1);
});

test("a scroll the person did not make returns to open instead of dismissing", async ({ page }) => {
  await mount(page);
  await open(page);
  // A tap inside first: it does not move the sheet, so it does not make the later scroll the person's.
  await page.locator("#name").click();
  // A release counts as a tap once no scroll has followed it for the settle time.
  await page.waitForTimeout(300);
  await scroller(page).evaluate(el => el.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForTimeout(400);
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect.poll(() => scroller(page).evaluate(el => Math.abs(el.scrollTop - (el.scrollHeight - el.clientHeight)))).toBeLessThan(2);
  expect(await closes(page)).toBe(0);
});

test("scrolling to the closed position dismisses once scrolling settles", async ({ page }) => {
  await mount(page);
  await open(page);
  const box = (await page.getByRole("dialog").locator(".aster-dialog-panel").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 20);
  await page.mouse.wheel(0, -2000);
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.locator("#opener")).toBeFocused();
  await page.waitForTimeout(400);
  expect(await closes(page)).toBe(1);
});

test("the opening scroll does not dismiss, and a reopened sheet starts from closed again", async ({ page }) => {
  await mount(page);
  await open(page);
  await page.waitForTimeout(400);
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await open(page);
  expect(await closes(page)).toBe(1);
});

test("a sheet that cannot be dismissed has no closed stop and no handle, and the close button still closes", async ({ page }) => {
  await mount(page, { dismissOnEscape: false, dismissOnBackdrop: false, showCloseButton: true });
  await page.locator("#opener").click();
  await expect(page.getByRole("dialog", { name: "Share" })).toBeVisible();
  await expect(page.locator(".aster-sheet-closed")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Close sheet" })).toHaveCount(0);
  expect(await openAt(page)).toBe(0);
  await scroller(page).evaluate(el => el.scrollTo({ top: 0, behavior: "instant" }));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  expect(await closes(page)).toBe(1);
});

test("a footer action closes a non-dismissible sheet", async ({ page }) => {
  await mount(page, { dismissOnEscape: false, dismissOnBackdrop: false });
  await page.locator("#opener").click();
  await page.locator("#done").click();
  await expect(page.getByRole("dialog")).toBeHidden();
  expect(await closes(page)).toBe(1);
});

test("with reduced motion the sheet is at its open position as soon as it shows", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mount(page);
  await page.locator("#opener").click();
  await expect(page.getByRole("dialog", { name: "Share" })).toBeVisible();
  const gap = await scroller(page).evaluate(async el => {
    await new Promise(requestAnimationFrame);
    return Math.abs(el.scrollTop - (el.scrollHeight - el.clientHeight));
  });
  expect(gap).toBeLessThan(2);
});

test("a press on the backdrop above the sheet dismisses it", async ({ page }) => {
  await mount(page);
  await open(page);
  await page.mouse.click(10, 10);
  await expect(page.getByRole("dialog")).toBeHidden();
  expect(await closes(page)).toBe(1);
});

test("a sheet presentation other than dialog or sheet is rejected", async ({ page }) => {
  await mount(page);
  const message = await page.evaluate(() => {
    try { (document.querySelector("aster-dialog") as any).presentation = "drawer"; return ""; }
    catch (e) { return (e as Error).message; }
  });
  expect(message).toContain("presentation");
});

test("a backdrop press on a nested sheet closes only that sheet", async ({ page }) => {
  await page.goto(pageUrl("/playground/toasts.html"));
  await page.evaluate(() => document.querySelectorAll("aster-dialog").forEach(d => d.remove()));
  await page.evaluate(async () => {
    const { html } = await import("/lib/aster-ui.js" as string);
    const outer = document.createElement("aster-dialog") as Dialog;
    outer.id = "outer";
    outer.title = "Outer";
    const inner = document.createElement("aster-dialog") as Dialog;
    inner.id = "inner";
    inner.title = "Inner";
    inner.presentation = "sheet";
    inner.content = html`<p>Inner content</p>`;
    outer.content = html`<p>Outer content</p>`;
    document.body.append(outer);
    outer.show();
    await new Promise(requestAnimationFrame);
    outer.querySelector(".aster-dialog-body")!.append(inner);
    inner.show();
  });
  await expect(page.getByRole("dialog", { name: "Inner" })).toBeVisible();
  await expect.poll(() => page.locator("#inner .aster-sheet-scroller").evaluate(el => Math.abs(el.scrollTop - (el.scrollHeight - el.clientHeight)))).toBeLessThan(2);
  await page.mouse.click(10, 10);
  await expect(page.getByRole("dialog", { name: "Inner" })).toBeHidden();
  expect(await page.evaluate(() => (document.querySelector("#outer") as Dialog).open)).toBe(true);
});

test("switching presentation while open keeps the content, typed values and focus", async ({ page }) => {
  await mount(page, { presentation: "dialog" });
  await page.evaluate(async () => {
    const { html } = await import("/lib/aster-ui.js" as string);
    const dialog = document.querySelector("aster-dialog") as Dialog;
    dialog.content = html`<label>Name <input id="name"></label><label>Note <input id="note"></label><details id="more"><summary>More</summary>Hidden</details>`;
  });
  await page.locator("#opener").click();
  await expect(page.getByRole("dialog", { name: "Share" })).toBeVisible();
  await page.locator("#note").fill("unsaved");
  await page.locator("#more summary").click();
  await page.locator("#note").focus();
  const node = await page.locator("#note").elementHandle();
  const set = (v: "dialog" | "sheet") => page.evaluate(v => { (document.querySelector("aster-dialog") as Dialog).presentation = v; }, v);

  await set("sheet");
  await atOpen(page);
  expect(Math.abs((await content(page)).bottom - (await content(page)).innerHeight)).toBeLessThan(2);
  await expect(page.locator("#note")).toHaveValue("unsaved");
  await expect(page.locator("#note")).toBeFocused();
  await expect(page.locator("#more")).toHaveAttribute("open", "");
  expect(await node!.evaluate(el => el === document.querySelector("#note"))).toBe(true);

  await set("dialog");
  await expect(page.locator(".aster-sheet-scroller")).toHaveCount(0);
  await expect(page.locator("#note")).toHaveValue("unsaved");
  await expect(page.locator("#note")).toBeFocused();
  await expect(page.locator("#more")).toHaveAttribute("open", "");
  expect(await node!.evaluate(el => el === document.querySelector("#note"))).toBe(true);
  expect(await closes(page)).toBe(0);
});

test("Escape scrolls the sheet out before it closes, and close fires once it has gone", async ({ page }) => {
  await mount(page);
  await open(page);
  const top = await page.locator(".aster-dialog-panel").evaluate(el => el.getBoundingClientRect().top);
  // Sample each frame from before Escape until it closes: the panel moves down through several positions while the
  // dialog is still open, and leaves the screen before it closes.
  await page.locator(".aster-dialog-panel").evaluate(el => {
    const dialog = document.querySelector("aster-dialog") as Dialog;
    (window as any).sampled = (async () => {
      const tops = new Set<number>();
      let last = el.getBoundingClientRect().top;
      let closesWhileMoving = 0;
      while (dialog.open) {
        last = el.getBoundingClientRect().top;
        tops.add(Math.round(last));
        closesWhileMoving = Math.max(closesWhileMoving, (window as any).closes);
        await new Promise(requestAnimationFrame);
      }
      return { positions: tops.size, last, closesWhileMoving, viewport: innerHeight };
    })();
  });
  await page.keyboard.press("Escape");
  const during = await page.evaluate(() => (window as any).sampled as Promise<{ positions: number; last: number; closesWhileMoving: number; viewport: number }>);
  expect(during.closesWhileMoving).toBe(0);
  expect(during.positions).toBeGreaterThan(3);
  expect(during.last).toBeGreaterThan(top);
  expect(during.last).toBeGreaterThanOrEqual(during.viewport - 2);
  await expect(page.getByRole("dialog")).toBeHidden();
  expect(await closes(page)).toBe(1);
  await expect(page.locator("#opener")).toBeFocused();
});

test("a sheet reopened after sliding out rises again from the bottom", async ({ page }) => {
  await mount(page);
  await open(page);
  await page.getByRole("button", { name: "Close sheet" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeHidden();
  await open(page);
  expect(Math.abs((await content(page)).bottom - (await content(page)).innerHeight)).toBeLessThan(2);
});

test("with reduced motion a sheet closes at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mount(page);
  await open(page);
  await page.evaluate(() => (document.querySelector("aster-dialog") as Dialog).close());
  expect(await page.evaluate(() => (document.querySelector("aster-dialog") as Dialog).open)).toBe(false);
  // The native close event is queued, so `close` follows a task later.
  await expect.poll(() => closes(page)).toBe(1);
});

test("toasts raised while a sheet is open show above it, stay usable and keep their timers", async ({ page }) => {
  await page.goto(pageUrl("/playground/toasts.html"));
  await page.getByRole("button", { name: "Open sheet" }).click();
  const sheet = page.getByRole("dialog", { name: "A sheet" });
  await expect(sheet).toBeVisible();
  await expect.poll(() => page.locator("#sheet .aster-sheet-scroller").evaluate(el => Math.abs(el.scrollTop - (el.scrollHeight - el.clientHeight)))).toBeLessThan(2);
  await sheet.getByRole("button", { name: "Show a toast" }).click();
  const toast = page.locator(".aster-toast", { hasText: "Raised from the sheet" });
  await expect(toast).toBeVisible();
  expect(await toast.evaluate(el => !!el.closest("#sheet dialog"))).toBe(true);
  const geometry = await toast.evaluate(el => ({
    toast: el.getBoundingClientRect().bottom,
    panel: document.querySelector("#sheet .aster-dialog-panel")!.getBoundingClientRect().top,
    hit: document.elementFromPoint(el.getBoundingClientRect().left + 4, el.getBoundingClientRect().top + 4) === el || el.contains(document.elementFromPoint(el.getBoundingClientRect().left + 4, el.getBoundingClientRect().top + 4)),
  }));
  expect(geometry.toast).toBeLessThanOrEqual(geometry.panel);
  expect(geometry.hit).toBe(true);
  // Visible, so its timer runs: a short toast leaves while the sheet stays open.
  await page.mouse.move(1, 1);
  await page.evaluate(() => (document.querySelector("#toaster") as any).show("Brief", { duration: 300 }));
  await expect(page.locator(".aster-toast", { hasText: "Brief" })).toBeVisible();
  await expect(page.locator(".aster-toast", { hasText: "Brief" })).toHaveCount(0, { timeout: 5000 });
  await expect(sheet).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(toast).toBeVisible();
  expect(await toast.evaluate(el => !!el.closest("#toaster"))).toBe(true);
  expect(await page.locator("#sheet .aster-sheet-toasts").evaluate(el => el.childElementCount)).toBe(0);
});

test("a toast inside an open sheet takes Escape for itself and leaves the sheet open", async ({ page }) => {
  await page.goto(pageUrl("/playground/toasts.html"));
  await page.getByRole("button", { name: "Open sheet" }).click();
  const sheet = page.getByRole("dialog", { name: "A sheet" });
  await sheet.getByRole("button", { name: "Show a toast" }).click();
  await page.evaluate(() => (document.querySelector("#toaster") as any).show("Saved", { duration: null }));
  const dismiss = page.locator(".aster-toast", { hasText: "Saved" }).getByRole("button", { name: "Dismiss" });
  await dismiss.focus();
  await page.keyboard.press("Escape");
  await expect(page.locator(".aster-toast", { hasText: "Saved" })).toHaveCount(0);
  await expect(sheet).toBeVisible();
});

test("a centred modal dialog still keeps toasts behind it until it closes", async ({ page }) => {
  await page.goto(pageUrl("/playground/toasts.html"));
  await page.evaluate(() => {
    const modal = document.querySelector("#modal") as Dialog;
    modal.title = "Modal";
    modal.show();
    (document.querySelector("#toaster") as any).show("Behind");
  });
  const toast = page.locator(".aster-toast", { hasText: "Behind" });
  expect(await toast.evaluate(el => !!el.closest("#toaster") && !el.closest("dialog"))).toBe(true);
});

/** A sheet and a centred modal in a fixed document order, and two toasters with a persistent toast each. */
async function stage(page: Page, order: "modal-first" | "sheet-first") {
  await page.goto(pageUrl("/playground/toasts.html"));
  await page.evaluate(async order => {
    const { html } = await import("/lib/aster-ui.js" as string);
    document.querySelectorAll("aster-dialog, aster-toaster").forEach(d => d.remove());
    const sheet = document.createElement("aster-dialog") as Dialog;
    sheet.id = "s";
    sheet.title = "Sheet";
    sheet.presentation = "sheet";
    sheet.content = html`<p id="s-body">Sheet</p>`;
    const modal = document.createElement("aster-dialog") as Dialog;
    modal.id = "m";
    modal.title = "Modal";
    modal.content = html`<button type="button">Inside</button>`;
    document.body.append(...(order === "modal-first" ? [modal, sheet] : [sheet, modal]));
    for (const id of ["t1", "t2"]) {
      const toaster = document.createElement("aster-toaster");
      toaster.id = id;
      document.body.append(toaster);
    }
  }, order);
}
const toastIn = (page: Page, text: string) => page.locator(".aster-toast", { hasText: text }).evaluate(el =>
  el.closest("#s dialog") ? "sheet" : el.closest("aster-toaster") ? "page" : "elsewhere");
const show = (page: Page, toaster: string, text: string) =>
  page.evaluate(([t, m]) => (document.querySelector(`#${t}`) as any).show(m, { duration: null }), [toaster, text] as const);

test("two toasters keep independent stacks in a sheet, and removing one leaves the other", async ({ page }) => {
  await stage(page, "sheet-first");
  await show(page, "t1", "One");
  await show(page, "t2", "Two");
  await page.evaluate(() => (document.querySelector("#s") as Dialog).show());
  await expect.poll(() => toastIn(page, "One")).toBe("sheet");
  await expect.poll(() => toastIn(page, "Two")).toBe("sheet");
  await page.evaluate(() => document.querySelector("#t1")!.remove());
  await expect(page.locator(".aster-toast", { hasText: "One" })).toHaveCount(0);
  await expect(page.locator(".aster-toast", { hasText: "Two" })).toBeVisible();
  expect(await toastIn(page, "Two")).toBe("sheet");
});

for (const order of ["modal-first", "sheet-first"] as const) {
  test(`the most recently opened modal decides where toasts go (${order} in the document)`, async ({ page }) => {
    await stage(page, order);
    await show(page, "t1", "One");
    await page.evaluate(() => (document.querySelector("#s") as Dialog).show());
    await expect.poll(() => toastIn(page, "One")).toBe("sheet");
    await page.evaluate(() => (document.querySelector("#m") as Dialog).show());
    await expect.poll(() => toastIn(page, "One")).toBe("page");
    await page.evaluate(() => (document.querySelector("#m") as Dialog).close());
    await expect.poll(() => toastIn(page, "One")).toBe("sheet");
  });
}

test("removing an open sheet returns its toasts to the page, and new ones land there too", async ({ page }) => {
  await stage(page, "sheet-first");
  await page.evaluate(() => (document.querySelector("#s") as Dialog).show());
  await show(page, "t1", "Before");
  await expect.poll(() => toastIn(page, "Before")).toBe("sheet");
  await page.evaluate(() => document.querySelector("#s")!.remove());
  await expect.poll(() => toastIn(page, "Before")).toBe("page");
  await show(page, "t1", "After");
  await expect.poll(() => toastIn(page, "After")).toBe("page");
  await expect(page.locator(".aster-toast", { hasText: "After" })).toBeVisible();
});

test("toasts stay above a sheet whose content grows without a scroll", async ({ page }) => {
  await stage(page, "sheet-first");
  await page.evaluate(() => {
    const sheet = document.querySelector("#s") as Dialog;
    sheet.dismissOnEscape = false;
    sheet.dismissOnBackdrop = false;
    sheet.show();
  });
  await show(page, "t1", "Above");
  await expect.poll(() => toastIn(page, "Above")).toBe("sheet");
  await page.evaluate(() => { (document.querySelector("#s-body") as HTMLElement).style.blockSize = "420px"; });
  await expect.poll(() => page.evaluate(() => {
    const toast = [...document.querySelectorAll(".aster-toast")].find(t => t.textContent?.includes("Above"))!.getBoundingClientRect();
    const panel = document.querySelector("#s .aster-dialog-panel")!.getBoundingClientRect();
    return toast.bottom <= panel.top + 1;
  })).toBe(true);
});

test("an open modal decides before a non-modal sheet opened after it", async ({ page }) => {
  await stage(page, "sheet-first");
  await show(page, "t1", "One");
  await page.evaluate(() => (document.querySelector("#m") as Dialog).show());
  await expect.poll(() => toastIn(page, "One")).toBe("page");
  await page.evaluate(() => {
    const sheet = document.querySelector("#s") as Dialog;
    sheet.modal = false;
    sheet.show();
  });
  await page.evaluate(() => new Promise(requestAnimationFrame));
  expect(await toastIn(page, "One")).toBe("page");
  await page.evaluate(() => (document.querySelector("#m") as Dialog).close());
  await expect.poll(() => toastIn(page, "One")).toBe("sheet");
});

test("a plain dialog the page opens with showModal covers a sheet, and closing it gives the sheet back", async ({ page }) => {
  await stage(page, "sheet-first");
  await show(page, "t1", "One");
  await page.evaluate(() => (document.querySelector("#s") as Dialog).show());
  await expect.poll(() => toastIn(page, "One")).toBe("sheet");
  await page.evaluate(() => {
    const raw = document.createElement("dialog");
    raw.id = "raw";
    raw.textContent = "Plain";
    document.body.append(raw);
    raw.showModal();
  });
  await expect.poll(() => toastIn(page, "One")).toBe("page");
  await page.evaluate(() => (document.querySelector("#raw") as HTMLDialogElement).close());
  await expect.poll(() => toastIn(page, "One")).toBe("sheet");
});

test("a stack moved while hovered releases the hover, so a new toast still times out", async ({ page }) => {
  await stage(page, "sheet-first");
  await page.evaluate(() => (document.querySelector("#s") as Dialog).show());
  await show(page, "t1", "Hovered");
  await expect.poll(() => toastIn(page, "Hovered")).toBe("sheet");
  await page.locator(".aster-toast", { hasText: "Hovered" }).getByRole("button", { name: "Dismiss" }).hover();
  await page.evaluate(() => document.querySelector("#s")!.remove());
  await expect.poll(() => toastIn(page, "Hovered")).toBe("page");
  await page.mouse.move(2, 2);
  await page.evaluate(() => (document.querySelector("#t1") as any).show("Brief", { duration: 300 }));
  await expect(page.locator(".aster-toast", { hasText: "Brief" })).toBeVisible();
  await expect(page.locator(".aster-toast", { hasText: "Brief" })).toHaveCount(0, { timeout: 5000 });
});

test("a plain modal removed without close gives the sheet back, and timers run again", async ({ page }) => {
  await stage(page, "sheet-first");
  await show(page, "t1", "One");
  await page.evaluate(() => (document.querySelector("#s") as Dialog).show());
  await expect.poll(() => toastIn(page, "One")).toBe("sheet");
  await page.evaluate(() => {
    const wrapper = document.createElement("div");
    wrapper.id = "route";
    const raw = document.createElement("dialog");
    raw.textContent = "Plain";
    wrapper.append(raw);
    document.body.append(wrapper);
    raw.showModal();
  });
  await expect.poll(() => toastIn(page, "One")).toBe("page");
  await page.evaluate(() => document.querySelector("#route")!.remove());
  await expect.poll(() => toastIn(page, "One")).toBe("sheet");
  await page.mouse.move(2, 2);
  await page.evaluate(() => (document.querySelector("#t1") as any).show("Brief", { duration: 300 }));
  await expect(page.locator(".aster-toast", { hasText: "Brief" })).toBeVisible();
  await expect(page.locator(".aster-toast", { hasText: "Brief" })).toHaveCount(0, { timeout: 5000 });
});

for (const order of ["modal-first", "sheet-first"] as const) {
  test(`a toaster mounted after two dialogs opened follows their opening order (${order} in the document)`, async ({ page }) => {
    // A page that never mounts a toaster, so the first one arrives late.
    await page.goto(pageUrl("/playground/composition.html"));
    expect(await page.locator("aster-toaster").count()).toBe(0);
    await page.evaluate(async order => {
      const { html } = await import("/lib/aster-ui.js" as string);
      const sheet = document.createElement("aster-dialog") as Dialog;
      sheet.id = "s";
      sheet.title = "Sheet";
      sheet.presentation = "sheet";
      sheet.content = html`<p>Sheet</p>`;
      const modal = document.createElement("aster-dialog") as Dialog;
      modal.id = "m";
      modal.title = "Modal";
      document.body.append(...(order === "modal-first" ? [modal, sheet] : [sheet, modal]));
      sheet.show();
      modal.show();
      const toaster = document.createElement("aster-toaster");
      toaster.id = "late";
      document.body.append(toaster);
      (toaster as any).show("Late", { duration: null });
    }, order);
    await expect.poll(() => toastIn(page, "Late")).toBe("page");
    await page.evaluate(() => (document.querySelector("#m") as Dialog).close());
    await expect.poll(() => toastIn(page, "Late")).toBe("sheet");
  });
}

test("a plain modal moved to another parent stops covering the sheet", async ({ page }) => {
  await stage(page, "sheet-first");
  await show(page, "t1", "One");
  await page.evaluate(() => (document.querySelector("#s") as Dialog).show());
  await expect.poll(() => toastIn(page, "One")).toBe("sheet");
  await page.evaluate(() => {
    const raw = document.createElement("dialog");
    raw.id = "raw";
    raw.textContent = "Plain";
    document.body.append(raw);
    raw.showModal();
  });
  await expect.poll(() => toastIn(page, "One")).toBe("page");
  await page.evaluate(() => {
    const dest = document.createElement("div");
    document.body.append(dest);
    dest.append(document.querySelector("#raw")!);
  });
  await expect.poll(() => toastIn(page, "One")).toBe("sheet");
  await page.mouse.move(2, 2);
  await page.evaluate(() => (document.querySelector("#t1") as any).show("Brief", { duration: 300 }));
  await expect(page.locator(".aster-toast", { hasText: "Brief" })).toHaveCount(0, { timeout: 5000 });
  await page.evaluate(() => {
    const raw = document.querySelector("#raw") as HTMLDialogElement;
    raw.close();
    raw.showModal();
  });
  await expect.poll(() => toastIn(page, "One")).toBe("page");
});
