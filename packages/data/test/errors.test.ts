import { expect, test } from "bun:test";
import { errorFromResponse } from "../src/odata/errors.ts";

test("fieldErrors groups targeted details and leaves out untargeted ones", () => {
  const e = errorFromResponse(400, JSON.stringify({ error: { code: "ValidationFailed", message: "Invalid", target: "ignored", details: [
    { code: "Required", message: "Name is required", target: "Name" },
    { code: "TooLong", message: "Name is too long", target: "Name" },
    { code: "General", message: "Check the form" },
  ] } }));
  expect(e.fieldErrors()).toEqual({ Name: ["Name is required", "Name is too long"] });
});

test("fieldErrors reports a top-level target when there are no details", () => {
  const e = errorFromResponse(403, JSON.stringify({ error: { code: "Forbidden", message: "UnitPrice cannot be written: it is locked", target: "UnitPrice" } }));
  expect(e.fieldErrors()).toEqual({ UnitPrice: ["UnitPrice cannot be written: it is locked"] });
  expect(errorFromResponse(403, JSON.stringify({ error: { code: "Forbidden", message: "No access" } })).fieldErrors()).toEqual({});
});
