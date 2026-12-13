import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { signal } from "@preact/signals-core";
import { useAsterSignal, useDataResource } from "../src/data.ts";

test("the headless entry can read a signal in server rendering without a DOM", () => {
  const source = signal("First");
  function Label() {
    return createElement("span", null, useAsterSignal(source));
  }
  expect(renderToStaticMarkup(createElement(Label))).toBe("<span>First</span>");
  source.value = "Second";
  expect(renderToStaticMarkup(createElement(Label))).toBe("<span>Second</span>");
});

test("server rendering does not allocate an owned resource", () => {
  function Screen() {
    const value = useDataResource<string>(() => { throw new Error("server acquired a resource"); });
    return createElement("span", null, value ?? "Waiting");
  }
  expect(renderToStaticMarkup(createElement(Screen))).toBe("<span>Waiting</span>");
});
