import { animate, cancelMotion, durationOf, motionAt } from "./motion.ts";

/** Above this many moving elements a change appears without motion. */
const MOST = 150;
/** Above this many rows a still picture costs more layout than it shows; a blank cover stands in. */
const MOST_STILL = 40;

const near = (rect: DOMRect, viewport: DOMRect, margin: number) =>
  rect.width > 0 && rect.bottom >= viewport.top - margin && rect.top <= viewport.bottom + margin;
function timing(owner: Element, token: string) {
  const style = getComputedStyle(owner);
  return { duration: durationOf(style, token), easing: style.getPropertyValue("--aster-ease").trim() || "ease" };
}

/**
 * Where each element in `scope` keyed by `data-<key>` is now, within
 * `viewport` plus `margin`. Includes running transforms.
 */
export function measureKeys(scope: Element, viewport: DOMRect, margin: number, key = "key"): Map<string, DOMRect> {
  const rects = new Map<string, DOMRect>();
  for (const element of scope.querySelectorAll<HTMLElement>(`[data-${key}]`)) {
    const rect = element.getBoundingClientRect();
    if (near(rect, viewport, margin)) rects.set(element.dataset[key]!, rect);
  }
  return rects;
}

/** How a keyed change plays; see {@link playKeys}. */
interface Play {
  /** More elements than this passing others is a wholesale change. Default: no limit. */
  readonly crossing?: number;
  /** An opaque still picture of what was shown, from {@link stillRows}, to fade out over a wholesale change. */
  readonly still?: (() => HTMLElement) | undefined;
  /** The `data-` attribute the elements are keyed by, as {@link measureKeys} took it. Default: `key`. */
  readonly key?: string;
}

/**
 * Moves each keyed element in `scope` from where `first` recorded it to
 * where it is now; elements without a recorded place, or that moved more
 * than a viewport, fade in. Given `crossing`, a wholesale change, where
 * more than that many elements would pass others (`scope` lists them top to
 * bottom) or most of what shows is new, crossfades instead: the `still`
 * picture dissolves into what replaced it, or without one everything that
 * changed fades in. Only paint-time properties are animated, so the
 * committed DOM, focus and hit-testing are untouched. Returns how many
 * elements change: none when motion is off or more than 150 would.
 */
export function playKeys(owner: Element, scope: Element, first: ReadonlyMap<string, DOMRect>, viewport: DOMRect, margin: number, how: Play = {}): number {
  cancelMotion(owner);
  if (motionAt(owner, "reorder") === "off" || first.size === 0) return 0;
  const moves: [HTMLElement, number, number, number][] = [], enters: HTMLElement[] = [];
  let stayed = 0;
  const key = how.key ?? "key";
  for (const element of scope.querySelectorAll<HTMLElement>(`[data-${key}]`)) {
    const rect = element.getBoundingClientRect();
    if (!near(rect, viewport, margin)) continue;
    const from = first.get(element.dataset[key]!);
    if (!from || Math.abs(from.top - rect.top) > viewport.height) enters.push(element);
    else if (Math.abs(from.left - rect.left) >= 0.5 || Math.abs(from.top - rect.top) >= 0.5) moves.push([element, from.left - rect.left, from.top - rect.top, from.top]);
    else stayed++;
    if (moves.length + enters.length > MOST) return 0;
  }
  const still = how.still;
  const wholesale = moves.length - ordered(moves.map((m) => m[3])) > (how.crossing ?? Infinity) || (how.crossing !== undefined && enters.length > moves.length + stayed);
  if (wholesale) {
    enters.push(...moves.splice(0).map((m) => m[0]));
    if (still) {
      // One opaque picture dissolving into what is under it: no row needs its own fade.
      // Its timing is read first: reading style after the picture goes in would style it at once.
      const fade = timing(owner, "--aster-t-ink");
      const frame = still();
      const animation = animate(frame, [{ opacity: 1 }, { opacity: 0 }], { ...fade, fill: "forwards", owner, id: "flip" });
      if (animation) { animation.addEventListener("finish", () => frame.remove()); animation.addEventListener("cancel", () => frame.remove()); }
      else frame.remove();
      return animation ? enters.length : 0;
    }
  }
  const move = timing(owner, "--aster-t-morph");
  for (const [element, x, y] of moves) animate(element, [{ translate: `${x}px ${y}px` }, { translate: "0 0" }], { ...move, owner, id: "flip" });
  fadeIn(owner, enters);
  return moves.length + enters.length;
}

/**
 * A still picture of the keyed children of `list` showing in its scrolling
 * parent, taken now, on the background they show against; the function
 * returned puts it back over the parent's visible area, inert and hidden from
 * assistive technology, under anything the list keeps above its rows. With
 * more than 40 children showing, the picture is the background alone, so
 * what replaces them fades in. Undefined when no keyed child shows.
 */
export function stillRows(list: HTMLElement): (() => HTMLElement) | undefined {
  const host = list.parentElement;
  if (!host) return undefined;
  const outer = host.getBoundingClientRect();
  const area = new DOMRect(outer.left + host.clientLeft, outer.top + host.clientTop, host.clientWidth, host.clientHeight);
  const shown = [...list.querySelectorAll<HTMLElement>(":scope > [data-key]")].filter((row) => {
    const rect = row.getBoundingClientRect();
    return rect.bottom > area.top && rect.top < area.bottom;
  });
  if (!shown.length) return undefined;
  const frame = document.createElement("div");
  if (shown.length <= MOST_STILL) {
    const box = list.getBoundingClientRect(), copy = list.cloneNode(false) as HTMLElement;
    for (const row of shown) copy.append(row.cloneNode(true));
    // A picture names no record: nothing in it is found by id or key.
    for (const element of [copy, ...copy.querySelectorAll("[id], [data-key]")]) { element.removeAttribute("id"); element.removeAttribute("data-key"); }
    Object.assign(copy.style, { position: "absolute", left: `${box.left - area.left}px`, top: `${shown[0]!.getBoundingClientRect().top - area.top}px`, width: `${box.width}px`, margin: "0px" });
    frame.append(copy);
  }
  frame.inert = true;
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, { position: "absolute", width: `${area.width}px`, height: `${area.height}px`, margin: "0px", overflow: "hidden", pointerEvents: "none", zIndex: "1", background: backdrop(list), contain: "strict", willChange: "opacity" });
  return () => {
    // Placed from the parent's offsets, which name the frame's containing block, read while
    // layout is still clean: the picture is styled and laid out with the next frame, not here.
    const box = host.getBoundingClientRect();
    Object.assign(frame.style, { left: `${host.offsetLeft + area.left - box.left}px`, top: `${host.offsetTop + area.top - box.top}px` });
    host.append(frame);
    return frame;
  };
}

/** The colour `element` shows against: its own background or its nearest opaque ancestor's. */
function backdrop(element: Element): string {
  for (let node: Element | null = element; node; node = node.parentElement) {
    const colour = getComputedStyle(node).backgroundColor;
    if (colour && colour !== "transparent" && !/^rgba\(.*,\s*0\)$/.test(colour)) return colour;
  }
  return "Canvas";
}

/** Fades `elements` in where they are, alongside any motion `owner` is playing. */
export function fadeIn(owner: Element, elements: Iterable<Element>): void {
  const fade = timing(owner, "--aster-t-ink");
  for (const element of elements) animate(element, [{ opacity: 0 }, { opacity: 1 }], { ...fade, owner, id: "flip" });
}

/** How many of `values` can stay in their order: the longest increasing run, not necessarily adjacent. */
function ordered(values: readonly number[]): number {
  const tails: number[] = [];
  for (const value of values) {
    let low = 0, high = tails.length;
    while (low < high) { const mid = (low + high) >> 1; if (tails[mid]! < value) low = mid + 1; else high = mid; }
    tails[low] = value;
  }
  return tails.length;
}

/** A switch between two views of the same records; see {@link switchViews}. */
export interface ViewSwitch {
  /** Plays the change into `incoming`, which is in the document with focus and selection already in place. */
  into(incoming: Element): void;
}

/** How long a switch waits for `into` before it lets the outgoing view go. */
const SWITCH_LIMIT_MS = 1000;
const switching = new WeakMap<Element, () => void>();

/**
 * Takes `outgoing` out of the document, in place of `outgoing.remove()`,
 * and returns the {@link ViewSwitch} to call once the incoming view is in
 * place. Where the `switch` effect plays, a still picture of `outgoing`
 * stays over the incoming view, inert and hidden from assistive technology,
 * and fades out while the incoming records fade in; the record keyed
 * `anchor` (its `data-key`) is there at once. Where it does not play, the
 * switch is instant. A newer switch in the same container ends this one.
 */
export function switchViews(outgoing: HTMLElement, options: { readonly anchor?: string | undefined } = {}): ViewSwitch {
  const parent = outgoing.parentElement;
  if (parent) switching.get(parent)?.();
  if (!parent || motionAt(outgoing, "switch") === "off") {
    outgoing.remove();
    return { into() {} };
  }
  const ghost = still(outgoing);
  const animations: Animation[] = [];
  const end = () => {
    for (const animation of animations.splice(0)) animation.cancel();
    ghost.remove();
    clearTimeout(limit);
    if (switching.get(parent) === end) switching.delete(parent);
  };
  const limit = setTimeout(end, SWITCH_LIMIT_MS);
  switching.set(parent, end);
  return {
    into(incoming) {
      if (switching.get(parent) !== end || !incoming.isConnected) { end(); return; }
      clearTimeout(limit);
      const style = getComputedStyle(incoming);
      const easing = style.getPropertyValue("--aster-ease").trim() || "ease";
      const play = (element: Element, keyframes: Keyframe[], duration: number, fill: FillMode) => {
        const animation = animate(element, keyframes, { duration, easing, fill, id: "switch" });
        if (animation) animations.push(animation);
      };
      play(ghost, [{ opacity: 1 }, { opacity: 0 }], durationOf(style, "--aster-t-ink"), "forwards");
      const key = options.anchor;
      const anchor = key === undefined ? null : incoming.querySelector(`[data-key="${CSS.escape(key)}"]`);
      for (const element of around(incoming, anchor)) play(element, [{ opacity: 0 }, { opacity: 1 }], durationOf(style, "--aster-t-morph"), "backwards");
      void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => { if (switching.get(parent) === end) end(); });
    },
  };
}

/** What fades so that `anchor` stays solid: the siblings along its path to `root`, or `root` itself without an anchor. */
function around(root: Element, anchor: Element | null): Element[] {
  if (!anchor || anchor === root || !root.contains(anchor)) return [root];
  const fading: Element[] = [];
  for (let node: Element = anchor; node !== root && node.parentElement; node = node.parentElement) {
    for (const sibling of node.parentElement.children) if (sibling !== node) fading.push(sibling);
  }
  return fading;
}

/**
 * Replaces `view` with a still copy of what it shows, where it shows it: its
 * rendered children cloned into a plain element that carries the host's
 * computed style and its scroll positions. The copy holds no data, takes no
 * input and is not announced.
 */
function still(view: HTMLElement): HTMLElement {
  const frame = view.getBoundingClientRect();
  const scrolled = scrollPositions(view);
  const computed = getComputedStyle(view);
  const ghost = document.createElement("div");
  for (const name of computed) ghost.style.setProperty(name, computed.getPropertyValue(name));
  ghost.className = view.className;
  for (const child of view.childNodes) ghost.append(child.cloneNode(true));
  for (const element of ghost.querySelectorAll("[id]")) element.removeAttribute("id");
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  Object.assign(ghost.style, {
    position: "absolute", left: "0px", top: "0px", right: "auto", bottom: "auto", margin: "0px",
    boxSizing: "border-box", width: `${frame.width}px`, height: `${frame.height}px`,
    pointerEvents: "none", zIndex: "1", transition: "none", animation: "none",
  });
  view.before(ghost);
  // Place it by its own offset from where it landed, whatever its containing block. Measuring
  // after the view leaves would lay out a shorter page, and the browser would clamp its scroll.
  const landed = ghost.getBoundingClientRect();
  ghost.style.left = `${frame.left - landed.left}px`;
  ghost.style.top = `${frame.top - landed.top}px`;
  restoreScroll(ghost, scrolled);
  view.remove();
  return ghost;
}

function scrollPositions(root: Element): Map<number, [number, number]> {
  const positions = new Map<number, [number, number]>();
  [...root.querySelectorAll("*")].forEach((element, index) => {
    if (element.scrollTop || element.scrollLeft) positions.set(index, [element.scrollTop, element.scrollLeft]);
  });
  return positions;
}

function restoreScroll(root: Element, positions: ReadonlyMap<number, [number, number]>): void {
  if (!positions.size) return;
  const elements = root.querySelectorAll("*");
  for (const [index, [top, left]] of positions) {
    const element = elements[index];
    if (element) { element.scrollTop = top; element.scrollLeft = left; }
  }
}
