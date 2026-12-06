// A new record starts from the metadata's defaults, and a create still lets
// the server supply a default the person left alone.
import { expect, test } from "bun:test";
import { DataContext, EditModel, type ODataRequest } from "@getaster/data";
import { createMockService } from "@getaster/mock";

const metadata = {
  $Version: "4.01",
  $EntityContainer: "Test.Container",
  Test: {
    Fund: {
      $Kind: "EntityType",
      $Key: ["id"],
      id: { $Type: "Edm.Int32", "@Core.Computed": true },
      name: {},
      archived: { $Type: "Edm.Boolean", $DefaultValue: false },
      currency: { $DefaultValue: "GBP" },
    },
    Container: { $Kind: "EntityContainer", Funds: { $Collection: true, $Type: "Test.Fund" } },
  },
};

/** A server that fills an omitted field with its `$DefaultValue`, as Aster WebData does. */
async function context(): Promise<{ ctx: DataContext; bodies: unknown[] }> {
  const bodies: unknown[] = [];
  const ctx = await DataContext.connect(async (request: ODataRequest) => {
    if (request.url === "$metadata") return { status: 200, headers: {}, body: JSON.stringify(metadata) };
    const body = JSON.parse(String(request.body));
    bodies.push(body);
    return { status: 201, headers: {}, body: JSON.stringify({ id: 1, archived: false, currency: "GBP", ...body, "@odata.etag": 'W/"1"' }) };
  });
  return { ctx, bodies };
}

test("a required field with a default passes validation without being on the form", async () => {
  const { ctx, bodies } = await context();
  const edit = new EditModel(ctx, "Funds", undefined, { name: "Growth" });
  expect(edit.values.value).toEqual({ archived: false, currency: "GBP", name: "Growth" });
  expect(edit.dirty.value).toBe(false);
  expect(edit.validate()).toBe(true);
  const saved = await edit.save();
  expect(saved).toBeDefined();
  // Values equal to the defaults are left to the server.
  expect(bodies).toEqual([{ name: "Growth" }]);
});

test("explicit defaults win over the metadata's", async () => {
  const { ctx, bodies } = await context();
  const edit = new EditModel(ctx, "Funds", undefined, { name: "Income", currency: "EUR" });
  expect(edit.values.value.currency).toBe("EUR");
  expect(await edit.save()).toBeDefined();
  expect(bodies).toEqual([{ name: "Income", currency: "EUR" }]);
});

test("a replayed change keeps its own images, without metadata defaults", async () => {
  const { ctx } = await context();
  const before = { id: 1, name: "Growth" };
  const replay = EditModel.replay(ctx, "Funds", before, { ...before, name: "Growth II" });
  expect(replay.pending("archived").value).toBe(false);
  expect(replay.pending("name").value).toBe(true);
  expect(EditModel.replay(ctx, "Funds", before, before).dirty.value).toBe(false);
});

test("the mock fills a default the create leaves out, as the service does", async () => {
  const mock = await createMockService({ metadata, data: { Funds: [] } });
  const ctx = await DataContext.connect(async (request: ODataRequest) => mock.transport(request));
  const edit = new EditModel(ctx, "Funds", undefined, { name: "Growth" });
  const saved = await edit.save();
  expect(edit.errors.value).toEqual({});
  expect(saved).toBeDefined();
  expect((await mock.dump()).data.Funds).toMatchObject([{ name: "Growth", archived: false, currency: "GBP" }]);
});

test("the mock fills an included field from the related record and follows it", async () => {
  const mock = await createMockService({
    metadata: {
      $Version: "4.01",
      $EntityContainer: "Test.Container",
      Test: {
        Fund: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, name: {} },
        Holding: {
          $Kind: "EntityType",
          $Key: ["id"],
          id: { $Type: "Edm.Int32" },
          fundId: { $Type: "Edm.Int32" },
          fund: { $Kind: "NavigationProperty", $Type: "Test.Fund", $ReferentialConstraint: { fundId: "id" } },
          fundName: { $Nullable: true, "@Org.OData.Core.V1.Computed": true, "@Aster.Mock.V1.Include": "fund/name" },
        },
        Container: {
          $Kind: "EntityContainer",
          Funds: { $Collection: true, $Type: "Test.Fund" },
          Holdings: {
            $Collection: true,
            $Type: "Test.Holding",
            $NavigationPropertyBinding: { fund: "Funds" },
            "@Org.OData.Core.V1.OptimisticConcurrency": [],
          },
        },
      },
    },
    data: { Funds: [{ id: 1, name: "Growth" }, { id: 2, name: "Income" }], Holdings: [{ id: 1, fundId: 1 }] },
  });
  const ctx = await DataContext.connect(async (request: ODataRequest) => mock.transport(request));
  const holdings = ctx.collection({ set: "Holdings" });
  await holdings.ensure(0, 1);
  expect(holdings.items.value[0]?.fundName).toBe("Growth");
  const edit = new EditModel(ctx, "Holdings", holdings.keys.value[0]!);
  edit.set("fundId", 2);
  expect(await edit.save()).toBeDefined();
  expect(edit.values.value.fundName).toBe("Income");
  // The save kept the stored ETag, so a second save isn't refused as a conflict.
  edit.set("fundId", 1);
  expect(await edit.save()).toBeDefined();
  expect(edit.errors.value).toEqual({});
  await holdings.refresh();
  expect(holdings.items.value[0]?.fundName).toBe("Growth");
});
