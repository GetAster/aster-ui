import { PageScope, type Preferences } from "@getaster/data";
import { provideScope, scopeOf } from "../base/element.ts";
import { defaultPreferences } from "./local.ts";

/** Makes `preferences` the store for `el` and everything inside it; an inner element's own `preferences` property still wins. */
export function providePreferences(el: Element, preferences: Preferences): void {
  provideScope(el, (scopeOf(el) ?? new PageScope()).child({ preferences }));
}

/** The preferences `el` uses: the nearest provided on it or an ancestor (through its page scope), else the default. */
export function preferencesOf(el: Element): Preferences {
  return scopeOf(el)?.preferences ?? defaultPreferences();
}
