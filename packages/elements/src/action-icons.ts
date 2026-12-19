import { svg } from "lit-html";

const icon = (body: ReturnType<typeof svg>) => svg`<svg viewBox="0 0 16 16" aria-hidden="true">${body}</svg>`;

/** Familiar actions for compact toolbars and row controls. Supply the button's label separately. */
export const actionIcons = Object.freeze({
  copy: icon(svg`<rect x="5.5" y="5.5" width="7" height="8" rx="1"/><path d="M10 5.5V2.5h-7v8h2.5"/>`),
  refresh: icon(svg`<path d="M12.5 6a5 5 0 1 0 .2 3M12.5 2.5V6H9"/>`),
  sort: icon(svg`<path d="M4.5 13V3M2 5.5 4.5 3 7 5.5M11.5 3v10M9 10.5l2.5 2.5 2.5-2.5"/>`),
  advancedFilter: icon(svg`<path d="M1.5 3h9L7 7.5v4l-2 1V7.5zM12.5 3v10M11 6h3M11 10h3"/>`),
  filter: icon(svg`<path d="M2.5 3.5h11L9.5 8v4l-3 1V8z"/>`),
  columns: icon(svg`<rect x="2.5" y="3" width="11" height="10" rx="1"/><path d="M6.2 3v10M9.8 3v10"/>`),
  grip: icon(svg`<path d="M5 3h.01M11 3h.01M5 8h.01M11 8h.01M5 13h.01M11 13h.01"/>`),
  add: icon(svg`<path d="M8 3v10M3 8h10"/>`),
  edit: icon(svg`<path d="M10.5 3.5 12.5 5.5 6 12H4v-2zM9.5 4.5l2 2"/>`),
  remove: icon(svg`<path d="M3.5 4.5h9M6.5 4.5V3h3v1.5M5 4.5l.6 8.5h4.8l.6-8.5"/>`),
  save: icon(svg`<path d="M3.5 8.5 6.5 11.5 12.5 4.5"/>`),
  revert: icon(svg`<path d="M7 3 3.5 6.5 7 10M3.5 6.5h6a3 3 0 0 1 0 6H7"/>`),
  cancel: icon(svg`<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>`),
  table: icon(svg`<path d="M2 3.5h1.5M6 3.5h8M2 8h1.5M6 8h8M2 12.5h1.5M6 12.5h8"/>`),
  tiles: icon(svg`<rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/>`),
});
