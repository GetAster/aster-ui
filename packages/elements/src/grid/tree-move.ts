import { keyText, type KeyText, type Tree } from "@getaster/data";

export interface GridTreeReparent {
  readonly kind: "reparent";
  readonly key: KeyText;
  readonly fromParent: KeyText | undefined;
  readonly toParent: KeyText | undefined;
}

export interface GridTreeReorder {
  readonly kind: "reorder";
  readonly key: KeyText;
  readonly parent: KeyText | undefined;
  readonly anchor: KeyText;
  readonly position: "before" | "after";
}

export type GridTreeMove = GridTreeReparent | GridTreeReorder;

export function treeParent(tree: Tree, key: KeyText): KeyText | undefined {
  const parent = tree.entity(key)?.[tree.options.parentField];
  return parent === null || parent === undefined || parent === tree.rootValue ? undefined : keyText([parent]);
}

export function treePathIncludes(tree: Tree, start: KeyText | undefined, key: KeyText): boolean {
  const seen = new Set<KeyText>();
  for (let node = start; node !== undefined && !seen.has(node); node = treeParent(tree, node)) {
    if (node === key) return true;
    seen.add(node);
  }
  return false;
}

/** Parents reachable by moving up one or more levels in the loaded tree. */
export function treeOutdentParents(tree: Tree, key: KeyText): readonly (KeyText | undefined)[] {
  const targets: (KeyText | undefined)[] = [];
  const seen = new Set<KeyText>([key]);
  let parent = treeParent(tree, key);
  while (parent !== undefined && tree.entity(parent) && !seen.has(parent)) {
    seen.add(parent);
    parent = treeParent(tree, parent);
    if (parent !== undefined && (!tree.entity(parent) || seen.has(parent))) break;
    targets.push(parent);
  }
  return targets;
}

/** The zero-based level a child of `parent` sits at in the loaded tree. */
export function treeChildLevel(tree: Tree, parent: KeyText | undefined): number {
  const seen = new Set<KeyText>();
  let level = 0;
  for (let node = parent; node !== undefined && !seen.has(node); node = treeParent(tree, node)) {
    seen.add(node);
    level++;
  }
  return level;
}
