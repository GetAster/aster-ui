import type { PageScope } from "@getaster/data";

const SCOPE = Symbol("aster-scope");

/** Makes `scope` the page scope for `el` and everything inside it. */
export function provideScope(el: Element, scope: PageScope): void {
  (el as Element & { [SCOPE]?: PageScope })[SCOPE] = scope;
}

/** The page scope `el` is in: the nearest one provided on it or an ancestor. */
export function scopeOf(el: Element): PageScope | undefined {
  for (let n: Node | null = el; n; n = n.parentNode ?? (n instanceof ShadowRoot ? n.host : null)) {
    const scope = (n as Node & { [SCOPE]?: PageScope })[SCOPE];
    if (scope) return scope;
  }
  return undefined;
}
