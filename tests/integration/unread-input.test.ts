// Text a control couldn't read stays in the edit, drafts included, and blocks saving until the field is set again.
import { beforeEach, expect, test } from "bun:test";
import { DataContext, EditModel, keyText } from "@getaster/data";
import { createMockService, type MockService } from "@getaster/mock";
import metadata from "../../fixtures/aster/metadata.json";
import data from "../../fixtures/aster/data.json";

let mock: MockService;
let ctx: DataContext;
const key = keyText([data.Projects[0]!.id]);
const budget = () => JSON.stringify(mock.dump()).includes(`"budget":${JSON.stringify(data.Projects[0]!.budget)}`);

beforeEach(async () => {
  mock = await createMockService({ metadata, data, now: () => "2026-10-07T15:20:00Z" });
  ctx = await DataContext.connect(mock.transport);
  await ctx.collection({ set: "Projects" }).ensure(0, 1);
});

test("unread text survives a JSON draft and blocks saving until the field is set again", async () => {
  const edit = new EditModel(ctx, "Projects", key);
  // Plain number text, but marked unread: the control couldn't read it the person's way.
  edit.set("budget", "1.5", { unread: true });
  expect(edit.valid.value).toBe(false);
  const resumed = new EditModel(ctx, "Projects", key);
  resumed.resume(JSON.parse(JSON.stringify(edit.draft())));
  expect(resumed.values.value.budget).toBe("1.5");
  expect([...resumed.unread.value]).toEqual(["budget"]);
  expect(resumed.valid.value).toBe(false);
  expect(await resumed.save()).toBeUndefined();
  expect(budget()).toBe(true);
  resumed.set("budget", "1.5");
  expect(resumed.unread.value.size).toBe(0);
  expect(resumed.valid.value).toBe(true);
  expect(await resumed.save()).toBeDefined();
  expect(budget()).toBe(false);
});

test("reverting a field or the whole edit forgets its unread text", () => {
  const edit = new EditModel(ctx, "Projects", key);
  edit.set("budget", "1.5", { unread: true });
  edit.revert("budget");
  expect(edit.unread.value.size).toBe(0);
  edit.set("budget", "x", { unread: true });
  edit.revert();
  expect(edit.unread.value.size).toBe(0);
  expect(edit.valid.value).toBe(true);
});
