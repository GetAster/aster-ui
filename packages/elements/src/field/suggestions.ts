import { signal } from "@preact/signals-core";
import { keyOf } from "@getaster/data";
import { html, nothing } from "lit-html";
import { PickerOptions } from "../picker/options.ts";
import { moreOptions, nearOptionEnd, nextOption, optionId, optionListId, optionPopup, revealOption } from "../picker/option-popup.ts";
import { OptionSearch } from "../picker/option-search.ts";

export type TextSuggestions = readonly string[] | PickerOptions;

const sourceSettings = new Set(["set", "filter", "orderBy", "display", "searchFields", "pageSize"]);

export function validateTextSuggestions(value: unknown, path: string): asserts value is TextSuggestions {
  if (value instanceof PickerOptions) {
    if (value.type.field(value.display)?.type !== "Edm.String") {
      throw new TypeError(`${path}.display must name an Edm.String field`);
    }
    for (const [name, setting] of Object.entries(value.spec)) {
      if (setting !== undefined && !sourceSettings.has(name)) throw new TypeError(`${path}.${name} is not used for text suggestions`);
    }
  } else if (!Array.isArray(value) || !Array.from(value).every(item => typeof item === "string")) {
    throw new TypeError(`${path} must be an array of strings or PickerOptions`);
  }
}

/** Maintains the list independently of the editable text. */
export class SuggestionPopup {
  readonly #open = signal(false);
  readonly #query = signal("");
  readonly #active = signal(-1);
  readonly #search = new OptionSearch();

  close(): void {
    this.#open.value = false;
    this.#query.value = "";
    this.#active.value = -1;
    this.#search.clear();
  }

  #show(source: PickerOptions | undefined): void {
    if (this.#open.peek()) return;
    this.#open.value = true;
    if (source) void source.all.ensure(0, source.pageSize).catch(() => {});
  }

  view(source: TextSuggestions, host: HTMLElement, id: string, label: string, choose: (value: string) => void) {
    const open = this.#open.value;
    const query = this.#query.value;
    const recordSource = source instanceof PickerOptions ? source : undefined;
    const search = this.#search.collection.value;
    const list = search ?? recordSource?.all;
    const term = query.trim().toLowerCase();
    const waiting = Boolean(term && recordSource && !recordSource.small
      && (!search || this.#search.term.value.trim().toLowerCase() !== term || search.status.value === "loading"));
    const values = new Set<string>();
    if (open && !waiting) {
      if (source instanceof PickerOptions) {
        const searchFields = source.spec.searchFields ?? [source.display];
        for (const entity of list?.items.value ?? []) {
          if (!entity) continue;
          const stored = source.ctx.store.get(source.spec.set, keyOf(source.type, entity));
          const value = entity[source.display];
          if (typeof value !== "string" || !value.trim() || stored?.hidden?.has(source.display)
            || (stored?.known && !stored.known.has(source.display))) continue;
          if (!term || search || searchFields.some(field => !stored?.hidden?.has(field)
            && (!stored?.known || stored.known.has(field))
            && String(entity[field] ?? "").toLowerCase().includes(term))) values.add(value);
        }
      } else {
        for (const value of source) {
          if (value.trim() && value.toLowerCase().includes(term)) values.add(value);
          if (values.size === 50) break;
        }
      }
    }
    const options = [...values];
    const active = Math.min(this.#active.value, options.length - 1);
    const pick = (value: string) => {
      this.close();
      choose(value);
    };
    const more = () => moreOptions(list, recordSource?.pageSize ?? 50);
    const status = waiting || list?.status.value === "loading" ? "Searching…"
      : list?.status.value === "error" ? "Suggestions unavailable."
      : options.length ? `${options.length} ${options.length === 1 ? "suggestion" : "suggestions"}` : "No suggestions.";
    const listId = optionListId(id);
    return {
      toggle: () => this.#open.peek() ? this.close() : this.#show(recordSource),
      input: (event: InputEvent) => {
        if (event.isComposing) {
          this.close();
          return;
        }
        const text = (event.target as HTMLInputElement).value;
        this.#query.value = text;
        this.#active.value = -1;
        this.#show(recordSource);
        this.#search.type(recordSource, text);
      },
      combobox: {
        listId, open,
        active: open && active >= 0 ? optionId(id, active) : undefined,
        keydown: (event: KeyboardEvent) => {
          if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          if (event.key === "Escape" && open) {
            event.preventDefault();
            event.stopPropagation();
            return this.close();
          }
          if (event.key === "Enter" && open) {
            const current = options[active];
            if (current === undefined) return this.close();
            event.preventDefault();
            return pick(current);
          }
          const next = nextOption(event.key, active, options.length);
          if (next === undefined || (!open && event.key.startsWith("Page"))) return;
          event.preventDefault();
          if (!open) this.#active.value = event.key === "ArrowUp" ? Number.MAX_SAFE_INTEGER : 0;
          this.#show(recordSource);
          if (!options.length) return;
          const index = Math.max(0, Math.min(next, options.length - 1));
          this.#active.value = index;
          if (index >= options.length - 5 && !waiting) more();
          revealOption(host, id, index);
        },
      },
      popup: html`${optionPopup({ anchor: id, label, open, more: event => { if (!waiting && nearOptionEnd(event)) more(); },
        options: options.length
          ? html`${options.map((value, index) => html`<div class="aster-option" id=${optionId(id, index)} role="option"
            aria-selected=${active === index ? "true" : "false"} ?data-active=${active === index}
            @pointerdown=${(event: PointerEvent) => event.preventDefault()} @click=${() => pick(value)}>${value}</div>`)}`
          : html`<div class="aster-picker-empty">${status}</div>` })}
        <div class="aster-sr-only" role="status">${open ? status : nothing}</div>`,
    };
  }
}
