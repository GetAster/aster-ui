import { signal, type ReadonlySignal } from "@preact/signals-core";
import type { Collection } from "@getaster/data";
import type { PickerOptions } from "./options.ts";

const SEARCH_DELAY = 200;

/** Owns the short-lived query for the current search term. */
export class OptionSearch {
  readonly #term = signal("");
  readonly #collection = signal<Collection | undefined>(undefined);
  readonly term: ReadonlySignal<string> = this.#term;
  readonly collection: ReadonlySignal<Collection | undefined> = this.#collection;
  #source: PickerOptions | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;

  type(source: PickerOptions | undefined, text: string): void {
    if (!source || !text.trim() || source.small) return this.clear();
    clearTimeout(this.#timer);
    if (source !== this.#source) this.clear();
    this.#source = source;
    this.#timer = setTimeout(() => {
      this.#term.value = text;
      if (this.#collection.peek()) return;
      const list = source.search(this.#term);
      this.#collection.value = list;
      void list.ensure(0, source.pageSize).catch(() => {});
    }, SEARCH_DELAY);
  }

  clear(): void {
    clearTimeout(this.#timer);
    const list = this.#collection.peek();
    if (list) this.#source?.release(list);
    this.#collection.value = undefined;
    this.#term.value = "";
    this.#source = undefined;
  }
}
