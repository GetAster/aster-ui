import { describe, expect, test } from "bun:test";
import { parseCsdl } from "@getaster/data";
import { FieldSelectionModel, fieldPathReachable, foreignKeyRelationship } from "../src/field-selection/model.ts";
import { validateFieldSelectionChrome, validateFieldSelectionFields, validateFieldSelectionPolicy, validateFieldSelectionSource, validateFieldSelectionValue } from "../src/field-selection/config.ts";

const schema = parseCsdl({ $Version: "4.01", $EntityContainer: "F.Container", F: {
  Person: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, name: { "@Core.Description": "Full name" },
    email: {}, manager: { $Kind: "NavigationProperty", $Type: "F.Person" },
    tasks: { $Kind: "NavigationProperty", $Collection: true, $Type: "F.Task" } },
  Task: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, title: { "@Core.Description": "Task title" },
    owner: { $Kind: "NavigationProperty", $Type: "F.Person" } },
  Container: { $Kind: "EntityContainer", People: { $Collection: true, $Type: "F.Person", $NavigationPropertyBinding: { manager: "People", tasks: "Tasks" } },
    Tasks: { $Collection: true, $Type: "F.Task", $NavigationPropertyBinding: { owner: "People" } } },
} });

const create = () => new FieldSelectionModel({ schema, entitySet: "People" });

describe("field selection", () => {
  test("chrome turns off search and the filter choice, and nothing else", () => {
    expect(validateFieldSelectionChrome({})).toEqual({});
    expect(validateFieldSelectionChrome({ search: false, filter: false })).toEqual({ search: false, filter: false });
    expect(Object.isFrozen(validateFieldSelectionChrome({ search: true }))).toBe(true);
    for (const value of [null, [], { search: "false" }, { selected: false }, { available: false }]) {
      expect(() => validateFieldSelectionChrome(value)).toThrow();
    }
  });
  test("rebinding the same source preserves expanded relationships during selection updates", () => {
    const model = create();
    model.toggle("manager");
    model.select("manager/email", true);
    model.source = { schema, entitySet: "People" };
    model.value = [];
    expect(model.rows.some(row => row.path === "manager/email")).toBe(true);
    expect(model.rows.find(row => row.path === "manager")?.expanded).toBe(true);
  });
  test("direct fields can be shown, hidden and ordered without mutating the source", () => {
    const fields = [{ path: "a", label: "Alpha" }, { path: "b" }, { path: "c" }];
    const model = new FieldSelectionModel({ fields }, ["a", "b"]);
    expect(model.select("c", true)).toBe(true);
    expect(model.move("c", -1)).toBe(true);
    expect(model.value).toEqual(["a", "c", "b"]);
    expect(model.select("a", false)).toBe(true);
    expect(model.value).toEqual(["c", "b"]);
    expect(fields.map((field) => field.path)).toEqual(["a", "b", "c"]);
    expect(model.select("c", true)).toBe(false);
    expect(model.move("b", 1)).toBe(false);
  });

  test("to-one and to-many relationships expand one level and emit complete labelled relative paths", () => {
    const model = create();
    expect(model.rows.map((row) => row.path)).toEqual(["id", "name", "email", "manager", "tasks"]);
    expect(model.toggle("manager")).toBe(true);
    expect(model.toggle("tasks")).toBe(true);
    expect(model.rows.find((row) => row.path === "tasks")?.collection).toBe(true);
    model.select("manager/name", true);
    model.select("tasks/title", true);
    expect(model.change).toEqual({ value: ["manager/name", "tasks/title"], fields: [
      { path: "manager/name", label: "manager › Full name" }, { path: "tasks/title", label: "tasks › Task title" },
    ] });
  });

  test("display filters and search preserve selection, including collapsed descendants", () => {
    const model = create();
    model.value = ["name", "tasks/owner/email"];
    model.toggle("tasks");
    model.toggle("tasks/owner");
    model.filter = "direct";
    expect(model.rows.map((row) => row.path)).toEqual(["id", "name", "email"]);
    model.filter = "related";
    expect(model.rows.some((row) => row.path === "name")).toBe(false);
    expect(model.rows.some((row) => row.path === "tasks/owner/email")).toBe(true);
    model.search = "nothing matches";
    expect(model.rows).toEqual([]);
    expect(model.value).toEqual(["name", "tasks/owner/email"]);
    model.search = "email";
    expect(model.rows.map((row) => row.path)).toEqual(["tasks", "tasks/owner", "tasks/owner/email"]);
    model.toggle("tasks");
    expect(model.value).toEqual(["name", "tasks/owner/email"]);
    model.toggle("tasks");
    expect(model.rows.some((row) => row.path === "tasks/owner/email")).toBe(true);
  });

  test("search matches labels and full paths without implicitly expanding any relationship", () => {
    const model = create();
    model.search = "full name";
    expect(model.rows.map((row) => row.path)).toEqual(["name"]);
    model.search = "manager/email";
    expect(model.rows).toEqual([]);
    model.toggle("manager");
    expect(model.rows.map((row) => row.path)).toEqual(["manager", "manager/email"]);
  });

  test("schema cycles require explicit expansion and stop at a visible depth refusal", () => {
    const model = create();
    model.maxDepth = 2;
    model.toggle("manager");
    const branch = model.rows.find((row) => row.path === "manager/manager");
    expect(branch?.reason).toContain("Maximum relationship depth (2)");
    expect(model.toggle("manager/manager")).toBe(false);
    expect(model.rows.some((row) => row.path === "manager/manager/name")).toBe(false);
    model.maxDepth = 3;
    expect(model.toggle("manager/manager")).toBe(true);
    model.select("manager/manager/name", true);
    model.maxDepth = 1;
    expect(model.value).toEqual(["manager/manager/name"]);
    expect(model.selected[0]?.label).toBe("manager › manager › Full name");
  });

  test("invalid fields and source replacements are rejected without losing existing intent", () => {
    const model = create();
    model.value = ["name"];
    for (const path of ["gone", "tasks/gone", "name/email", "tasks", "name/", "/name", " name"]) {
      expect(() => model.select(path, true)).toThrow();
    }
    expect(() => { model.value = ["name", "name"]; }).toThrow("Duplicate");
    expect(() => { model.value = ["name", "tasks/owner/gone"]; }).toThrow();
    expect(() => { model.source = { fields: [{ path: "email" }] }; }).toThrow();
    expect(model.source).toEqual({ schema, entitySet: "People" });
    expect(model.value).toEqual(["name"]);
    expect(() => model.toggle("gone")).toThrow("Unknown relationship");
  });

  test("policy reasons refuse selection, hiding and moving while authored state remains restorable", () => {
    const model = create();
    model.value = ["id", "name"];
    model.policy = { id: { hide: "Required identifier", move: "Keep the identifier first" }, email: { select: "Unavailable in this view" } };
    expect(model.selectionReason("id")).toBe("Required identifier");
    expect(model.selectionReason("email")).toBe("Unavailable in this view");
    expect(model.select("id", false)).toBe(false);
    expect(model.select("email", true)).toBe(false);
    expect(model.move("id", 1)).toBe(false);
    expect(model.value).toEqual(["id", "name"]);
    model.value = ["email"];
    expect(model.value).toEqual(["email"]);
    expect(model.select("email", false)).toBe(true);
  });

  test("flat option sources can constrain supported related fields and search their labels", () => {
    const model = new FieldSelectionModel({ fields: [{ path: "id" }, { path: "owner/name", label: "Owner › Full name" }] });
    model.filter = "related";
    model.search = "full name";
    expect(model.rows.map((row) => row.path)).toEqual(["owner/name"]);
    expect(() => model.select("owner/email", true)).toThrow();
  });

  test("local labels and selected descendant counts survive collapse and filtering", () => {
    const model = create();
    model.value = ["name", "tasks/title", "tasks/owner/email"];
    expect(model.rows.find(row => row.path === "tasks")).toMatchObject({ localLabel: "tasks", selectedCount: 2 });
    model.toggle("tasks");
    model.toggle("tasks/owner");
    expect(model.rows.find(row => row.path === "tasks/title")).toMatchObject({ label: "tasks › Task title", localLabel: "Task title", selectedCount: 0 });
    expect(model.rows.find(row => row.path === "tasks/owner")?.selectedCount).toBe(1);
    model.search = "email";
    expect(model.rows.find(row => row.path === "tasks")?.selectedCount).toBe(2);
    model.search = "";
    model.toggle("tasks");
    expect(model.rows.find(row => row.path === "tasks")?.selectedCount).toBe(2);
    expect(model.value).toEqual(["name", "tasks/title", "tasks/owner/email"]);
    expect(() => model.select("tasks", true)).toThrow();
  });

  test("explicit slash paths remain flat without inferred branches", () => {
    const model = new FieldSelectionModel({ fields: [{ path: "owner/name", label: "Owner › Name" }, { path: "owner/email" }] });
    expect(model.rows.map(row => ({ path: row.path, depth: row.depth, branch: row.branch, localLabel: row.localLabel }))).toEqual([
      { path: "owner/name", depth: 0, branch: false, localLabel: "Owner › Name" },
      { path: "owner/email", depth: 0, branch: false, localLabel: "owner/email" },
    ]);
  });

  test("configuration validators reject malformed YAML data and snapshot accepted arrays", () => {
    expect(validateFieldSelectionSource({ schema, entitySet: "People" })).toEqual({ schema, entitySet: "People" });
    expect(() => validateFieldSelectionSource({ schema, entitySet: "Missing" })).toThrow();
    expect(() => validateFieldSelectionSource({ fields: [], schema })).toThrow();
    expect(() => validateFieldSelectionSource({ entitySet: "People", schema: {} })).toThrow("Schema reference");
    expect(() => validateFieldSelectionFields([{ path: "name", unexpected: true }])).toThrow("Unknown field key");
    expect(() => validateFieldSelectionPolicy({ name: { hide: true } })).toThrow("reason");
    expect(() => validateFieldSelectionPolicy({ name: { edit: "No" } })).toThrow("Unknown field policy");
    expect(() => validateFieldSelectionValue(["name//email"])).toThrow();
    const values = ["name"];
    const validated = validateFieldSelectionValue(values);
    values.push("email");
    expect(validated).toEqual(["name"]);
    const model = create();
    expect(() => { model.maxDepth = 0; }).toThrow();
    expect(() => { model.filter = "unknown" as never; }).toThrow();
  });

  test("ticking or clearing never moves a row, and the selection follows the rows' order", () => {
    const model = create();
    model.toggle("manager");
    const order = () => model.rows.filter((row) => row.path.startsWith("manager/") && !row.branch).map((row) => row.path);
    const natural = order();
    model.select("manager/email", true);
    model.select("manager/id", true);
    expect(order()).toEqual(natural);
    expect(model.value).toEqual(["manager/id", "manager/email"]);
    expect(model.rows.find((row) => row.path === "manager/email")?.depth).toBe(1);
    // After a move, the moved fields swap places and a new tick still lands in its own place.
    expect(model.move("manager/email", -1)).toBe(true);
    expect(order()).toEqual(["manager/email", "manager/name", "manager/id"]);
    model.select("manager/name", true);
    expect(order()).toEqual(["manager/email", "manager/name", "manager/id"]);
    expect(model.value).toEqual(["manager/email", "manager/name", "manager/id"]);
    model.select("manager/name", false);
    expect(order()).toEqual(["manager/email", "manager/name", "manager/id"]);
  });

  test("moves swap neighbours within one relationship and leave other levels alone", () => {
    const model = create();
    model.value = ["name", "manager/email", "email", "manager/name"];
    expect(model.group("manager/name")).toEqual(["manager/email", "manager/name"]);
    expect(model.move("manager/name", -1)).toBe(true);
    expect(model.value).toEqual(["name", "manager/name", "email", "manager/email"]);
    expect(model.moveReason("manager/name", -1)).toBe("Already at the end of the selection.");
    expect(model.move("email", -1)).toBe(true);
    expect(model.value).toEqual(["email", "manager/name", "name", "manager/email"]);
    expect(model.moveTo("name", 0)).toBe(true);
    expect(model.group("name")).toEqual(["name", "email"]);
  });
});

describe("relationships attached to foreign keys", () => {
  const fk = parseCsdl({ $Version: "4.01", $EntityContainer: "K.Container", K: {
    Book: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, title: {}, authorId: { $Type: "Edm.Int32", "@Core.Description": "Author" },
      status: {}, author: { $Kind: "NavigationProperty", $Type: "K.Person", $ReferentialConstraint: { authorId: "id" } },
      reviews: { $Kind: "NavigationProperty", $Collection: true, $Type: "K.Person" } },
    Person: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, email: {}, phone: {}, address: {} },
    Container: { $Kind: "EntityContainer", Books: { $Collection: true, $Type: "K.Book", $NavigationPropertyBinding: { author: "People", reviews: "People" } },
      People: { $Collection: true, $Type: "K.Person" } },
  } });
  const books = (root = [{ path: "title" }, { path: "authorId", label: "Author" }, { path: "status" }]) => {
    const model = new FieldSelectionModel();
    model.relationships = "foreign-keys";
    model.offered = (path, kind) => !kind.collection;
    model.source = { schema: fk, entitySet: "Books", root };
    return model;
  };

  test("the foreign-key row carries its relationship, and unanchored or to-many relationships are not rows", () => {
    const model = books();
    expect(model.rows.map((row) => row.path)).toEqual(["title", "authorId", "status"]);
    expect(model.rows.find((row) => row.path === "authorId")?.attached).toEqual({ path: "author", expanded: false, selectedCount: 0 });
    model.toggle("author");
    expect(model.rows.map((row) => row.path)).toEqual(["title", "authorId", "author/id", "author/email", "author/phone", "author/address", "status"]);
    expect(model.selected).toEqual([]);
  });

  test("ticking a related field keeps it in place under the foreign-key row and orders the column after the ones before it", () => {
    const model = books();
    model.value = ["title", "authorId", "status"];
    model.toggle("author");
    model.select("author/phone", true);
    model.select("author/email", true);
    expect(model.value).toEqual(["title", "authorId", "author/email", "author/phone", "status"]);
    const rows = model.rows.map((row) => row.path);
    expect(rows.slice(rows.indexOf("authorId") + 1, rows.indexOf("status"))).toEqual(["author/id", "author/email", "author/phone", "author/address"]);
    expect(model.selected.find((field) => field.path === "author/email")?.label).toBe("Author › email");
  });

  test("moving a top-level field carries the related fields it holds", () => {
    const model = books();
    model.value = ["title", "authorId", "author/email", "status"];
    expect(model.group("authorId")).toEqual(["title", "authorId", "status"]);
    expect(model.move("authorId", -1)).toBe(true);
    expect(model.value).toEqual(["authorId", "author/email", "title", "status"]);
    expect(model.move("status", -1)).toBe(true);
    expect(model.value).toEqual(["authorId", "author/email", "status", "title"]);
  });

  test("a root option may name a path the schema does not describe", () => {
    const model = books([{ path: "title" }, { path: "computed", label: "Computed" }]);
    model.value = ["computed"];
    expect(model.selected).toEqual([{ path: "computed", label: "Computed" }]);
  });

  test("a top-level move leaves an unselected key column's related fields where they are", () => {
    const model = books();
    model.value = ["title", "author/email", "status"];
    expect(model.group("status")).toEqual(["title", "status"]);
    expect(model.move("status", -1)).toBe(true);
    expect(model.value).toEqual(["status", "author/email", "title"]);
  });

  test("a field has one row: a related path listed at the top level is not repeated under its relationship", () => {
    const model = books([{ path: "title" }, { path: "authorId", label: "Author" }, { path: "author/email", label: "Author › email" }]);
    model.toggle("author");
    expect(model.rows.filter((row) => row.path === "author/email").map((row) => row.depth)).toEqual([0]);
  });

  test("reordering waits while a search or filter hides fields", () => {
    const model = books();
    model.value = ["title", "authorId", "status"];
    model.search = "tit";
    expect(model.moveReason("title", 1)).toBe("Clear the search and show all fields to reorder.");
    expect(model.move("title", 1)).toBe(false);
    model.search = "";
    model.filter = "direct";
    expect(model.move("title", 1)).toBe(false);
    model.filter = "all";
    expect(model.move("title", 1)).toBe(true);
  });

  test("two relationships on one key: the first opens from the key, and a host lists the other's fields at the top level", () => {
    const shared = parseCsdl({ $Version: "4.01", $EntityContainer: "S.Container", S: {
      Book: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, title: {}, authorId: { $Type: "Edm.Int32" },
        author: { $Kind: "NavigationProperty", $Type: "S.Person", $ReferentialConstraint: { authorId: "id" } },
        editor: { $Kind: "NavigationProperty", $Type: "S.Person", $ReferentialConstraint: { authorId: "id" } } },
      Person: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, email: {} },
      Container: { $Kind: "EntityContainer", Books: { $Collection: true, $Type: "S.Book", $NavigationPropertyBinding: { author: "People", editor: "People" } },
        People: { $Collection: true, $Type: "S.Person" } },
    } });
    const type = shared.set("Books").type;
    expect(foreignKeyRelationship(type, "authorId")?.name).toBe("author");
    expect(foreignKeyRelationship(type, "authorId", (name) => name !== "author")?.name).toBe("editor");
    const model = new FieldSelectionModel();
    model.relationships = "foreign-keys";
    model.source = { schema: shared, entitySet: "Books", root: [{ path: "title" }, { path: "authorId" }, { path: "editor/email", label: "Editor › email" }] };
    model.value = ["authorId", "editor/email"];
    model.toggle("author");
    const rows = model.rows;
    expect(rows.find((row) => row.path === "authorId")?.attached?.path).toBe("author");
    expect(rows.filter((row) => row.path === "editor/email").map((row) => row.depth)).toEqual([0]);
    expect(model.select("editor/email", false)).toBe(true);
  });

  test("only the two blocks taking part in a move trade places", () => {
    const model = books();
    // Title shown, Author's key hidden but two of its fields shown in separate places.
    model.value = ["title", "author/email", "status", "author/phone"];
    expect(model.move("status", -1)).toBe(true);
    expect(model.value).toEqual(["status", "author/email", "title", "author/phone"]);
    model.value = ["title", "authorId", "author/email", "status"];
    expect(model.move("authorId", -1)).toBe(true);
    expect(model.value).toEqual(["authorId", "author/email", "title", "status"]);
  });

  test("reachability follows the tree, including the depth limit", () => {
    const deep = parseCsdl({ $Version: "4.01", $EntityContainer: "D.Container", D: {
      Book: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, authorId: { $Type: "Edm.Int32" },
        author: { $Kind: "NavigationProperty", $Type: "D.Person", $ReferentialConstraint: { authorId: "id" } } },
      Person: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, email: {}, boss: { $Kind: "NavigationProperty", $Type: "D.Person" } },
      Container: { $Kind: "EntityContainer", Books: { $Collection: true, $Type: "D.Book", $NavigationPropertyBinding: { author: "People" } },
        People: { $Collection: true, $Type: "D.Person", $NavigationPropertyBinding: { boss: "People" } } },
    } });
    const options = { maxDepth: 3, relationships: "foreign-keys" as const };
    expect(fieldPathReachable(deep, "Books", "author/boss/email", options)).toBe(true);
    expect(fieldPathReachable(deep, "Books", "author/boss/boss/email", options)).toBe(false);
    expect(fieldPathReachable(deep, "Books", "author/boss/email", { ...options, offered: (path) => path !== "author/boss" })).toBe(false);
    const model = new FieldSelectionModel();
    model.relationships = "foreign-keys";
    model.maxDepth = 3;
    model.source = { schema: deep, entitySet: "Books", root: [{ path: "authorId" }, { path: "author/boss/boss/email", label: "Deep" }] };
    model.value = ["author/boss/email", "author/boss/boss/email"];
    model.toggle("author");
    model.toggle("author/boss");
    const rows = model.rows;
    expect(rows.filter((row) => row.path === "author/boss/email").map((row) => row.depth)).toEqual([2]);
    expect(rows.filter((row) => row.path === "author/boss/boss/email").map((row) => row.depth)).toEqual([0]);
    expect(rows.find((row) => row.path === "author/boss/boss")?.reason).toBe("Maximum relationship depth (3) reached.");
  });
});
