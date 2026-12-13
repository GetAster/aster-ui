import { html, nothing } from "lit-html";
import type { Messages } from "@getaster/data";
import { defineMessages } from "../messages/messages.ts";
import type { View } from "../base/element.ts";
import type { MenuItem } from "../menu/menu.ts";
import { removeSort, sortDirection, type GridView } from "./view.ts";

const SORT_TEXT = defineMessages("aster.gridSort", {
  sort: "Sort",
  ascending: "Ascending",
  descending: "Descending",
  notSorted: "Not sorted",
  addToSort: "Add to sort",
});

export interface GridHeaderControlsOptions {
  readonly title: string;
  readonly hint: string;
  /** What the column means. With one, the header's tooltip shows it above the hint, in place of the native title. */
  readonly description?: string | undefined;
  readonly refusal?: string | undefined;
  /** One-based priority among effective sort keys. */
  readonly sort?: { readonly descending: boolean; readonly index: number; readonly total: number } | undefined;
  readonly tabIndex?: number;
  readonly onSort?: (event: MouseEvent) => void;
  readonly onPointerDown?: (event: PointerEvent) => void;
  readonly menu?: { readonly label: string; readonly open: (event: MouseEvent) => void } | undefined;
  readonly resize?: { readonly start: (event: PointerEvent) => void; readonly reset: () => void } | undefined;
}

/** The host owns the columnheader wrapper, sort semantics and layout. */
export function gridHeaderControls(options: GridHeaderControlsOptions): View {
  const { title, hint, description, refusal, sort, tabIndex = -1, onSort, onPointerDown, menu, resize } = options;
  const described = !!description?.trim();
  return html`<aster-tooltip .content=${described ? () => html`${description}<span class="aster-tooltip-note">${hint}</span>` : undefined}><button type="button" class="aster-grid-sort" tabindex=${tabIndex} title=${described ? nothing : hint}
    @pointerdown=${onPointerDown} @click=${onSort}>
    <span>${title}</span>
    ${sort ? html`<svg class="aster-grid-sort-mark" viewBox="0 0 10 10" aria-hidden="true">
      <path d=${sort.descending ? "M2 3.5 5 6.5l3-3" : "M2 6.5 5 3.5l3 3"}/></svg>
      ${sort.total > 1 ? html`<small>${sort.index}</small>` : nothing}` : nothing}
  </button></aster-tooltip>
  ${refusal ? html`<span class="aster-sr-only">${refusal}</span>` : nothing}
  ${menu ? html`<button type="button" class="aster-grid-header-menu" tabindex=${tabIndex} aria-label=${menu.label} @click=${menu.open}>
    <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.8 5 6.8l3-3"/></svg>
  </button>` : nothing}
  ${resize ? html`<span class="aster-grid-resize" aria-hidden="true" @pointerdown=${resize.start} @dblclick=${resize.reset}></span>` : nothing}`;
}

export interface GridSortMenuLabels {
  readonly sort?: string;
  readonly ascending?: string;
  readonly descending?: string;
  readonly notSorted?: string;
  readonly addToSort?: string;
}
export interface GridSortMenuOptions {
  readonly multi: boolean;
  readonly labels?: GridSortMenuLabels;
  /** The page's messages, for the default labels. */
  readonly messages?: Messages | undefined;
  readonly change: (view: GridView) => void;
}

/** Actions use the captured view; the host applies policy before offering them. */
export function gridSortMenu(view: GridView, field: string, options: GridSortMenuOptions): Extract<MenuItem, { kind: "group" }> {
  const sorted = view.sort.find((key) => key.field === field);
  const { labels = {}, change, messages } = options;
  return { kind: "group", label: labels.sort ?? SORT_TEXT.in(messages, "sort"), items: [
    { kind: "radio", label: labels.ascending ?? SORT_TEXT.in(messages, "ascending"), checked: !!sorted && !sorted.descending, run: () => change(sortDirection(view, field, false, false)) },
    { kind: "radio", label: labels.descending ?? SORT_TEXT.in(messages, "descending"), checked: !!sorted?.descending, run: () => change(sortDirection(view, field, true, false)) },
    { kind: "radio", label: labels.notSorted ?? SORT_TEXT.in(messages, "notSorted"), checked: !sorted, run: () => change(removeSort(view, field)) },
    ...(options.multi && view.sort.length > 0 && !sorted ? [{ label: labels.addToSort ?? SORT_TEXT.in(messages, "addToSort"), run: () => change(sortDirection(view, field, false, true)) }] : []),
  ] };
}
