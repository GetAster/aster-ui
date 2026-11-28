// The `styles` directive under a strict style CSP: properties are set through
// the CSSOM from the first render, never as attribute text.
import { expect, test, type Page } from "@playwright/test";

interface Probe {
  render(entries: Record<string, string | null | undefined | false>, tag?: string): void;
  host: HTMLElement;
}

declare global {
  interface Window {
    probe: Probe;
    __attr: string[];
  }
}

async function mount(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.__attr = [];
    document.addEventListener("securitypolicyviolation", (e) => e.effectiveDirective === "style-src-attr" && window.__attr.push(e.sample));
  });
  await page.goto("/playground/composition.html");
  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const root = document.createElement("div");
    document.body.append(root);
    window.probe = {
      host: root,
      render(entries, tag = "div") {
        const view = tag === "div"
          ? lib.html`<div id="target" ${lib.styles(entries)}>x</div>`
          : lib.html`<section id="target" ${lib.styles(entries)}>x</section>`;
        lib.render(view, root);
      },
    };
  });
}

const read = (page: Page, name: string) => page.locator("#target").evaluate((el, n) => (el as HTMLElement).style.getPropertyValue(n), name);

test("sets properties on the first render, with no style attribute text and no violation", async ({ page }) => {
  await mount(page);
  await page.evaluate(() => window.probe.render({ "anchor-name": "--a", "--w": "12px", "grid-template-columns": "1fr 2fr" }));
  expect(await read(page, "anchor-name")).toBe("--a");
  expect(await read(page, "--w")).toBe("12px");
  expect(await read(page, "grid-template-columns")).toBe("1fr 2fr");
  expect(await page.evaluate(() => window.__attr)).toEqual([]);
  // The CSSOM write shows in the serialised attribute without being a blocked parse.
  expect(await page.locator("#target").getAttribute("style")).toContain("anchor-name: --a");
});

test("re-render updates changed values and removes keys no longer given", async ({ page }) => {
  await mount(page);
  await page.evaluate(() => window.probe.render({ "anchor-name": "--a", "--w": "1px" }));
  await page.evaluate(() => window.probe.render({ "anchor-name": "--b" }));
  expect(await read(page, "anchor-name")).toBe("--b");
  expect(await read(page, "--w")).toBe("");
  await page.evaluate(() => window.probe.render({ "anchor-name": null, "--w": undefined }));
  expect(await read(page, "anchor-name")).toBe("");
  expect(await page.locator("#target").evaluate((el) => el.getAttribute("style") ?? "")).toBe("");
});

test("values the host set are preserved, including one it overwrote after the directive wrote it", async ({ page }) => {
  await mount(page);
  await page.evaluate(() => window.probe.render({ "anchor-name": "--a" }));
  await page.locator("#target").evaluate((el) => {
    (el as HTMLElement).style.setProperty("--host", "kept");
    (el as HTMLElement).style.setProperty("color", "rgb(0, 128, 0)");
  });
  await page.evaluate(() => window.probe.render({ "anchor-name": "--b", "--w": "3px" }));
  expect(await read(page, "--host")).toBe("kept");
  expect(await read(page, "color")).toBe("rgb(0, 128, 0)");
  await page.evaluate(() => window.probe.render({}));
  expect(await read(page, "--host")).toBe("kept");
  expect(await read(page, "color")).toBe("rgb(0, 128, 0)");
  expect(await read(page, "anchor-name")).toBe("");

  // The host took over a property the directive had written: removing the entry leaves the host's value.
  await page.evaluate(() => window.probe.render({ "--w": "3px" }));
  await page.locator("#target").evaluate((el) => (el as HTMLElement).style.setProperty("--w", "host"));
  await page.evaluate(() => window.probe.render({}));
  expect(await read(page, "--w")).toBe("host");
});

test("a template change builds a new element that gets its own properties", async ({ page }) => {
  await mount(page);
  await page.evaluate(() => window.probe.render({ "anchor-name": "--a" }));
  await page.evaluate(() => window.probe.render({ "position-anchor": "--a" }, "section"));
  expect(await page.locator("section#target").count()).toBe(1);
  expect(await read(page, "position-anchor")).toBe("--a");
  expect(await read(page, "anchor-name")).toBe("");
  await page.evaluate(() => window.probe.render({ "position-anchor": "--a" }, "div"));
  expect(await read(page, "position-anchor")).toBe("--a");
});
