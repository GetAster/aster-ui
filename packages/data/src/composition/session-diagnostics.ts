import type { Collection } from "../collection/collection.ts";
import type { Lifetime } from "./lifetime.ts";

declare const process: { readonly env: { readonly NODE_ENV?: string } };

interface Mount {
  readonly key: string;
  readonly collections: Set<Collection>;
}

const creating = new WeakMap<object, Mount>();
const acquisitions = new WeakMap<Collection, Set<Collection>>();

function isDevelopment(): boolean {
  try { return process.env.NODE_ENV !== "production"; }
  catch { return true; }
}

const enabled = isDevelopment();

export function releasedCollection(collection: Collection): void {
  acquisitions.get(collection)?.delete(collection);
  acquisitions.delete(collection);
}

export function warnUnownedAcquisition(ctx: object, kind: "collection" | "groups", collection?: Collection): void {
  const mount = creating.get(ctx);
  if (!mount) return;
  if (collection) {
    mount.collections.add(collection);
    acquisitions.set(collection, mount.collections);
  }
  console.warn(`Session "${mount.key}" acquired unowned ${kind}. Use mount.data.`);
}

export function diagnoseMount(ctx: object | undefined, key: string, lifetime: Lifetime) {
  if (!enabled || !ctx) return undefined;
  const mount: Mount = { key, collections: new Set() };
  lifetime.defer(() => {
    const count = mount.collections.size;
    for (const collection of mount.collections) acquisitions.delete(collection);
    mount.collections.clear();
    if (count > 0) console.warn(`Session "${key}" left ${count} unowned collection(s) live after teardown.`);
  });
  return <T>(factory: () => T): T => {
    const previous = creating.get(ctx);
    creating.set(ctx, mount);
    try { return factory(); }
    finally {
      if (previous) creating.set(ctx, previous);
      else creating.delete(ctx);
    }
  };
}
