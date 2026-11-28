import { expect, test } from "bun:test";
import { parseCsdl } from "@getaster/data";
import { columnField, columnPath, columnPathTitle, offerStoredColumnPaths } from "../src/grid/column-fields.ts";
import { reconcile, type GridView } from "../src/grid/view.ts";
const schema = parseCsdl({ $Version: "4.01", $EntityContainer: "F.Container", F: {
  Person: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, name: { "@Core.Description": "Full name" },
    data: { $Type: "Edm.Binary" }, managerId: { $Type: "Edm.Int32", "@Core.Description": "Manager" }, manager: { $Kind: "NavigationProperty", $Type: "F.Person", $ReferentialConstraint: { managerId: "id" } },
    reports: { $Kind: "NavigationProperty", $Type: "F.Person", $Collection: true } },
  Container: { $Kind: "EntityContainer", People: { $Collection: true, $Type: "F.Person", $NavigationPropertyBinding: { manager: "People", reports: "People" } } }
} });
const type = schema.set("People").type;
test("related columns resolve leaf formatting metadata and human breadcrumb titles", () => {
  expect(columnField("data", type, schema)?.type).toBe("Edm.Binary");
  expect(columnField("manager/data", type, schema)?.type).toBe("Edm.Binary");
  expect(columnField("manager/name", type, schema)?.name).toBe("name");
  expect(columnPathTitle("manager/name", type, schema)).toBe("Manager › Full name");
  expect(columnPath("reports/name", type, schema)).toBe(false);
  expect(columnPath("manager/missing", type, schema)).toBe(false);
});
test("saved nested columns retain order, widths and hiding while invalid paths disappear", () => {
  const offered: GridView = { columns: [{ field: "name" }, { field: "managerId" }], sort: [], filters: {}, frozen: 0 };
  const stored: GridView = { ...offered, columns: [{ field: "manager/name", width: 201 }, { field: "name", hidden: true }, { field: "reports/name" }] };
  const restored = reconcile(stored, offerStoredColumnPaths(stored, offered, type, schema));
  expect(restored.columns).toEqual([{ field: "manager/name", width: 201 }, { field: "name", hidden: true }, { field: "managerId", hidden: true }]);
});
