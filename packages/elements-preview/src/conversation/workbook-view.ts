import { html } from "lit-html";
import type { Disclosure } from "@getaster/elements";
import type { OfficeCellLook, OfficeCellStyle, OfficeChart, OfficeFrame, OfficeShape, OfficeSheetValues } from "./preview.ts";

/** Words `workbookView` needs, already in the reader's language. */
export interface WorkbookText {
  readonly empty: string; readonly chart: string; readonly chartData: string; readonly category: string;
  /** Names a conditional formatting icon, such as "Icon 1 of 3". */
  readonly icon: (step: number, count: number) => string;
}

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = ""): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  return el;
};

/** Spreadsheet column names: A to Z, then AA onwards. */
function columnName(index: number): string {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name;
  return name;
}

function styleCell(cell: HTMLElement, style: OfficeCellStyle | undefined, alignment: string): void {
  const css = cell.style;
  css.textAlign = alignment;
  if (!style) return;
  css.fontFamily = `${CSS.escape(style.font)}, "Aster Sheet Fallback", system-ui, sans-serif`;
  css.fontSize = `${style.points}pt`;
  if (style.bold) css.fontWeight = "bold";
  if (style.italic) css.fontStyle = "italic";
  css.textDecoration = [style.underline ? "underline" : "", style.strike ? "line-through" : ""].filter(Boolean).join(" ");
  css.color = style.color ?? "";
  css.backgroundColor = style.fill ?? "";
  if (style.vertical) css.verticalAlign = style.vertical;
  if (style.wrap) cell.dataset.wrap = "";
  (["borderTop", "borderRight", "borderBottom", "borderLeft"] as const).forEach((side, i) => {
    const border = style.borders[i];
    if (border) css[side] = `${border[0]}px solid ${border[1] ?? "currentColor"}`;
  });
}

const SVG = "http://www.w3.org/2000/svg";
function drawing(width: number, height: number, ...parts: readonly (readonly [tag: string, attributes: Readonly<Record<string, string | number>>])[]): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  for (const [tag, attributes] of parts) {
    const part = svg.appendChild(document.createElementNS(SVG, tag));
    for (const [name, value] of Object.entries(attributes)) part.setAttribute(name, String(value));
  }
  return svg;
}

const LOW = "#c8372d", MIDDLE = "#d99a14", HIGH = "#2e8b4a", QUIET = "#8a8a8a", DARK = "#444444";
/** An icon from a conditional format, in the form its set uses. */
function icon([set, step, count]: NonNullable<OfficeCellLook["icon"]>, label: string): SVGSVGElement {
  const name = set.toLowerCase().slice(1), part = count > 1 ? step / (count - 1) : 1;
  const colour = name.endsWith("gray") ? QUIET : part < 1 / 3 ? LOW : part < 0.75 ? MIDDLE : HIGH;
  let svg: SVGSVGElement;
  switch (name) {
    case "arrows": case "arrowsgray":
      svg = drawing(16, 16, ["path", { d: "M8 1.5 14 8h-3.5v6.5h-5V8H2z", fill: colour, transform: `rotate(${180 - part * 180} 8 8)` }]); break;
    case "triangles":
      svg = drawing(16, 16, ["path", { d: part === 0 ? "M2 5h12l-6 7z" : part === 1 ? "M2 11h12L8 4z" : "M2 6.5h12v3H2z", fill: colour }]); break;
    case "stars": {
      const star = "M8 1.5 10 6l4.8.5-3.6 3.2 1 4.8L8 12l-4.2 2.5 1-4.8L1.2 6.5 6 6z", half = "M8 1.5V12l-4.2 2.5 1-4.8L1.2 6.5 6 6z";
      svg = drawing(16, 16, ["path", { d: star, fill: part === 1 ? MIDDLE : "white", stroke: MIDDLE }], ["path", { d: part > 0 && part < 1 ? half : "", fill: MIDDLE }]); break;
    }
    case "quarters": {
      const a = part * 2 * Math.PI, x = 8 + 6 * Math.sin(a), y = 8 - 6 * Math.cos(a);
      svg = drawing(16, 16, ["circle", { cx: 8, cy: 8, r: 6, fill: part === 1 ? DARK : "white", stroke: DARK }],
        ["path", { d: part > 0 && part < 1 ? `M8 8V2A6 6 0 ${part > 0.5 ? 1 : 0} 1 ${x} ${y}z` : "", fill: DARK }]); break;
    }
    case "rating": {
      const filled = step + (count === 4 ? 1 : 0);
      svg = drawing(16, 16, ...[0, 1, 2, 3].map(i => ["rect", { x: 1 + i * 3.7, y: 11 - i * 3, width: 2.8, height: 4 + i * 3, fill: i < filled ? "#2b6cb0" : "#c9c9c9" }] as const)); break;
    }
    case "boxes":
      svg = drawing(16, 16, ...[[2, 8.5], [8.5, 8.5], [2, 2], [8.5, 2]].map(([x, y], i) => ["rect", { x: x!, y: y!, width: 5.5, height: 5.5, fill: i < step ? "#2b6cb0" : "#c9c9c9" }] as const)); break;
    case "flags":
      svg = drawing(16, 16, ["path", { d: "M3.5 1.5v13", stroke: DARK, "stroke-width": 1.5 }], ["path", { d: "M4 2h9l-2.5 3L13 8H4z", fill: colour }]); break;
    case "symbols": case "symbols2": {
      const mark = part === 0 ? "m5 5 6 6m0-6-6 6" : part === 1 ? "m4.5 8.5 2.5 2.5 4.5-6" : "M8 4v5m0 2v1.2", ringed = name === "symbols";
      svg = drawing(16, 16, ["circle", { cx: 8, cy: 8, r: 7, fill: ringed ? colour : "none" }], ["path", { d: mark, stroke: ringed ? "white" : colour, "stroke-width": 2, fill: "none" }]); break;
    }
    case "signs":
      svg = drawing(16, 16, part === 0 ? ["path", { d: "m8 1 7 7-7 7-7-7z", fill: colour }] : part === 1 ? ["circle", { cx: 8, cy: 8, r: 6.5, fill: colour }] : ["path", { d: "m8 1.5 7 12.5H1z", fill: colour }]); break;
    default: {
      const own = name === "redtoblack" ? ["#222222", QUIET, "#e8a0a0", LOW] : count === 4 ? ["#222222", LOW, MIDDLE, HIGH] : undefined;
      svg = drawing(16, 16, ["circle", { cx: 8, cy: 8, r: 6.5, fill: own?.[step] ?? colour }]);
    }
  }
  svg.setAttribute("class", "ac-sheet-icon"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", label);
  return svg;
}

/** The sheet as a read-only table with its own formatting. Hidden rows and columns are left out; values are only ever inserted as text. */
function sheetTable(sheet: OfficeSheetValues, label: string, text: WorkbookText): HTMLTableElement {
  // aster-allow native-table: a workbook's own cells, spans and formatting; aster-grid shows records with columns the application defines
  const table = document.createElement("table");
  table.setAttribute("aria-label", label);
  table.dir = sheet.rightToLeft ? "rtl" : "ltr";
  const shown = (count: number, sizes: readonly number[] | undefined) => Array.from({ length: count }, (_, i) => i).filter(i => sizes?.[i] !== 0);
  const columns = shown(sheet.columns, sheet.columnWidths), rows = shown(sheet.rows.length, sheet.rowHeights);
  if (sheet.columnWidths) {
    table.dataset.sized = "";
    table.style.setProperty("--ac-sheet-width", `${columns.reduce((sum, c) => sum + sheet.columnWidths![c]!, 0)}px`);
    const group = table.appendChild(make("colgroup"));
    group.append(make("col", "ac-sheet-heading"));
    for (const c of columns) group.appendChild(make("col")).style.width = `${sheet.columnWidths[c]}px`;
  }
  const head = table.createTHead().insertRow();
  head.append(make("td"));
  for (const c of columns) { const th = head.appendChild(make("th")); th.scope = "col"; th.textContent = columnName(c); }
  const at = (row: number, column: number) => row * sheet.columns + column;
  const spans = new Map<number, readonly [number, number] | undefined>();
  for (const [top, left, bottom, right] of sheet.merges ?? []) {
    const over = rows.filter(r => r >= top && r <= bottom), across = columns.filter(c => c >= left && c <= right);
    for (const r of over) for (const c of across) spans.set(at(r, c), r === over[0] && c === across[0] ? [over.length, across.length] : undefined);
  }
  const extras = new Map((sheet.looks ?? []).map(([r, c, look]) => [at(r, c), look]));
  // As in a spreadsheet, long text runs on over the empty cells after it.
  const room = (r: number, c: number) => {
    let width = sheet.columnWidths![c]!;
    for (const next of columns) if (next > c) { if (sheet.rows[r]![next] || spans.has(at(r, next))) break; width += sheet.columnWidths![next]!; }
    return width;
  };
  const looks = new Map((sheet.presentation ?? []).map(([r, c, style, align]) => [at(r, c), [style, align] as const]));
  const body = table.createTBody();
  for (const r of rows) {
    const row = body.insertRow();
    if (sheet.rowHeights) { row.style.height = `${sheet.rowHeights[r]}px`; row.style.setProperty("--ac-row-height", `${sheet.rowHeights[r]}px`); }
    const heading = row.appendChild(make("th")); heading.scope = "row"; heading.appendChild(make("span")).textContent = String(r + 1);
    for (const c of columns) {
      const position = at(r, c), span = spans.get(position);
      if (spans.has(position) && !span) continue;
      const cell = row.insertCell();
      if (span) {
        [cell.rowSpan, cell.colSpan] = span;
        if (sheet.rowHeights) cell.style.setProperty("--ac-row-height", `${rows.slice(rows.indexOf(r)).slice(0, span[0]).reduce((sum, i) => sum + sheet.rowHeights![i]!, 0)}px`);
      }
      const extra = extras.get(position), look = looks.get(position), value = sheet.rows[r]![c] ?? "";
      if (extra?.icon) cell.append(icon(extra.icon, text.icon(extra.icon[1] + 1, extra.icon[2])));
      const content = cell.appendChild(make("span")); content.dir = "auto"; content.textContent = value;
      if (look) styleCell(cell, sheet.styles?.[look[0]], look[1]);
      if (value && !span && sheet.columnWidths && (look?.[1] ?? "left") === "left" && !sheet.styles?.[look?.[0] ?? -1]?.wrap) {
        const width = room(r, c);
        if (width > sheet.columnWidths[c]!) { cell.dataset.over = ""; content.style.setProperty("--ac-text-room", `${width - 5}px`); }
      }
      if (extra?.bar) {
        const [start, end, colour, fades] = extra.bar, at = (part: number) => `${Math.round(part * 1000) / 10}%`, soft = fades ? `color-mix(in srgb, ${colour}, white 70%)` : colour;
        const [low, high, first, last] = end < start ? [at(end), at(start), soft, colour] : [at(start), at(end), colour, soft];
        cell.style.backgroundImage = `linear-gradient(to ${sheet.rightToLeft ? "left" : "right"}, transparent ${low}, ${first} ${low}, ${last} ${high}, transparent ${high})`;
      }
    }
  }
  return table;
}

type Colour = readonly [number, number, number, number];
type Shape = { [key: string]: any };
const rgba = ([r, g, b, a]: Colour) => `rgba(${r}, ${g}, ${b}, ${a / 255})`;

/** Paints the drawing instructions the Excel engine lays out. An instruction it doesn't know is skipped. */
function paint(canvas: HTMLCanvasElement, chart: { readonly width: number; readonly height: number; readonly primitives: readonly unknown[] }): void {
  // Two device pixels per unit keep lines and text sharp on dense screens.
  canvas.width = chart.width * 2; canvas.height = chart.height * 2;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(2, 2);
  for (const primitive of chart.primitives) {
    const [kind, shape] = Object.entries(primitive as Record<string, Shape>)[0] ?? [];
    if (!shape) continue;
    ctx.save();
    ctx.beginPath();
    switch (kind) {
      case "Rect": ctx.roundRect(shape.x, shape.y, shape.w, shape.h, Math.max(0, shape.radius)); break;
      case "Circle": ctx.arc(shape.cx, shape.cy, shape.r, 0, 2 * Math.PI); break;
      case "Polygon": for (const [x, y] of shape.pts) ctx.lineTo(x, y); ctx.closePath(); break;
      case "Line":
        for (const [x, y] of shape.pts) ctx.lineTo(x, y);
        if (shape.dash) ctx.setLineDash([4, 3]);
        ctx.strokeStyle = rgba(shape.color); ctx.lineWidth = shape.width; ctx.stroke();
        break;
      case "Wedge": {
        // The engine measures angles from twelve o'clock.
        const start = shape.a0 - Math.PI / 2, end = shape.a1 - Math.PI / 2;
        ctx.arc(shape.cx, shape.cy, shape.r_outer, start, end);
        if (shape.r_inner > 0) ctx.arc(shape.cx, shape.cy, shape.r_inner, end, start, true); else ctx.lineTo(shape.cx, shape.cy);
        ctx.closePath();
        break;
      }
      case "Text":
        ctx.translate(shape.x, shape.y); ctx.rotate(shape.rotation);
        ctx.fillStyle = rgba(shape.color);
        ctx.font = `${shape.bold ? "bold" : "normal"} ${shape.size}px system-ui, sans-serif`;
        ctx.textAlign = shape.align.toLowerCase(); ctx.textBaseline = shape.valign.toLowerCase();
        ctx.fillText(shape.text, 0, 0);
        break;
    }
    if (shape.fill) { ctx.fillStyle = rgba(shape.fill); ctx.fill(); }
    if (shape.stroke) { ctx.strokeStyle = rgba(shape.stroke[0]); ctx.lineWidth = shape.stroke[1]; ctx.stroke(); }
    ctx.restore();
  }
}

function place(el: HTMLElement, [x, y, width, height]: OfficeFrame): void {
  el.style.setProperty("--ac-x", `${x}px`); el.style.setProperty("--ac-y", `${y}px`);
  el.style.setProperty("--ac-w", `${width}px`); el.style.setProperty("--ac-h", `${height}px`);
}

function shapeView(shape: OfficeShape): HTMLElement {
  const [, , w, h] = shape.frame, width = Math.max(w, 1), height = Math.max(h, 1), root = make("div", "ac-sheet-shape");
  const look = { fill: shape.fill ?? "none", stroke: shape.line ?? "none", "stroke-width": 1 };
  // A line without a colour of its own is black, as it would otherwise vanish.
  const stroke = { fill: "none", stroke: shape.line ?? shape.fill ?? "#000", "stroke-width": 1.5 };
  let svg: SVGSVGElement;
  switch (shape.kind) {
    case "ellipse": svg = drawing(width, height, ["ellipse", { cx: width / 2, cy: height / 2, rx: Math.max(0, width / 2 - 0.5), ry: Math.max(0, height / 2 - 0.5), ...look }]); break;
    case "triangle": svg = drawing(width, height, ["path", { d: `M${width / 2} 0.5 ${width - 0.5} ${height - 0.5}H0.5z`, ...look }]); break;
    case "line": svg = drawing(width, height, ["path", { d: `M0 0 ${w} ${h}`, ...stroke }]); break;
    case "arrow": {
      const angle = Math.atan2(h, w), tip = (turn: number) => `${w - 9 * Math.cos(angle + turn)} ${h - 9 * Math.sin(angle + turn)}`;
      svg = drawing(width, height, ["path", { d: `M0 0 ${w} ${h}`, ...stroke }], ["path", { d: `M${w} ${h} ${tip(0.4)} ${tip(-0.4)}z`, fill: stroke.stroke }]);
      break;
    }
    case "ink": svg = drawing(width, height, ["polyline", { points: shape.points.map(p => p.join(",")).join(" "), ...stroke, "stroke-width": shape.width, "stroke-linecap": "round", "stroke-linejoin": "round" }]); break;
    default: svg = drawing(width, height, ["rect", { x: 0.5, y: 0.5, width: Math.max(0, width - 1), height: Math.max(0, height - 1), rx: shape.kind === "rounded" ? Math.min(width, height) / 6 : 0, ...look }]);
  }
  svg.setAttribute("aria-hidden", "true");
  root.append(svg);
  if (shape.text) {
    const text = root.appendChild(make("div")), css = text.style;
    text.dir = shape.rightToLeft ? "rtl" : "auto"; text.textContent = shape.text;
    text.dataset.vertical = shape.vertical;
    css.textAlign = shape.align; css.fontSize = `${shape.size}pt`; css.color = shape.color ?? "";
    if (shape.font) css.fontFamily = `${CSS.escape(shape.font)}, system-ui, sans-serif`;
    if (shape.bold) css.fontWeight = "bold";
    if (shape.italic) css.fontStyle = "italic";
  }
  return root;
}

function chartCanvas(chart: OfficeChart, text: WorkbookText): HTMLCanvasElement {
  const canvas = make("canvas");
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", chart.title || text.chart);
  paint(canvas, chart);
  return canvas;
}

/** Pictures, shapes and charts over the cells, each where the sheet has it. */
function objects(sheet: OfficeSheetValues, text: WorkbookText): HTMLElement | undefined {
  const layer = make("div", "ac-sheet-objects");
  const add = (el: HTMLElement, frame: OfficeFrame) => { place(el, frame); layer.append(el); };
  for (const picture of sheet.pictures ?? []) {
    const img = make("img"), url = URL.createObjectURL(picture.image);
    img.alt = picture.alt;
    img.onload = img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
    add(img, picture.frame);
  }
  for (const shape of sheet.shapes ?? []) add(shapeView(shape), shape.frame);
  for (const line of sheet.sparklines ?? []) {
    const canvas = make("canvas");
    canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", text.chart);
    paint(canvas, { width: line.frame[2], height: line.frame[3], primitives: line.primitives });
    add(canvas, line.frame);
  }
  for (const chart of sheet.charts ?? []) if (chart.frame) { const canvas = chartCanvas(chart, text); canvas.className = "ac-sheet-chart"; add(canvas, chart.frame); }
  return layer.childElementCount ? layer : undefined;
}

/** A chart's values, after the sheet. A chart without a place in it is drawn here too. */
function chartFigure(chart: OfficeChart, text: WorkbookText): HTMLElement {
  const figure = make("figure"), title = chart.title || text.chart;
  if (!chart.frame) { const canvas = figure.appendChild(chartCanvas(chart, text)); canvas.className = "ac-sheet-chart"; }
  if (!chart.series.length) return figure;
  // aster-allow native-table: the chart's few source values as its text alternative, with row and column headings
  const table = document.createElement("table");
  table.setAttribute("aria-label", `${title}: ${text.chartData}`);
  const head = table.createTHead().insertRow();
  for (const name of [text.category, ...chart.series.map(series => series.name ?? "")]) { const th = head.appendChild(make("th")); th.scope = "col"; th.textContent = name; }
  const body = table.createTBody();
  for (let i = 0; i < Math.max(chart.categories.length, ...chart.series.map(series => series.values.length)); i++) {
    const row = body.insertRow(), heading = row.appendChild(make("th"));
    heading.scope = "row"; heading.textContent = chart.categories[i] || String(i + 1);
    for (const series of chart.series) row.insertCell().textContent = String(series.values[i] ?? "");
  }
  const data = figure.appendChild(document.createElement("aster-disclosure") as Disclosure);
  data.label = `${text.chartData}: ${title}`; data.body = html`${table}`;
  return figure;
}

/** Whether a cell's text is cut short by its column or row. */
const shortened = (cell: HTMLElement) => {
  const text = cell.lastElementChild;
  return !!text && (text.scrollWidth > text.clientWidth || text.scrollHeight > text.clientHeight + 1);
};

/**
 * One tab stop for the cells: a click or the arrow keys choose a cell, and a shortened one opens over its neighbours while chosen.
 * Hovering gives the same text as a tooltip.
 */
function readable(table: HTMLTableElement): void {
  let current = table.tBodies[0]?.querySelector("td") ?? undefined;
  if (current) current.tabIndex = 0;
  const cellAt = (e: Event) => (e.target as Element).closest<HTMLTableCellElement>("tbody td");
  const choose = (cell: HTMLTableCellElement) => {
    if (current) current.tabIndex = -1;
    current = cell; cell.tabIndex = 0;
    cell.focus({ preventScroll: true });
    cell.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  table.addEventListener("pointerover", e => {
    const cell = cellAt(e);
    if (cell && !cell.title && shortened(cell)) cell.title = cell.textContent ?? "";
  });
  table.addEventListener("click", e => { const cell = cellAt(e); if (cell) choose(cell); });
  table.addEventListener("focusin", e => { const cell = cellAt(e); if (cell && shortened(cell)) cell.dataset.open = ""; });
  table.addEventListener("focusout", e => { delete cellAt(e)?.dataset.open; });
  table.addEventListener("keydown", e => {
    const cell = cellAt(e);
    if (!cell || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const next = neighbour(table, cell, e.key);
    if (!next) return;
    e.preventDefault();
    choose(next);
  });
}

/** The cell an arrow, Home or End key leads to. */
function neighbour(table: HTMLTableElement, from: HTMLTableCellElement, key: string): HTMLTableCellElement | undefined {
  const rtl = getComputedStyle(table).direction === "rtl", { width, left } = from.getBoundingClientRect();
  const rows = [...table.tBodies[0]!.rows], row = rows.indexOf(from.parentElement as HTMLTableRowElement);
  const cells = (i: number) => [...rows[i]?.querySelectorAll("td") ?? []];
  /** The nearest cell, row by row, that covers a horizontal position. */
  const under = (start: number, step: number, x: number) => {
    for (let i = start; i >= 0 && i < rows.length; i += step) {
      const hit = cells(i).find(c => { const box = c.getBoundingClientRect(); return x >= box.left && x < box.right; });
      if (hit) return hit;
    }
    return undefined;
  };
  switch (key) {
    case "ArrowDown": return under(row + from.rowSpan, 1, left + Math.min(4, width / 2));
    case "ArrowUp": return under(row - 1, -1, left + Math.min(4, width / 2));
    case "ArrowLeft": case "ArrowRight": {
      const siblings = cells(row), forward = (key === "ArrowRight") !== rtl;
      return siblings[siblings.indexOf(from) + (forward ? 1 : -1)];
    }
    case "Home": return cells(row)[0];
    case "End": return cells(row).at(-1);
    default: return undefined;
  }
}

const built = new WeakMap<OfficeSheetValues, HTMLElement>();
/** One sheet as the workbook shows it: cells with their formatting, then pictures, shapes and charts over them. Built once per sheet, so a re-render keeps scroll positions and open chart data. */
export function workbookView(sheet: OfficeSheetValues, label: string, text: WorkbookText): HTMLElement {
  let root = built.get(sheet);
  if (root) return root;
  root = make("div", "ac-sheet");
  const charts = sheet.charts ?? [];
  if (sheet.columns && sheet.rows.length) {
    const page = root.appendChild(make("div", "ac-sheet-page")), over = objects(sheet, text);
    page.dir = sheet.rightToLeft ? "rtl" : "ltr";
    if (sheet.gridlines === false) page.dataset.plain = "";
    const table = page.appendChild(sheetTable(sheet, label, text));
    readable(table);
    if (over) page.append(over);
  }
  else if (!charts.length) root.appendChild(make("p", "ac-preview-message")).textContent = text.empty;
  for (const chart of charts) root.append(chartFigure(chart, text));
  built.set(sheet, root);
  return root;
}
