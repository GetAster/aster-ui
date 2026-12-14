import { text } from "./mail-language.js";

function columnName(index) {
  return index < 26 ? String.fromCharCode(65 + index) : "A" + String.fromCharCode(39 + index);
}

function renderCell(cell, style, alignment) {
  if (!style) return;
  const css = cell.style;
  css.fontFamily = CSS.escape(style.font) + ", system-ui, sans-serif";
  css.fontSize = style.points + "pt";
  css.fontWeight = style.bold ? "bold" : "normal";
  css.fontStyle = style.italic ? "italic" : "normal";
  css.textDecoration = [style.underline ? "underline" : "", style.strike ? "line-through" : ""].filter(Boolean).join(" ");
  css.color = style.color ?? "";
  css.backgroundColor = style.fill ?? "";
  css.textAlign = alignment;
  if (style.wrap) cell.classList.add("mail-sheet-wrap");
  for (const [index, side] of ["Top", "Right", "Bottom", "Left"].entries()) {
    const border = style.borders[index];
    if (border) css["border" + side] = `${border[0]}px solid ${border[1] ?? "currentColor"}`;
  }
}

function renderTable(sheet, label) {
  const table = document.createElement("table");
  table.setAttribute("aria-label", label);
  table.dir = sheet.rightToLeft ? "rtl" : "ltr";
  const visibleColumns = sheet.columnWidths.flatMap((width, index) => width > 0 ? [index] : []);
  const visibleRows = sheet.rowHeights.flatMap((height, index) => height > 0 ? [index] : []);
  const columns = table.appendChild(document.createElement("colgroup"));
  columns.appendChild(document.createElement("col")).className = "mail-sheet-row-number";
  for (const index of visibleColumns) {
    const col = columns.appendChild(document.createElement("col"));
    col.style.width = sheet.columnWidths[index] + "px";
  }
  const trackSizes = visibleColumns.map(index => sheet.columnWidths[index] + "px");
  table.style.setProperty("--mail-sheet-tracks", ["var(--mail-sheet-heading)", ...trackSizes].join(" + "));
  const header = table.createTHead().insertRow();
  header.append(document.createElement("td"));
  for (const index of visibleColumns) {
    const column = header.appendChild(document.createElement("th"));
    column.scope = "col";
    column.textContent = columnName(index);
  }
  const merges = new Map();
  for (const [top, left, bottom, right] of sheet.merges) {
    const rows = visibleRows.filter(row => row >= top && row <= bottom);
    const cols = visibleColumns.filter(col => col >= left && col <= right);
    for (const row of rows) {
      for (const col of cols) {
        const span = row === rows[0] && col === cols[0] ? [rows.length, cols.length] : null;
        merges.set(row * sheet.columns + col, span);
      }
    }
  }
  const presentations = new Map(sheet.presentation.map(([row, col, style, align]) => [row * sheet.columns + col, [style, align]]));
  const body = table.createTBody();
  for (const rowIndex of visibleRows) {
    const row = body.insertRow();
    row.style.height = sheet.rowHeights[rowIndex] + "px";
    const heading = row.appendChild(document.createElement("th"));
    heading.scope = "row";
    heading.textContent = String(rowIndex + 1);
    for (const colIndex of visibleColumns) {
      const value = sheet.rows[rowIndex][colIndex];
      const position = rowIndex * sheet.columns + colIndex;
      const merge = merges.get(position);
      if (merge === null) continue;
      const cell = row.insertCell();
      if (merge) [cell.rowSpan, cell.colSpan] = merge;
      const content = cell.appendChild(document.createElement("span"));
      content.dir = "auto";
      content.textContent = value;
      const presentation = presentations.get(position);
      if (presentation) renderCell(cell, sheet.styles[presentation[0]], presentation[1]);
    }
  }
  return table;
}

const color = ([r, g, b, a]) => `rgba(${r}, ${g}, ${b}, ${a / 255})`;

function chartValues(chart) {
  const table = document.createElement("table");
  table.className = "mail-chart-values";
  const header = table.createTHead().insertRow();
  for (const title of [text("Category"), ...chart.series.map(series => series.name)]) {
    const column = header.appendChild(document.createElement("th"));
    column.scope = "col";
    column.textContent = title;
  }
  const body = table.createTBody();
  const count = Math.max(chart.categories.length, ...chart.series.map(series => series.values.length));
  for (let index = 0; index < count; index++) {
    const row = body.insertRow();
    const category = row.appendChild(document.createElement("th"));
    category.scope = "row";
    category.textContent = chart.categories[index] || String(index + 1);
    for (const series of chart.series) row.insertCell().textContent = series.values[index] ?? "";
  }
  return table;
}

function paintChart(canvas, primitives) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const path = points => {
    for (const [x, y] of points) ctx.lineTo(x, y);
  };
  const fill = value => {
    if (!value) return;
    ctx.fillStyle = color(value);
    ctx.fill();
  };
  const stroke = (value, width) => {
    if (!value) return;
    ctx.strokeStyle = color(value);
    ctx.lineWidth = width;
    ctx.stroke();
  };
  for (const primitive of primitives) {
    const [kind, shape] = Object.entries(primitive)[0];
    ctx.save();
    ctx.beginPath();
    switch (kind) {
      case "Rect": ctx.roundRect(shape.x, shape.y, shape.w, shape.h, Math.max(0, shape.radius)); break;
      case "Circle": ctx.arc(shape.cx, shape.cy, shape.r, 0, 2 * Math.PI); break;
      case "Polygon": path(shape.pts); ctx.closePath(); break;
      case "Line":
        path(shape.pts);
        if (shape.dash) ctx.setLineDash([4, 3]);
        stroke(shape.color, shape.width);
        break;
      case "Wedge": {
        const start = shape.a0 - Math.PI / 2;
        const end = shape.a1 - Math.PI / 2;
        ctx.arc(shape.cx, shape.cy, shape.r_outer, start, end);
        if (shape.r_inner > 0) ctx.arc(shape.cx, shape.cy, shape.r_inner, end, start, true);
        else ctx.lineTo(shape.cx, shape.cy);
        ctx.closePath();
        break;
      }
      case "Text":
        ctx.translate(shape.x, shape.y);
        ctx.rotate(shape.rotation);
        ctx.fillStyle = color(shape.color);
        ctx.font = `${shape.bold ? "bold" : "normal"} ${shape.size}px system-ui, sans-serif`;
        ctx.textAlign = shape.align.toLowerCase();
        ctx.textBaseline = shape.valign.toLowerCase();
        ctx.fillText(shape.text, 0, 0);
        break;
    }
    fill(shape.fill);
    if (shape.stroke) stroke(...shape.stroke);
    ctx.restore();
  }
}

export function renderSheet(sheet, label) {
  const root = document.createElement("div");
  root.className = "mail-sheet-preview";
  if (sheet.columns) {
    const scroll = root.appendChild(document.createElement("div"));
    scroll.className = "mail-sheet-scroll";
    scroll.dir = sheet.rightToLeft ? "rtl" : "ltr";
    scroll.tabIndex = 0;
    scroll.setAttribute("role", "region");
    scroll.setAttribute("aria-label", label);
    scroll.append(renderTable(sheet, label));
  }
  for (const chart of sheet.charts) {
    const figure = root.appendChild(document.createElement("figure"));
    const caption = figure.appendChild(document.createElement("figcaption"));
    caption.textContent = chart.title || text("Workbook chart");
    const scroll = figure.appendChild(document.createElement("div"));
    scroll.className = "mail-chart-scroll";
    scroll.tabIndex = 0;
    scroll.setAttribute("role", "region");
    scroll.setAttribute("aria-label", caption.textContent);
    const canvas = scroll.appendChild(document.createElement("canvas"));
    canvas.width = chart.width;
    canvas.height = chart.height;
    canvas.role = "img";
    canvas.setAttribute("aria-label", caption.textContent);
    paintChart(canvas, chart.primitives);
    if (chart.series?.length) {
      const detail = figure.appendChild(document.createElement("aster-disclosure"));
      detail.label = text("Chart data");
      detail.body = chartValues(chart);
      const description = figure.appendChild(document.createElement("span"));
      description.id = "mail-chart-text-" + crypto.randomUUID();
      description.className = "aster-sr-only";
      description.textContent = text("Source values are available in Chart data.");
      canvas.setAttribute("aria-describedby", description.id);
    }
  }
  return root;
}
