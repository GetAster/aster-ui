import { html, nothing } from "lit-html";
import type { Collection } from "@getaster/data";
import type { View } from "../base/element.ts";
import { styles } from "../base/styles.ts";
import { anchorPlace, openWhen } from "../overlay/anchor.ts";

export function optionListId(anchor: string): string {
  return `${anchor}-options`;
}

export function optionId(anchor: string, index: number): string {
  return `${anchor}-option-${index}`;
}

export function optionPopup(settings: {
  readonly anchor: string;
  readonly label: string;
  readonly open: boolean;
  readonly options: View;
  readonly more: (event: Event) => void;
  readonly columns?: { readonly tracks: string; readonly header: View } | undefined;
  readonly multiple?: boolean;
}) {
  const { anchor, label, open, options, more, columns, multiple } = settings;
  const id = optionListId(anchor);
  const multi = multiple ? "true" : nothing;
  if (columns) return html`<div class="aster-picker-list aster-popover" popover="manual" ${openWhen(open)} data-columns
    ${styles({ ...anchorPlace(anchor), "grid-template-columns": columns.tracks })} @scroll=${more}>
    ${columns.header}<div class="aster-picker-options" id=${id} role="listbox" aria-label=${label} aria-multiselectable=${multi}>${options}</div>
  </div>`;
  return html`<div class="aster-picker-list aster-popover" popover="manual" ${openWhen(open)} ${styles(anchorPlace(anchor))}
    id=${id} role="listbox" aria-label=${label} aria-multiselectable=${multi} @scroll=${more}>${options}</div>`;
}

export function nextOption(key: string, active: number, count: number): number | undefined {
  switch (key) {
    case "ArrowDown": return active + 1;
    case "ArrowUp": return active < 0 ? count - 1 : active - 1;
    case "PageDown": return active + 10;
    case "PageUp": return active - 10;
    default: return undefined;
  }
}

export function revealOption(host: Element, anchor: string, index: number): void {
  host.querySelector(`#${CSS.escape(optionId(anchor, index))}`)?.scrollIntoView({ block: "nearest" });
}

export function moreOptions(list: Collection | undefined, pageSize: number): void {
  if (!list || list.complete.peek()) return;
  void list.ensure(0, list.items.peek().filter(item => item !== undefined).length + pageSize).catch(() => {});
}

export function nearOptionEnd(event: Event): boolean {
  const el = event.currentTarget as HTMLElement;
  return el.scrollTop + el.clientHeight > el.scrollHeight - 80;
}
