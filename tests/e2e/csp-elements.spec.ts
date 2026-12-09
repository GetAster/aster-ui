// Library elements cold-loaded under a strict Content-Security-Policy
// (`style-src-attr 'none'`): none may write a style attribute, and the
// geometry they used to get from one must still hold. Playground pages carry
// their own inline <style>/<script>; only style-src-attr is counted here.
// Run with `playwright test --config playwright.csp.config.ts`.
import { createHash } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { NOW } from "./fixtures.ts";

declare global {
  interface Window {
    __attrViolations: string[];
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__attrViolations = [];
    document.addEventListener("securitypolicyviolation", (e) => {
      // WebKit reports its own styling of a native <select>, which no Aster code writes.
      if (e.effectiveDirective === "style-src-attr" && !(e.target instanceof HTMLSelectElement)) window.__attrViolations.push(`${(e.target as Element | null)?.outerHTML?.slice(0, 160)} ${e.sample}`);
    });
  });
});

/**
 * Opens a playground page whose inline import map and <style> are allowed by
 * hash, so the page runs; style attributes stay blocked (`style-src-attr 'none'`).
 */
async function playground(page: Page, path: string): Promise<void> {
  const pathname = new URL(path, "http://localhost").pathname;
  await page.route((u) => u.pathname === pathname, async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    const hashes = (tag: string) =>
      [...html.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "g"))]
        .filter((m) => m[1]!.trim() !== "" && !/\ssrc=/.test(m[0]))
        .map((m) => `'sha256-${createHash("sha256").update(m[1]!).digest("base64")}'`)
        .join(" ");
    const policy = (response.headers()["content-security-policy"] ?? "")
      .replace("style-src 'self'", `style-src 'self' ${hashes("style")}`)
      .replace("script-src 'self'", `script-src 'self' ${hashes("script")}`);
    await route.fulfill({ response, body: html, headers: { ...response.headers(), "content-security-policy": policy } });
  });
  await page.goto(path);
}

const attrViolations = (page: Page) => page.evaluate(() => window.__attrViolations);
const expectNoAttrViolations = async (page: Page) => expect(await attrViolations(page), "style attributes were blocked").toEqual([]);
const box = async (el: Locator) => (await el.boundingBox())!;

test("a grid with frozen columns keeps its frozen offset while scrolling, and writes no style attribute", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await page.goto(`/?memory&debug&clients=2000&time=300&now=${NOW}#time`);
  await expect(page.locator(".aster-grid-row[data-key]").first()).toBeVisible();
  const scroll = page.locator(".aster-grid-scroll");
  await scroll.evaluate((el) => (el.scrollLeft = 160));
  await expect
    .poll(() => page.evaluate(() => {
      const left = document.querySelector(".aster-grid-scroll")!.getBoundingClientRect().left;
      return [...document.querySelectorAll(".aster-grid-row[data-key] [aria-colindex='2']")].slice(0, 4).map((c) => Math.round(c.getBoundingClientRect().left - left));
    }))
    .toEqual([140, 140, 140, 140]);
  // The virtual-scroll spacers take their height from CSSOM too.
  expect(await page.locator(".aster-grid-spacer").first().evaluate((el) => (el as HTMLElement).style.height)).toMatch(/px$/);
  await expectNoAttrViolations(page);
});

test("a grouped grid indents each level and writes no style attribute", async ({ page }) => {
  await playground(page, "/playground/reporting.html?debug&devices=240");
  await expect(page.locator(".aster-grid-summary dd").first()).toHaveText("240");
  await page.getByRole("combobox", { name: "Grouping levels", exact: true }).click();
  await page.getByRole("listbox", { name: "Grouping levels", exact: true }).getByRole("option", { name: "Platform → Online → Site", exact: true }).click();
  const group = (path: readonly unknown[]) => page.locator(`.aster-grid-group[data-key=${JSON.stringify(`g:${JSON.stringify(path)}`)}]`);
  await expect(group(["Linux"])).toBeVisible();
  await group(["Linux"]).getByRole("gridcell").click();
  await expect(group(["Linux"])).toHaveAttribute("aria-expanded", "true");
  const nested = page.locator(".aster-grid-group[aria-level='2']").first();
  await expect(nested).toBeVisible();
  const [top, inner] = [await box(group(["Linux"]).locator(".aster-grid-group-label")), await box(nested.locator(".aster-grid-group-label"))];
  expect(inner.x - top.x, "a nested group is indented one level (16px) past its parent").toBeGreaterThanOrEqual(16);
  await expectNoAttrViolations(page);
});

test("form controls, sliders and meters place their parts from custom properties", async ({ page }) => {
  await playground(page, "/playground/control-states.html");
  await expect(page.locator("#measures")).toHaveAttribute("data-ready", "true");
  await page.evaluate(() => {
    document.querySelector("#measures")!.replaceChildren();
    const lab = document.createElement("div");
    lab.id = "lab";
    lab.style.width = "520px";
    document.body.prepend(lab);
    const slider = Object.assign(document.createElement("aster-slider"), { label: "Volume", labelled: true, value: 25, min: 0, max: 100, step: 5, ticks: [0, 50, 100] });
    slider.id = "slider";
    const meter = Object.assign(document.createElement("aster-meter"), { label: "Spent", value: 50, min: 0, max: 100, low: 25, high: 75 });
    meter.id = "meter";
    lab.append(slider, meter);
  });
  const rail = page.locator("#slider .aster-slider-rail");
  const thumb = page.locator("#slider").getByRole("slider", { name: "Volume" });
  await expect(thumb).toBeVisible();
  await expect
    .poll(async () => {
      const [r, t] = [await box(rail), await box(thumb)];
      return Math.round(((t.x + t.width / 2 - r.x) / r.width) * 100);
    })
    .toBe(25);
  await thumb.focus();
  await page.keyboard.press("End");
  await expect
    .poll(async () => {
      const [r, t] = [await box(rail), await box(thumb)];
      return Math.round(((t.x + t.width / 2 - r.x) / r.width) * 100);
    })
    .toBe(100);
  const ticks = page.locator("#slider .aster-slider-tick");
  await expect(ticks).toHaveCount(3);
  const [r, mid] = [await box(rail), await box(ticks.nth(1))];
  expect(Math.abs(mid.x + mid.width / 2 - (r.x + r.width / 2))).toBeLessThan(2);

  const track = page.locator("#meter .aster-meter-track");
  const bar = page.locator("#meter .aster-meter-bar");
  await expect
    .poll(async () => {
      const [t, b] = [await box(track), await box(bar)];
      return Math.round((b.width / t.width) * 100);
    })
    .toBe(50);
  const edges = page.locator("#meter .aster-meter-edge");
  await expect(edges).toHaveCount(2);
  const [t, first] = [await box(track), await box(edges.first())];
  expect(Math.abs(first.x - (t.x + t.width * 0.25))).toBeLessThan(3);
  await expectNoAttrViolations(page);
});

test("a form lays its controls out by span and columns", async ({ page }) => {
  await page.goto(`/?memory&debug&clients=2000&time=200&now=${NOW}#project/1`);
  const grid = page.locator(".aster-form-grid").first();
  await expect(grid).toBeVisible();
  expect(await grid.evaluate((el) => (el as HTMLElement).style.getPropertyValue("--columns"))).not.toBe("");
  const spans = await grid.evaluate((el) => [...el.children].map((c) => (c as HTMLElement).style.getPropertyValue("--span")));
  expect(spans.some((s) => Number(s) > 1), "some field spans several columns").toBe(true);
  const wide = grid.locator(":scope > *").nth(spans.findIndex((s) => Number(s) > 1));
  const [g, w] = [await box(grid), await box(wide)];
  expect(w.width).toBeGreaterThan(g.width / 2);
  await expectNoAttrViolations(page);
});

test("a list editor, a tile grid and a tree picker render without a style attribute", async ({ page }) => {
  await playground(page, "/playground/list-editor.html");
  const rows = page.locator("#fields .aster-list-edit-row[data-id]");
  await expect(rows).toHaveCount(3);
  const columns = await page.locator("#fields .aster-list-edit").evaluate((el) => (el as HTMLElement).style.getPropertyValue("--list-columns"));
  expect(columns).not.toBe("");
  // The row's cells line up in the declared tracks: one cell per track, side by side.
  const cells = rows.first().locator(":scope > [role=gridcell]");
  const xs = await cells.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)));
  expect(new Set(xs).size, "cells sit in separate columns").toBe(xs.length);
  await expectNoAttrViolations(page);

  await playground(page, "/playground/tiles.html?debug");
  const tiles = page.getByRole("grid", { name: "Files in Home" }).getByRole("gridcell");
  await expect(tiles).toHaveCount(6);
  const documents = page.getByRole("grid", { name: /Files in/ }).getByRole("gridcell", { name: "Documents", exact: true });
  await expect.poll(() => documents.evaluate((el) => Math.abs(el.clientWidth - el.clientHeight))).toBeLessThan(2);
  await expectNoAttrViolations(page);
});

test("the navigator renders its columns and anchored popovers without a style attribute", async ({ page }) => {
  await playground(page, "/playground/data-navigator.html");
  await page.locator("#layout").getByRole("combobox").click();
  await page.locator("#layout").getByRole("option", { name: "Expandable regions", exact: true }).click();
  const first = page.locator('[data-occurrence="projects"] tbody > tr').first();
  await expect(first).toContainText("Spring launch");
  const header = page.locator('[data-occurrence="projects"] thead th').first();
  const cell = first.locator("td").first();
  const [h, c] = [await box(header), await box(cell)];
  expect(Math.abs(h.x - c.x), "a header sits over its column").toBeLessThan(2);
  await expectNoAttrViolations(page);
});


for (const allowBlob of [true, false]) test(`resolved rich media respects img-src blob: ${allowBlob ? "allowed" : "blocked"}`, async ({ page }) => {
  if (!allowBlob) await page.route("**/lib/aster-ui.css", async route => {
    const response = await route.fetch();
    const csp = response.headers()["content-security-policy"]!;
    await route.fulfill({ response, headers: { ...response.headers(), "content-security-policy": csp.replace(" data: blob:;", " data:;") } });
  });
  const response = await page.goto("/lib/aster-ui.css", { waitUntil: "domcontentloaded" });
  expect(response?.headers()["content-security-policy"]?.includes("img-src 'self' data: blob:")).toBe(allowBlob);
  await page.evaluate(async () => {
    await import("/lib/aster-ui-rich-text.js" as string);
    const element = document.createElement("aster-rich-text");
    Object.assign(element, { formats: ["image"], settings: { label: "Draft with image" }, attachments: {
      referenceSchemes: ["attachment"],
      upload: async (file: File) => { (window as any).uploadedImage = file; return "attachment:pixel"; },
      resolve: () => (window as any).uploadedImage,
    } });
    document.body.append(element);
  });
  const editor = page.getByRole("textbox", { name: "Draft with image" });
  await expect(editor).toBeVisible();
  await editor.evaluate(async node => {
    const bytes = Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), char => char.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], "pixel.gif", { type: "image/gif" }));
    const event = new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true });
    if (!event.clipboardData?.files.length) Object.defineProperty(event, "clipboardData", { value: transfer });
    node.dispatchEvent(event);
  });
  const image = editor.locator("img");
  if (allowBlob) {
    await expect(image).toHaveAttribute("src", /^blob:/);
    await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(1);
  } else {
    await expect(editor.getByText("pixel.gif · Image unavailable")).toBeVisible();
    await expect(page.getByRole("status")).toContainText("1 image could not be loaded.");
  }
});
