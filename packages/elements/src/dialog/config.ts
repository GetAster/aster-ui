/** A header appears when the dialog has a title, unless `header` says otherwise. */
export function dialogHeaderShown(title: string | undefined, header: boolean | undefined): boolean {
  return header ?? (title !== undefined && title !== "");
}

/** The close control belongs to the header and is off by default, preserving today's dialogs. */
export function dialogCloseShown(header: boolean, showCloseButton: boolean | undefined): boolean {
  return header && showCloseButton === true;
}

export type SheetEdge = "bottom" | "top" | "left" | "right";

/** Left and right are the physical edges; the reading direction does not mirror them. */
export function sheetEdge(value: unknown): SheetEdge {
  if (value !== "bottom" && value !== "top" && value !== "left" && value !== "right") {
    throw new TypeError('edge must be "bottom", "top", "left" or "right"');
  }
  return value;
}

export function sheetHorizontal(edge: SheetEdge): boolean {
  return edge === "left" || edge === "right";
}

/** The sign of the scroll offset toward open: top and left sheets scroll in the negative direction. */
export function sheetSign(edge: SheetEdge): 1 | -1 {
  return edge === "top" || edge === "left" ? -1 : 1;
}
