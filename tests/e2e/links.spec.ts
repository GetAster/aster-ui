// Library-rendered links are plain anchors in light DOM. An application that
// opens external links in the system browser (a Tauri shell, for example)
// intercepts clicks on anchors, so the library must not navigate by script.
import type { Page } from "@playwright/test";
import { expect, pageUrl, test } from "./cdp";

async function mount(page: Page): Promise<void> {
  await page.goto(pageUrl("/playground/composition.html"));
  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const host = document.createElement("div");
    host.id = "link-host";
    document.body.append(host);
    const sidebar = document.createElement("aster-sidebar") as HTMLElement & Record<string, unknown>;
    sidebar.id = "link-sidebar";
    sidebar.label = "Links";
    sidebar.items = [{ id: "docs", label: "Docs", href: "https://example.com/docs" }, { id: "local", label: "Local", href: "/guide/" }];
    const crumbs = document.createElement("aster-breadcrumbs") as HTMLElement & Record<string, unknown>;
    crumbs.id = "link-crumbs";
    crumbs.items = [{ id: "root", label: "Home", href: "https://example.com/" }, { id: "here", label: "Here" }];
    const menu = document.createElement("aster-menu");
    menu.id = "link-menu";
    const anchor = document.createElement("button");
    anchor.id = "link-menu-anchor";
    anchor.textContent = "Open";
    anchor.style.cssText = "position:fixed; left:420px; top:120px;";
    host.append(sidebar, crumbs, anchor, menu);
    const email = document.createElement("div");
    email.id = "link-field";
    host.append(email);
    lib.render(lib.presentField({ field: { name: "email", type: "Edm.String" }, name: "email", value: "ada@aster.example", key: "1", entity: {} }, { treatment: "email" }), email);
    // Recorded after the library's own handlers; a click is then stopped from leaving the page.
    const w = window as unknown as { linkProbe: { opened: number; prevented: boolean[] } };
    w.linkProbe = { opened: 0, prevented: [] };
    window.open = () => { w.linkProbe.opened++; return null; };
    document.addEventListener("click", event => { w.linkProbe.prevented.push(event.defaultPrevented); event.preventDefault(); });
  });
}

const probe = (page: Page) => page.evaluate(() => (window as unknown as { linkProbe: { opened: number; prevented: boolean[] } }).linkProbe);

async function expectLightAnchor(page: Page, selector: string, href: string): Promise<void> {
  const anchor = page.locator(selector);
  await expect(anchor).toHaveAttribute("href", href);
  expect(await anchor.evaluate(node => ({ tag: node.tagName, light: node.getRootNode() === document, shadow: Boolean(node.closest("aster-sidebar, aster-breadcrumbs, aster-menu")?.shadowRoot) }))).toEqual({ tag: "A", light: true, shadow: false });
}

test("field email links, sidebar and breadcrumb hrefs and menu links are light-DOM anchors that no script follows", async ({ page }) => {
  await mount(page);
  await expectLightAnchor(page, "#link-field a", "mailto:ada@aster.example");
  await expectLightAnchor(page, '#link-sidebar a[href="https://example.com/docs"]', "https://example.com/docs");
  await expectLightAnchor(page, '#link-sidebar a[href="/guide/"]', "/guide/");
  await expectLightAnchor(page, "#link-crumbs a", "https://example.com/");
  await page.evaluate(() => {
    (document.getElementById("link-menu") as HTMLElement & { openFrom(anchor: HTMLElement, items: unknown[], label: string): void })
      .openFrom(document.getElementById("link-menu-anchor")!, [{ kind: "link", label: "Contact", href: "mailto:help@example.com" }], "Open");
  });
  await expectLightAnchor(page, '#link-menu a[role="menuitem"]', "mailto:help@example.com");

  // The menu closes on any outside click, so its link is followed first.
  for (const selector of ['#link-menu a[role="menuitem"]', "#link-field a", '#link-sidebar a[href^="https"]', '#link-sidebar a[href="/guide/"]', "#link-crumbs a"]) await page.locator(selector).click();
  const result = await probe(page);
  expect(result.opened).toBe(0);
  expect(result.prevented).toEqual(result.prevented.map(() => false));
  expect(result.prevented.length).toBe(5);
});

test("markdown renders http, https and mailto links as anchors and drops other schemes", async ({ page }) => {
  await mount(page);
  const html = await page.evaluate(async () => {
    const preview = await import("/lib/aster-ui-rich-text.js" as string);
    return preview.markdownToHtml("[web](https://example.com/a) [mail](mailto:ada@example.com) [bad](javascript:alert(1))");
  });
  expect(html).toContain('<a href="https://example.com/a" rel="noopener noreferrer">web</a>');
  expect(html).toContain('<a href="mailto:ada@example.com" rel="noopener noreferrer">mail</a>');
  expect(html).not.toContain("javascript:");
  expect(html).not.toContain("onclick");
});
