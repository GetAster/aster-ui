import { expect, test, pageUrl } from "./cdp.ts";
import type { ConversationReader } from "@getaster/elements-preview";

const demo = "/playground/conversation-composer.html";
const draftLabel = "Reply to Invoice export";
const modeKey = "aster-conversation:composer-mode";
let savedMode: string | null | undefined;

test.beforeEach(async ({ page }) => {
  savedMode = undefined;
  await page.goto(pageUrl(demo));
  savedMode = await page.evaluate(key => {
    const value = localStorage.getItem(key);
    localStorage.removeItem(key);
    return value;
  }, modeKey);
  if (savedMode !== null) await page.reload();
});

test.afterEach(async ({ page }) => {
  if (savedMode === undefined) return;
  await page.evaluate(({ key, value }) => {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  }, { key: modeKey, value: savedMode });
});

test("rich text and source share one draft through focus and sending", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", error => errors.push(error));
  const rich = page.locator("aster-rich-text").getByRole("textbox", { name: draftLabel });
  const source = page.locator("textarea[aria-label='Reply to Invoice export']");
  await expect(rich).toBeVisible();
  await rich.focus();
  await page.getByRole("button", { name: "Bold", exact: true }).click();
  await page.keyboard.insertText("Checking your invoice.");
  const toSource = page.getByRole("button", { name: "Switch to Markdown source" });
  await toSource.click();
  await expect(source).toHaveValue("**Checking your invoice.**");

  const code = "  status ok\n    next line";
  const draft = `### Result\n\n**Valid** and ~~old~~.\n\n- Step one\n- Step two\n\n\`\`\`\n${code}\n\`\`\``;
  await source.fill(draft);
  await page.getByRole("button", { name: "Switch to rich text" }).click();
  await expect(rich.locator("s")).toHaveText("old");
  await toSource.click();
  await expect(source).toHaveValue(draft);
  await page.getByRole("button", { name: "Switch to rich text" }).click();
  await rich.locator("p").filter({ hasText: "Valid" }).click();
  await page.keyboard.press("End");
  await page.keyboard.insertText(" Ready.");
  await toSource.click();
  const edited = await source.inputValue();
  expect(edited).toContain("Ready.");
  expect(edited).toContain(code);
  await page.getByRole("button", { name: "Switch to rich text" }).click();
  const expand = page.getByRole("button", { name: "Open focused composer" });
  await expand.click();
  const dialog = page.getByRole("dialog", { name: "Invoice export" });
  await expect(dialog.locator("aster-rich-text").getByRole("textbox")).toBeFocused();
  await dialog.getByRole("button", { name: "Switch to Markdown source" }).click();
  const focusedSource = dialog.getByRole("textbox", { name: draftLabel });
  await expect(focusedSource).toHaveValue(edited);
  await focusedSource.fill(edited + "\n\nAnything else?");
  await focusedSource.press("Escape");
  await expect(source).toHaveValue(edited + "\n\nAnything else?");
  await expect(expand).toBeFocused();
  await source.press("ControlOrMeta+Enter");
  const sent = page.locator(".ac-main article").last();
  await expect(sent.locator("strong").last()).toHaveText("Valid");
  await expect(sent.locator("pre")).toHaveJSProperty("textContent", code);
  await expect(source).toBeEmpty();
  expect(errors).toEqual([]);
});

test("the mode selected inline or in focus survives a reload", async ({ page }) => {
  await page.getByRole("button", { name: "Switch to Markdown source" }).click();
  await page.reload();
  const inline = page.locator(".ac-main");
  await expect(inline.locator("textarea")).toBeVisible();
  await inline.getByRole("button", { name: "Open focused composer" }).click();
  const dialog = page.getByRole("dialog", { name: "Invoice export" });
  await expect(dialog.locator("textarea")).toBeVisible();
  await dialog.getByRole("button", { name: "Switch to rich text" }).click();
  await expect(dialog.locator("aster-rich-text")).toBeVisible();
  await page.reload();
  await expect(inline.locator("aster-rich-text")).toBeVisible();
});

test("rich and Markdown share one editor frame and focus ring", async ({ page }) => {
  const form = page.locator(".ac-main .ac-composer");
  const frame = form.locator(".ac-compose-editor");
  const rich = frame.getByRole("textbox", { name: draftLabel });
  await expect(form).toHaveCSS("border-top-width", "0px");
  await expect(frame).toHaveCSS("border-top-width", "1px");
  await expect(frame.locator(".aster-rich-text")).toHaveCSS("border-top-width", "0px");
  await expect(frame.getByRole("button", { name: /Send reply/ })).toHaveCount(0);
  await rich.click();
  await expect(rich).toBeFocused();
  await expect(rich).toHaveCSS("outline-style", "none");
  const wordgard = frame.locator("wordgard-editor");
  await expect(wordgard).toHaveCSS("border-top-width", "0px");
  await expect(wordgard).toHaveCSS("outline-style", "none");
  await expect(frame).toHaveCSS("outline-style", "solid");
  const color = await frame.evaluate(node => getComputedStyle(node).outlineColor);

  await form.getByRole("button", { name: "Switch to Markdown source" }).click();
  await form.getByRole("button", { name: "Switch to rich text" }).press("Shift+Tab");
  const source = frame.locator("textarea");
  await expect(source).toBeFocused();
  await expect(source).toHaveCSS("outline-style", "none");
  await expect(frame).toHaveCSS("outline-style", "solid");
  await expect(frame).toHaveCSS("outline-color", color);
});

test("hosts can turn the rich editor, focus and the composer off", async ({ page }) => {
  const reader = page.locator("aster-conversation-reader");
  await reader.evaluate(node => { (node as ConversationReader).composer = { richText: false }; });
  const source = page.getByRole("textbox", { name: draftLabel });
  await expect(source).toHaveAttribute("placeholder", "Write in Markdown…");
  await expect(page.getByRole("button", { name: "Open focused composer" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Switch to/ })).toHaveCount(0);
  await source.fill("A retained draft.");
  await reader.evaluate(node => { (node as ConversationReader).composer = false; });
  await expect(source).toHaveCount(0);
  await reader.evaluate(node => { (node as ConversationReader).composer = { richText: true, formats: ["bold"] }; });
  await expect(page.locator("aster-rich-text").getByRole("textbox")).toHaveText("A retained draft.");
  await expect(page.getByRole("button", { name: "Bold", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Italic", exact: true })).toHaveCount(0);
});

test("the secondary action switches drafting modes without sending", async ({ page }) => {
  await page.locator("aster-conversation-reader").evaluate(async node => {
    const { command } = await import("/lib/aster-ui.js" as string) as typeof import("@getaster/data");
    const reader = node as ConversationReader;
    const base = { richText: true, focus: true };
    const back = command({ label: "Back to reply", run: () => {
      reader.composer = { ...base, secondaryAction: note };
    } });
    const note = command({ label: "Add internal note", run: () => {
      reader.composer = { ...base, secondaryAction: back, draftLabel: "Internal note", tone: "caution", sendLabel: "Save internal note" };
    } });
    reader.composer = { ...base, secondaryAction: note };
  });
  const reply = page.getByRole("textbox", { name: draftLabel });
  await reply.focus();
  await page.keyboard.insertText("A retained draft");
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeEnabled();
  const entryCount = await page.locator(".ac-main article").count();
  await page.getByRole("button", { name: "Add internal note" }).click();
  await expect(page.locator(".ac-main article")).toHaveCount(entryCount);
  await expect(page.getByRole("textbox", { name: "Internal note" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
  await expect(page.locator(".ac-main .ac-composer")).toHaveAttribute("data-tone", "caution");
  await expect(page.getByRole("button", { name: "Save internal note" })).toBeVisible();
  await page.getByRole("button", { name: "Open focused composer" }).click();
  const dialog = page.getByRole("dialog", { name: "Invoice export" });
  await expect(dialog.getByRole("button", { name: "Save internal note" })).toBeVisible();
  await dialog.getByRole("button", { name: "Back to reply" }).click();
  await expect(dialog.getByRole("textbox", { name: draftLabel })).toHaveText("A retained draft");
  await expect(dialog.getByRole("button", { name: "Send reply" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Open focused composer" })).toHaveCount(0);
});

test("unsupported source stays editable and raw HTML renders as text", async ({ page }) => {
  await page.getByRole("button", { name: "Switch to Markdown source" }).click();
  const source = page.getByRole("textbox", { name: draftLabel });
  const draft = "<em>Read this literally</em>\n\n\`\`\`sh\n  printf hello\n\`\`\`";
  await source.fill(draft);
  await expect(page.getByRole("button", { name: "Switch to rich text" })).toBeDisabled();
  await expect(source).toHaveValue(draft);
  await page.getByRole("button", { name: /Send reply/ }).click();
  const sent = page.locator(".ac-main article").last();
  await expect(sent).toContainText("<em>Read this literally</em>");
  await expect(sent.locator("em")).toHaveCount(0);
  await expect(sent.locator("pre")).toHaveJSProperty("textContent", "  printf hello");
});
