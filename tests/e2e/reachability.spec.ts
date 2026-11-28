import { expect, test, type Page } from "@playwright/test";
import type { TrackedQuery } from "@getaster/data";

interface Demo { watched: TrackedQuery; requests: { headers?: Record<string, string> }[] }

async function open(page: Page) {
  await page.goto("/playground/dataview.html?debug");
  await expect(page.locator("#watch-rows")).toHaveText("64 available colleagues");
}
const state = (page: Page) => page.locator("#reachability");
const check = (page: Page) => page.getByRole("button", { name: "Check for changes" });

test("the mock service does not track changes, and the view says so", async ({ page }) => {
  await open(page);
  const asked = await page.evaluate(() => (window as unknown as { dataViewDemo: Demo }).dataViewDemo.requests.some((r) => r.headers?.prefer === "odata.track-changes"));
  expect(asked).toBe(true);
  expect(await page.evaluate(() => (window as unknown as { dataViewDemo: Demo }).dataViewDemo.watched.mode)).toBe("snapshot");
  const refusal = await page.evaluate(() => (window as unknown as { dataViewDemo: Demo }).dataViewDemo.watched.refusal?.message);
  expect(refusal).toBeTruthy();
  await expect(page.locator("#watch-mode")).toHaveText(/^Snapshot: the service declined change tracking, so every check reads the whole result again\. [A-Z].*[.!?]$/);
});

test("the indicator follows requests that fail and answer", async ({ page }) => {
  await open(page);
  await expect(state(page)).toHaveText("Service reachable");
  await expect(state(page)).toHaveAttribute("data-tone", "positive");
  await page.getByRole("switch", { name: "Simulate network loss" }).check();
  await check(page).click();
  await expect(state(page)).toHaveText("Service unreachable");
  await expect(state(page)).toHaveAttribute("data-tone", "negative");
  await expect(page.locator("#watch-mode")).toContainText("The last check failed");
  await expect(page.locator("#watch-rows")).toHaveText("64 available colleagues");
  await page.getByRole("switch", { name: "Simulate network loss" }).uncheck();
  await check(page).click();
  await expect(state(page)).toHaveText("Service reachable");
  await expect(page.locator("#watch-mode")).not.toContainText("The last check failed");
});

test("browser offline and online events feed the indicator", async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await expect(state(page)).toHaveText("Service unreachable");
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(state(page)).toHaveText("Connection not checked yet");
  await expect(state(page)).not.toHaveAttribute("data-tone", /.+/);
  await check(page).click();
  await expect(state(page)).toHaveText("Service reachable");
});

test("a change that cannot reach the service raises an error toast whose Retry completes it", async ({ page }) => {
  await open(page);
  await page.getByRole("switch", { name: "Simulate network loss" }).check();
  await page.getByRole("button", { name: "Add colleague" }).click();
  const toast = page.getByRole("alert").filter({ hasText: "Adding a colleague failed" });
  await expect(toast).toContainText("The service can't be reached");
  await page.getByRole("switch", { name: "Simulate network loss" }).uncheck();
  await toast.getByRole("button", { name: "Retry" }).click();
  await expect(toast).toHaveCount(0);
  await expect(page.locator("#directory-action")).toContainText("Added New colleague");
});

test("a profile save that cannot reach the service keeps the edit and says so beside Save", async ({ page }) => {
  await open(page);
  await page.getByRole("switch", { name: "Simulate network loss" }).check();
  await page.locator("aster-tile-grid").getByRole("button", { name: "Open" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("textbox", { name: "Profile name" }).fill("Renamed offline");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  const message = dialog.locator(".aster-error[role=alert]");
  await expect(message).toContainText("Not saved. The service can't be reached");
  await expect(dialog.getByRole("textbox", { name: "Profile name" })).toHaveValue("Renamed offline");
  await expect(dialog).toBeVisible();
});
