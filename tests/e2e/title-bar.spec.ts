import { expect, test, type Page } from "@playwright/test";

const url = "/playground/title-bar.html";
const bar = (page: Page) => page.locator("aster-title-bar");
const measured = (page: Page) => page.evaluate(() => document.documentElement.style.getPropertyValue("--aster-measured-title-bar"));
const insetTop = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--aster-inset-top").trim());

test.beforeEach(async ({ page }) => {
  await page.goto(url);
  await expect(bar(page).getByRole("button", { name: "Menu" })).toBeVisible();
});

test("drag regions are on the background and title, never on a container of controls", async ({ page }) => {
  const result = await page.locator("aster-title-bar").evaluate(host => {
    const marked = [...host.querySelectorAll("[data-tauri-drag-region]")];
    const interactive = "button, a, input, select, textarea, [tabindex]";
    return {
      hostMarked: host.hasAttribute("data-tauri-drag-region"),
      classes: marked.map(el => el.className),
      holdsControls: marked.filter(el => el.querySelector(interactive) || el.matches(interactive)).length,
      ancestorsOfControls: [...host.querySelectorAll(interactive)].filter(el => el.closest("[data-tauri-drag-region]")).length,
    };
  });
  expect(result.hostMarked).toBe(false);
  expect(result.classes).toEqual(["aster-title-bar-fill", "aster-title-bar-title"]);
  expect(result.holdsControls).toBe(0);
  expect(result.ancestorsOfControls).toBe(0);
});

test("a gap between controls and the reserved start inset fall through to the drag background", async ({ page }) => {
  const hit = await bar(page).evaluate(host => {
    const rect = host.getBoundingClientRect();
    const actions = host.querySelector(".aster-title-bar-actions")!.getBoundingClientRect();
    const at = (x: number) => document.elementFromPoint(x, rect.top + rect.height / 2)?.className;
    return { reserved: at(rect.left + 20), betweenTitleAndActions: at(actions.left - 4) };
  });
  expect(hit.reserved).toBe("aster-title-bar-fill");
  expect(hit.betweenTitleAndActions).toMatch(/aster-title-bar-(fill|title)/);
});

test("interactive descendants in both slots are no-drag and the regions are drag", async ({ page }) => {
  await bar(page).evaluate(host => {
    const extra = document.createElement("div");
    extra.innerHTML = `<input aria-label="Find"><a href="#x">Link</a><span tabindex="0">Focusable</span><span id="plain">Plain</span>`;
    host.querySelector(".aster-title-bar-content")!.append(...extra.children);
  });
  const regions = await bar(page).evaluate(host => {
    const region = (el: Element) => {
      const style = getComputedStyle(el);
      return style.getPropertyValue("app-region") || style.getPropertyValue("-webkit-app-region");
    };
    const interactive = [...host.querySelectorAll("button, a, input, [tabindex]")];
    return {
      supported: CSS.supports("app-region", "drag") || CSS.supports("-webkit-app-region", "drag"),
      count: interactive.length,
      interactive: interactive.map(region),
      fill: region(host.querySelector(".aster-title-bar-fill")!),
      title: region(host.querySelector(".aster-title-bar-title")!),
      plainReceivesPointer: getComputedStyle(host.querySelector("#plain")!).pointerEvents,
    };
  });
  expect(regions.count).toBeGreaterThanOrEqual(6);
  expect(regions.plainReceivesPointer).toBe("none");
  if (!regions.supported) return;
  expect(new Set(regions.interactive)).toEqual(new Set(["no-drag"]));
  expect(regions.fill).toBe("drag");
  expect(regions.title).toBe("drag");
});

test("a sticky bar publishes its bottom edge and the top inset reaches it", async ({ page }) => {
  const box = await bar(page).boundingBox();
  expect(box).not.toBeNull();
  const expected = `${Math.round(box!.y + box!.height)}px`;
  expect(await measured(page)).toBe(expected);
  expect(await insetTop(page)).toBe(expected);
  await page.evaluate(() => document.documentElement.style.setProperty("--aster-safe-top", "10px"));
  expect(await insetTop(page)).toBe(expected);
  await page.evaluate(() => document.documentElement.style.removeProperty("--aster-safe-top"));
  await page.mouse.wheel(0, 400);
  await page.evaluate(() => scrollTo(0, 400));
  expect(await measured(page)).toBe(expected);
  await bar(page).evaluate(host => { (host as HTMLElement).style.paddingBlock = "30px"; });
  await expect.poll(() => measured(page)).not.toBe(expected);
  const grown = await bar(page).boundingBox();
  expect(await measured(page)).toBe(`${Math.round(grown!.y + grown!.height)}px`);
});

test("a fixed bar below the top safe area publishes where its edge lies", async ({ page }) => {
  await bar(page).evaluate(host => { Object.assign((host as HTMLElement).style, { position: "fixed", top: "10px", insetInline: "0" }); });
  await page.evaluate(() => dispatchEvent(new Event("resize")));
  const box = await bar(page).boundingBox();
  expect(await measured(page)).toBe(`${Math.round(box!.y + box!.height)}px`);
  expect(box!.y).toBe(10);
});

test("an in-flow bar that scrolls away publishes nothing", async ({ page }) => {
  await bar(page).evaluate(host => { (host as HTMLElement).style.position = "static"; });
  await page.evaluate(() => dispatchEvent(new Event("resize")));
  expect(await measured(page)).toBe("");
  expect(await insetTop(page)).toBe("0px");
  await bar(page).evaluate(host => { (host as HTMLElement).style.position = "sticky"; });
  await page.evaluate(() => dispatchEvent(new Event("resize")));
  expect(await measured(page)).not.toBe("");
});

test("removing the bar clears the measurement", async ({ page }) => {
  expect(await measured(page)).not.toBe("");
  await bar(page).evaluate(host => host.remove());
  expect(await measured(page)).toBe("");
  expect(await insetTop(page)).toBe("0px");
});

test("two bars share the input and the last removal clears it", async ({ page }) => {
  await page.evaluate(() => {
    const second = document.createElement("aster-title-bar");
    second.id = "second";
    document.body.append(second);
  });
  await page.locator("#bar").evaluate(host => host.remove());
  expect(await measured(page)).not.toBe("");
  await page.locator("#second").evaluate(host => host.remove());
  expect(await measured(page)).toBe("");
});

test("the start and end insets reserve space", async ({ page }) => {
  const read = () => bar(page).evaluate(host => {
    const rect = host.getBoundingClientRect();
    const lead = host.querySelector(".aster-title-bar-content button, .aster-title-bar-content aster-button")!.getBoundingClientRect();
    const last = [...host.querySelectorAll(".aster-title-bar-actions aster-button")].at(-1)!.getBoundingClientRect();
    return { start: lead.left - rect.left, end: rect.right - last.right };
  });
  const reserved = await read();
  expect(reserved.start).toBeGreaterThanOrEqual(72);
  await bar(page).evaluate(host => { (host as HTMLElement).style.setProperty("--aster-title-bar-inset-start", "0px"); (host as HTMLElement).style.setProperty("--aster-title-bar-inset-end", "40px"); });
  const swapped = await read();
  expect(swapped.start).toBeLessThan(reserved.start - 60);
  expect(swapped.end).toBeGreaterThanOrEqual(reserved.end + 40);
});

test("the title is centred between slots of unequal width", async ({ page }) => {
  const offset = await bar(page).evaluate(host => {
    const rect = host.getBoundingClientRect();
    const title = host.querySelector(".aster-title-bar-title")!.getBoundingClientRect();
    return Math.abs((title.left + title.right) / 2 - (rect.left + rect.right) / 2);
  });
  // The reserved start inset is padding on one side only.
  expect(offset).toBeLessThanOrEqual(40);
});

test("an empty title falls back to a name and chrome.title hides the title", async ({ page }) => {
  await expect(bar(page)).toHaveAttribute("aria-label", "Invoices");
  await bar(page).evaluate(host => { (host as unknown as { chrome: unknown }).chrome = { title: false }; });
  await expect(bar(page).locator(".aster-title-bar-title")).toHaveCount(0);
  await expect(bar(page)).toHaveAttribute("aria-label", "Invoices");
  await bar(page).evaluate(host => { (host as unknown as { title: string }).title = ""; });
  await expect(bar(page)).toHaveAttribute("aria-label", "Title bar");
});

test("the bar follows Window Controls Overlay geometry changes", async ({ page }) => {
  await page.evaluate(() => {
    const overlay = Object.assign(new EventTarget(), { visible: true });
    Object.defineProperty(navigator, "windowControlsOverlay", { configurable: true, value: overlay });
    (window as unknown as { __overlay: typeof overlay }).__overlay = overlay;
  });
  // The page's bar connected before the stub; a new one reads it.
  await page.evaluate(() => {
    const next = document.createElement("aster-title-bar");
    next.id = "wco";
    document.body.append(next);
  });
  await expect(page.locator("#wco")).toHaveAttribute("data-overlay", "");
  expect(await page.locator("#wco").evaluate(host => getComputedStyle(host).position)).toBe("fixed");
  await page.evaluate(() => {
    const overlay = (window as unknown as { __overlay: { visible: boolean; dispatchEvent(e: Event): boolean } }).__overlay;
    overlay.visible = false;
    overlay.dispatchEvent(new Event("geometrychange"));
  });
  await expect(page.locator("#wco")).not.toHaveAttribute("data-overlay", "");
  expect(await page.locator("#wco").evaluate(host => getComputedStyle(host).position)).toBe("sticky");
});

test("the YAML composition validator accepts valid props and rejects the rest with the source position", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const stable = await import("/lib/aster-ui.js" as string);
    const preview = await import("/lib/aster-ui-preview.js" as string);
    const registry = new stable.CompositeRegistry();
    registry.model("empty", { inputs: {}, exports: {}, create: () => ({ values: {} }) });
    registry.component("TitleBar", stable.compositeElement(preview.TitleBar));
    const make = (props: unknown, sources?: unknown) => {
      const definition = { version: 1, name: "Probe", model: { type: "empty" }, children: { bar: { type: "TitleBar", props } }, layout: { child: "bar" } };
      return () => new stable.Composite(definition, registry, sources ? { sources } : undefined);
    };
    const failure = (props: unknown, sources?: unknown) => { try { make(props, sources)(); return ""; } catch (error) { return String(error); } };
    make({ title: "Invoices", chrome: { title: false } })();
    const host = document.createElement("div");
    document.body.append(host);
    const mounted = make({ title: "Invoices", chrome: { title: true } })().mount(host);
    await mounted.children.bar.ensure();
    const title = host.querySelector("aster-title-bar")?.getAttribute("aria-label");
    mounted.dispose();
    host.remove();
    return {
      title,
      props: Object.keys(stable.compositeElement(preview.TitleBar).props).sort(),
      badTitle: failure({ title: 42 }, { "definition.children.bar.props.title": { file: "bar.ui.yaml", line: 5, column: 14 } }),
      badChrome: failure({ chrome: { title: "yes" } }),
      unknownChrome: failure({ chrome: { align: "start" } }),
      unknownProp: failure({ typo: true }),
      badView: failure({ content: "text" }),
    };
  });
  expect(result.title).toBe("Invoices");
  expect(result.props).toEqual(["actions", "chrome", "content", "title"]);
  expect(result.badTitle).toContain("bar.ui.yaml:5:14");
  expect(result.badTitle).toContain("children.bar.props.title");
  for (const message of [result.badChrome, result.unknownChrome, result.unknownProp, result.badView]) expect(message).not.toBe("");
});
