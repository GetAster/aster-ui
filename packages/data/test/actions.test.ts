import { expect, test } from "bun:test";
import { Authentication, DataContext, keyText, ODataError, type ODataRequest, type ODataResponse, type Transport } from "../src/index.ts";

const metadata = {
  $EntityContainer: "Portal.Service",
  Portal: {
    $Alias: "P",
    Article: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.String" } },
    Guide: { $Kind: "EntityType", $BaseType: "P.Article" },
    Other: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.String" } },
    SearchResult: { $Kind: "ComplexType", items: { $Collection: true, $Type: "Portal.SearchItem" } },
    SearchItem: { $Kind: "ComplexType", title: { $Type: "Edm.String" } },
    Service: {
      $Kind: "EntityContainer",
      KbArticle: { $Collection: true, $Type: "Portal.Article" },
      Guides: { $Collection: true, $Type: "Portal.Guide" },
      Others: { $Collection: true, $Type: "Portal.Other" },
    },
    search: [{
      $Kind: "Action", $IsBound: true,
      $Parameter: [{ $Name: "_it", $Type: "P.Article", $Collection: true }, { $Name: "q", $Type: "Edm.String" }],
      $ReturnType: { $Type: "Portal.SearchResult" },
    }],
    archive: [{ $Kind: "Action", $IsBound: true, $Parameter: [{ $Name: "_it", $Type: "Portal.Article" }] }],
    label: [
      { $Kind: "Action", $IsBound: true, $Parameter: [{ $Name: "_it", $Type: "Portal.Article" }] },
      { $Kind: "Action", $IsBound: true, $Parameter: [{ $Name: "_it", $Type: "Portal.Guide" }] },
    ],
    summary: [{ $Kind: "Function", $IsBound: true, $Parameter: [{ $Name: "_it", $Type: "Portal.Article", $Collection: true }] }],
  },
  Staff: {
    search: [{ $Kind: "Action", $IsBound: true, $Parameter: [{ $Name: "_it", $Type: "Portal.Other", $Collection: true }] }],
    archive: [{ $Kind: "Action", $IsBound: true, $Parameter: [{ $Name: "_it", $Type: "Portal.Article" }] }],
  },
};

const response = (status: number, value?: unknown): ODataResponse => ({
  status, headers: {}, body: value === undefined ? "" : JSON.stringify(value),
});
const withMetadata = (operation: Transport): Transport => (request) =>
  request.url === "$metadata" ? Promise.resolve(response(200, metadata)) : operation(request);

test("search resolves its metadata binding and uses the context's transport and response envelope", async () => {
  const received: ODataRequest[] = [];
  const result = { "@odata.context": "#Portal.SearchResult", items: [{ title: "Camera trouble" }] };
  const auth = new Authentication({
    identity: () => "customer",
    credentials: () => ({ authorization: "Bearer test" }),
    recover: async () => {},
  });
  const ctx = await DataContext.connect(auth.wrap(withMetadata(async (request) => {
    received.push(request);
    return response(200, result);
  })));

  expect(await ctx.action("KbArticle", "search", { q: "webcam", maxResults: 20 })).toEqual(result);
  expect(received).toHaveLength(1);
  expect(received[0]).toMatchObject({
    method: "POST", url: "KbArticle/Portal.search",
    headers: { authorization: "Bearer test", "odata-maxversion": "4.01", accept: expect.stringContaining("IEEE754Compatible=true") },
  });
  expect(JSON.parse(received[0]!.body!)).toEqual({ q: "webcam", maxResults: 20 });
  expect(ctx.reachability.value).toBe("reachable");
  ctx.dispose();
  auth.dispose();
});

test("a qualified record action encodes the key and supports an empty response", async () => {
  const received: ODataRequest[] = [];
  const ctx = await DataContext.connect(withMetadata(async (request) => {
    received.push(request);
    return response(204);
  }));
  const key = keyText(["a/b"]);
  await expect(ctx.action("KbArticle", "archive", {}, { key })).rejects.toThrow("Ambiguous action");
  await expect(ctx.action("KbArticle", "summary")).rejects.toThrow("Unknown action");
  expect(received).toHaveLength(0);
  expect(await ctx.action("KbArticle", "Portal.archive", {}, { key })).toBeUndefined();
  expect(received[0]?.url).toBe("KbArticle('a%2Fb')/Portal.archive");
  ctx.dispose();
});

test("search exposes a typed error and an empty result remains a success", async () => {
  const ctx = await DataContext.connect(withMetadata(async (request) =>
    JSON.parse(request.body!).q === ""
      ? response(400, { error: { code: "QueryRequired", message: "Enter a search term", target: "q" } })
      : response(200, { items: [] }),
  ));
  const error = await ctx.action("KbArticle", "search", { q: "" }).catch((error: unknown) => error);
  expect(error).toBeInstanceOf(ODataError);
  expect(error).toMatchObject({ status: 400, code: "QueryRequired", target: "q" });
  expect(await ctx.action("KbArticle", "search", { q: "unmatched" })).toEqual({ items: [] });
  ctx.dispose();
});

test("a bound action can send the caller's If-Match precondition", async () => {
  const etag = 'W/"v1"';
  const ctx = await DataContext.connect(withMetadata(async ({ headers }) =>
    headers?.["if-match"] === etag
      ? response(204)
      : response(428, { error: { code: "PreconditionRequired", message: "Supply If-Match" } }),
  ));
  const key = keyText(["a"]);
  await expect(ctx.action("KbArticle", "Portal.archive", {}, { key })).rejects.toMatchObject({ status: 428 });
  expect(await ctx.action("KbArticle", "Portal.archive", {}, { key, ifMatch: etag })).toBeUndefined();
  ctx.dispose();
});

test("derived entity sets resolve inherited actions and overloads to their namespace route", async () => {
  const urls: string[] = [];
  const ctx = await DataContext.connect(withMetadata(async ({ url }) => {
    urls.push(url);
    return response(204);
  }));
  await ctx.action("Guides", "P.search", { q: "webcam" });
  await ctx.action("Guides", "label", {}, { key: keyText(["a"]) });
  expect(urls).toEqual(["Guides/Portal.search", "Guides('a')/Portal.label"]);
  ctx.dispose();
});

test("authentication does not automatically replay a POST action", async () => {
  let calls = 0;
  let recoveries = 0;
  const auth = new Authentication({ identity: () => "customer", recover: async () => { recoveries++; } });
  const ctx = await DataContext.connect(auth.wrap(withMetadata(async () => {
    calls++;
    return response(401);
  })));
  await expect(ctx.action("KbArticle", "search", { q: "camera" })).rejects.toMatchObject({ reason: "replay-blocked" });
  expect(calls).toBe(1);
  expect(recoveries).toBe(0);
  ctx.dispose();
  auth.dispose();
});

test("disposing the context cancels an in-flight action", async () => {
  let sent: AbortSignal | undefined;
  const ctx = await DataContext.connect(withMetadata((request) => {
    sent = request.signal;
    return new Promise((_, reject) => sent!.addEventListener("abort", () => reject(sent!.reason), { once: true }));
  }));
  const pending = ctx.action("KbArticle", "search", { q: "camera" });
  ctx.dispose();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(sent?.aborted).toBe(true);
});

test("an action returns a response delivered by the transport after cancellation", async () => {
  const controller = new AbortController();
  const result = { value: "9007199254740993" };
  const ctx = await DataContext.connect(withMetadata(async ({ signal }) => {
    controller.abort();
    expect(signal?.aborted).toBe(true);
    return response(200, result);
  }));
  expect(await ctx.action("KbArticle", "search", {}, { signal: controller.signal })).toEqual(result);
  ctx.dispose();
});
