import type { Locator, Page } from "@playwright/test";
import { test, expect, pageUrl } from "./cdp.ts";
import { chooseOption } from "./appearance.ts";
const configurations: Record<string, string> = { chat: "Team chat", email: "Email exchange", ticket: "Support ticket", topic: "Named topic" };

async function ready(page: Page, scope = "chat") {
  await page.goto(pageUrl("/playground/conversations.html"));
  if (scope !== "chat") await chooseOption(page, "Configuration", configurations[scope]!);
  await expect(page.locator(`.ac-main [data-entry="${scope}-159"]`)).toHaveCount(1);
  await expect(page.locator(".ac-main .ac-entry")).toHaveCount(24);
}

async function approachEdge(pane: Locator, edge: "older" | "newer" = "older") {
  return pane.locator(".ac-scroll").evaluate((scroller, edge) => {
    scroller.scrollTop = edge === "older" ? 180 : scroller.scrollHeight - scroller.clientHeight - 180;
    const top = scroller.getBoundingClientRect().top;
    const article = [...scroller.querySelectorAll<HTMLElement>("[data-entry]")].find(entry => entry.getBoundingClientRect().bottom > top + 2)!;
    return { id: article.dataset["entry"]!, offset: article.getBoundingClientRect().top - top };
  }, edge);
}

async function expectAnchor(pane: Locator, anchor: { id: string; offset: number }) {
  await expect.poll(() => pane.locator(`[data-entry="${anchor.id}"]`).evaluate((article, offset) =>
    Math.abs(article.getBoundingClientRect().top - article.closest(".ac-scroll")!.getBoundingClientRect().top - offset), anchor.offset)).toBeLessThan(2);
}

for (const scope of ["chat", "email", "ticket", "topic"]) {
  test(`${scope} automatically loads history in both directions while retaining the visible message`, async ({ page }) => {
    await ready(page, scope);
    const pane = page.locator(".ac-main");
    for (const first of [116, 96, 76, 56, 36, 16, 0]) {
      const anchor = await approachEdge(pane);
      await expect(pane.locator(".ac-scroll")).toHaveAttribute("aria-busy", "true");
      await expect(pane.locator(".ac-entry").first()).toHaveAttribute("data-entry", `${scope}-${first}`);
      await expect(pane.locator(".ac-entry")).toHaveCount(Math.min(160 - first, 80));
      await expectAnchor(pane, anchor);
    }
    await pane.locator(".ac-scroll").evaluate(scroller => { scroller.scrollTop = 0; });
    await expect(pane.getByRole("button", { name: "Beginning of loaded history" })).toBeDisabled();
    await page.waitForTimeout(600);
    await expect(pane.locator(".ac-scroll")).toHaveAttribute("aria-busy", "false");
    await expect(pane.locator(".ac-entry").first()).toHaveAttribute("data-entry", `${scope}-0`);
    for (const last of [99, 119, 139, 159]) {
      const anchor = await approachEdge(pane, "newer");
      await expect(pane.locator(".ac-scroll")).toHaveAttribute("aria-busy", "true");
      await expect(pane.locator(".ac-entry").last()).toHaveAttribute("data-entry", `${scope}-${last}`);
      await expect(pane.locator(".ac-entry")).toHaveCount(80);
      await expectAnchor(pane, anchor);
    }
    await expect(pane.getByRole("button", { name: "Load newer messages" })).toHaveCount(0);
    await pane.locator(".ac-scroll").evaluate(scroller => { scroller.scrollTop = scroller.scrollHeight; });
    await expect(pane.locator(".ac-tools")).toContainText("Following latest");
  });
}

test("automatic history pauses after an error until the reader retries", async ({ page }) => {
  await ready(page);
  const pane = page.locator(".ac-main");
  await page.getByRole("button", { name: "Fail next history request" }).click();
  const anchor = await approachEdge(pane);
  await expect(pane.getByRole("button", { name: "Retry history" })).toBeVisible();
  await expectAnchor(pane, anchor);
  await pane.locator(".ac-scroll").evaluate(scroller => { scroller.scrollTop = 170; });
  await page.waitForTimeout(600);
  await expect(pane.getByRole("button", { name: "Retry history" })).toBeVisible();
  await expect(pane.locator(".ac-entry")).toHaveCount(24);
  await pane.getByRole("button", { name: "Retry history" }).click();
  await expect(pane.locator(".ac-entry")).toHaveCount(44);
  await expect(pane.getByRole("button", { name: "Retry history" })).toHaveCount(0);
});

test("manual history mode leaves loading to the earlier-messages button", async ({ page }) => {
  await ready(page);
  await page.getByRole("checkbox", { name: "Load history on scroll" }).uncheck();
  const pane = page.locator(".ac-main");
  await pane.locator(".ac-scroll").evaluate(scroller => { scroller.scrollTop = 0; });
  await page.waitForTimeout(600);
  await expect(pane.locator(".ac-entry")).toHaveCount(24);
  await pane.getByRole("button", { name: "Load earlier messages" }).click();
  await expect(pane.locator(".ac-entry")).toHaveCount(44);
});

test("discussions and their focused readers automatically load older replies", async ({ page }) => {
  await ready(page);
  await page.locator('[data-entry="chat-154"]').getByRole("button", { name: "Read discussion →" }).click();
  const discussion = page.locator(".ac-context-pane:not([hidden])");
  await expect(discussion.locator(".ac-entry")).toHaveCount(24);
  await discussion.locator("textarea").fill("Keep my discussion draft");
  const anchor = await approachEdge(discussion);
  await expect(discussion.locator(".ac-entry")).toHaveCount(44);
  await expectAnchor(discussion, anchor);
  await discussion.locator(".ac-focus-launch").click();
  const focused = page.locator(".ac-reader-pane");
  await expect(focused).toBeVisible();
  const focusedAnchor = await approachEdge(focused);
  await expect(focused.locator(".ac-entry")).toHaveCount(60);
  await expectAnchor(focused, focusedAnchor);
  await page.getByRole("button", { name: "Close focused reader" }).click();
  await expect(discussion.locator("textarea")).toHaveValue("Keep my discussion draft");
  await expectAnchor(discussion, anchor);
});

test("focused reading reloads newer messages after its window evicts them", async ({ page }) => {
  await ready(page);
  await page.locator(".ac-main .ac-focus-launch").click();
  const focused = page.locator(".ac-reader-pane");
  await expect(focused).toBeVisible();
  for (const first of [116, 96, 76]) {
    await approachEdge(focused);
    await expect(focused.locator(".ac-entry").first()).toHaveAttribute("data-entry", `chat-${first}`);
  }
  await expect(focused.locator('[data-entry="chat-159"]')).toHaveCount(0);
  const anchor = await approachEdge(focused, "newer");
  await expect(focused.locator(".ac-entry").last()).toHaveAttribute("data-entry", "chat-159");
  await expect(focused.locator(".ac-entry")).toHaveCount(80);
  await expectAnchor(focused, anchor);
});
