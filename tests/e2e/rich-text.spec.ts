import { expect, test, type Page } from "@playwright/test";
import type { EditModel } from "@getaster/data";
import type { Form } from "@getaster/elements";


/**
 * Inserts text as typing would, after the editor has drawn its selection.
 * Wordgard handles a key at once but, in Firefox, puts the browser selection
 * in place a frame later; Playwright's insertText reads that selection, and
 * arrives sooner than any person types.
 */
async function insertText(page: Page, text: string): Promise<void> {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.keyboard.insertText(text);
}

test("Wordgard edits through Form, obeys read-only and restores saved text", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", error => errors.push(error));
  await page.goto("/playground/rich-text.html");
  const summary = page.getByRole("textbox", { name: "Summary" });
  const field = page.locator("aster-rich-text").filter({ has: summary });
  await expect(summary).toHaveAccessibleDescription(/short description/);
  await expect(field.getByRole("button", { name: "Bold" })).toBeVisible();
  await expect(field.getByRole("button", { name: "Code block" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Numbered list" })).toHaveCount(1);

  await page.getByRole("button", { name: "Make read-only" }).click();
  await expect(summary).toHaveAttribute("aria-readonly", "true");
  await expect(field.getByRole("button")).toHaveCount(0);
  await summary.focus();
  await insertText(page, "Blocked.");
  await expect(summary).not.toContainText("Blocked.");
  await page.getByRole("button", { name: "Edit article" }).click();
  await expect(summary).toHaveAttribute("contenteditable", "true");

  await summary.focus();
  await page.keyboard.press("End");
  await field.getByRole("button", { name: "Bold" }).click();
  await insertText(page, " Important.");
  await expect(summary.locator("strong")).toHaveText(["Billing", " Important."]);
  await page.getByRole("button", { name: "Save article" }).click();
  await expect(page.getByText("Article saved.")).toBeVisible();

  await summary.focus();
  await page.keyboard.press("End");
  await insertText(page, " Draft.");
  await expect(summary).toContainText("Draft.");
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(summary).not.toContainText("Draft.");
  await expect(summary).toContainText("Important.");

  await summary.focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await expect(summary).toHaveText("");
  await page.getByRole("button", { name: "Save article" }).click();
  await expect(summary).toHaveAttribute("aria-invalid", "true");
  await expect(summary).toHaveAccessibleDescription(/Write a short summary/);
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(summary).toHaveAttribute("aria-invalid", "false");
  expect(errors).toEqual([]);
});

test("a rich Form field can undo and redo heading changes and keep code whitespace", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", error => errors.push(error));
  await page.goto("/playground/rich-text.html");
  const instructions = page.getByRole("textbox", { name: "Instructions" });
  const field = page.locator("aster-rich-text").filter({ has: instructions });
  const undo = field.getByRole("button", { name: "Undo", exact: true });
  const redo = field.getByRole("button", { name: "Redo", exact: true });
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();
  await instructions.focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await insertText(page, "Invoice check");
  const style = field.getByRole("button", { name: /^Text style/ });
  await style.press("Enter");
  await expect(page.getByRole("menuitemradio", { name: "Paragraph" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitemradio", { name: "Heading 2" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(instructions.locator("h2")).toHaveText("Invoice check");
  await expect(style).toHaveAttribute("aria-expanded", "false");
  await undo.click();
  await expect(instructions.locator("h2")).toHaveCount(0);
  await redo.click();
  await expect(instructions.locator("h2")).toHaveText("Invoice check");

  await instructions.focus();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await insertText(page, "curl --head https://example.invalid");
  await field.getByRole("button", { name: "Code block" }).click();
  await expect(instructions.locator("pre")).toHaveText("curl --head https://example.invalid");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await insertText(page, "  Exit code 0");
  const savedCode = "<h2>Invoice check</h2><pre>curl --head https://example.invalid\n  Exit code 0</pre>";
  await expect(field).toHaveJSProperty("value", savedCode);
  await page.getByRole("button", { name: "Save article" }).click();
  await expect(page.getByText("Article saved.")).toBeVisible();
  await instructions.focus();
  await page.keyboard.press("End");
  await insertText(page, " draft");
  await expect(instructions).toContainText("draft");
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(instructions).not.toContainText("draft");
  await expect(field).toHaveJSProperty("value", savedCode);
  await page.locator("aster-form").evaluate(async element => {
    const form = element as Form;
    const edit = form.model!;
    const key = edit.key.peek()!;
    await edit.ctx.reload(edit.entitySet, key);
    const reopened = new (edit.constructor as typeof EditModel)(edit.ctx, edit.entitySet, key);
    form.model = reopened;
  });
  await expect(field).toHaveJSProperty("value", savedCode);
  await expect(instructions.locator("pre")).toContainText("Exit code 0");
  expect(errors).toEqual([]);
});

test("keyboard formatting keeps the selection and Form describes saved text as prose", async ({ page }) => {
  await page.goto("/playground/rich-text.html");
  const summary = page.getByRole("textbox", { name: "Summary" });
  const field = page.locator("aster-rich-text").filter({ has: summary });
  const toolbar = field.getByRole("toolbar", { name: "Text formatting" });
  const bold = toolbar.getByRole("button", { name: "Bold" });
  const italic = toolbar.getByRole("button", { name: "Italic" });
  const clear = toolbar.getByRole("button", { name: "Clear inline formatting" });

  await summary.focus();
  await page.keyboard.press("ControlOrMeta+a");
  await insertText(page, "ABCD");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Alt+F10");
  await expect(bold).toBeFocused();
  await expect(toolbar.locator("[tabindex='0']")).toHaveCount(1);
  await page.keyboard.press("Tab");
  await expect(summary).toBeFocused();
  await page.keyboard.press("Alt+F10");
  await page.keyboard.press("ArrowRight");
  await expect(italic).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(bold).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(summary).toBeFocused();
  await expect(field).toHaveJSProperty("value", "<p><strong>ABCD</strong></p>");

  await page.keyboard.press("End");
  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press("Alt+F10");
  await page.keyboard.press("End");
  await expect(clear).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(summary).toBeFocused();
  await page.keyboard.press("Alt+F10");
  await expect(clear).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(field).toHaveJSProperty("value", "<p><strong>AB</strong>CD</p>");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(field).toHaveJSProperty("value", "<p><strong>ABCD</strong></p>");

  const saved = "Find and save a copy of an invoice from Billing.";
  await expect(summary).toHaveAccessibleDescription(`A short description for search results. Changed, not saved yet; was ${saved}`);
  await expect(page.getByRole("button", { name: `Revert Summary to ${saved}` })).toBeVisible();
});

test("pasting formatted mail keeps its content through Undo, Redo and Save", async ({ page }) => {
  await page.goto("/playground/rich-text.html");
  const instructions = page.getByRole("textbox", { name: "Instructions" });
  const field = page.locator("aster-rich-text").filter({ has: instructions });
  await instructions.focus();
  const previous = await field.evaluate(element => (element as HTMLElement & { value: string }).value);
  await page.keyboard.press("ControlOrMeta+a");
  await instructions.evaluate(element => {
    const selection = document.getSelection()!.getRangeAt(0);
    const range = new StaticRange({
      startContainer: selection.startContainer, startOffset: selection.startOffset,
      endContainer: selection.endContainer, endOffset: selection.endOffset,
    });
    const transfer = new DataTransfer();
    transfer.setData("text/plain", "From support: Save the invoice.\nThen check the status.");
    transfer.setData("text/html", '<p class="MsoNormal" style="color:#4472c4">From support: <b>Save the invoice.</b></p>'
      + '<p class="MsoNormal" style="margin:0">Then <i style="color:red">check</i> <span style="font-weight:700;color:blue">the</span> status.</p>');
    const paste = new InputEvent("beforeinput", {
      bubbles: true, cancelable: true, inputType: "insertFromPaste", dataTransfer: transfer, targetRanges: [range],
    });
    // WebKit's InputEvent constructor drops dataTransfer and targetRanges; a real paste carries both.
    if (!paste.dataTransfer) Object.defineProperty(paste, "dataTransfer", { value: transfer });
    if (!paste.getTargetRanges().length) Object.defineProperty(paste, "getTargetRanges", { value: () => [range] });
    element.dispatchEvent(paste);
  });
  const pasted = "<p>From support: <strong>Save the invoice.</strong></p><p>Then <em>check</em> <strong>the</strong> status.</p>";
  await expect(field).toHaveJSProperty("value", pasted);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(field).toHaveJSProperty("value", previous);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(field).toHaveJSProperty("value", pasted);
  await page.getByRole("button", { name: "Save article" }).click();
  await expect(page.getByText("Article saved.")).toBeVisible();
  await page.getByRole("button", { name: "Make read-only" }).click();
  await expect(instructions.locator("strong")).toHaveText(["Save the invoice.", "the"]);
  await expect(instructions.locator("em")).toHaveText("check");
  await expect(instructions.locator("[style]")).toHaveCount(0);
});
