// Experimental, for comparison only (?switch=coordinated): the framework's
// switchViews crossfade, plus each device name visible in both views moving at
// its natural size from its old place to its new one. When few names match, or
// they would travel far, it is the plain crossfade.
import { motionAt, switchViews } from "@getaster/elements";

const IDENTITY = ".device-card strong, .aster-grid-selection-content";
const MOST_TRAVELLERS = 24;

/** The text box of `element`'s content, so names line up text to text. */
function textBox(element) {
  const range = document.createRange();
  range.selectNodeContents(element);
  const rect = range.getBoundingClientRect();
  return rect.width ? rect : element.getBoundingClientRect();
}

/** Names of the records of `view` on screen: key → text box. */
function names(view) {
  const port = (view.querySelector(".aster-grid-scroll, .aster-tile-grid") ?? view).getBoundingClientRect();
  const top = Math.max(0, port.top), bottom = Math.min(innerHeight, port.bottom);
  const found = new Map();
  for (const record of view.querySelectorAll("[data-key]")) {
    const rect = record.getBoundingClientRect();
    const name = record.querySelector(IDENTITY);
    if (name && rect.height && rect.bottom > top && rect.top < bottom) found.set(record.dataset.key, textBox(name));
  }
  return found;
}

/** Same contract as switchViews. */
export function coordinatedSwitch(outgoing, options) {
  const parent = outgoing.parentElement;
  const before = motionAt(outgoing, "switch") === "on" ? names(outgoing) : new Map();
  const base = switchViews(outgoing, options);
  return {
    into(incoming) {
      base.into(incoming);
      if (!before.size || !parent) return;
      const ghost = parent.querySelector(":scope > [inert][aria-hidden=true]");
      const style = getComputedStyle(incoming);
      const morph = parseFloat(style.getPropertyValue("--aster-t-morph")) || 220;
      const easing = style.getPropertyValue("--aster-ease").trim() || "ease";
      const travel = [];
      for (const [key, to] of names(incoming)) {
        const from = before.get(key);
        if (from) travel.push({ key, from, to });
      }
      const after = incoming.querySelectorAll("[data-key]").length;
      const sparse = travel.length < Math.min(after, before.size) / 2;
      const far = travel.some((t) => Math.abs(t.to.top - t.from.top) > innerHeight * 0.75 || Math.hypot(t.to.left - t.from.left, t.to.top - t.from.top) > innerWidth * 0.8);
      if (sparse || far || travel.length > MOST_TRAVELLERS) return;
      const cleanups = [];
      const animations = [];
      for (const t of travel) {
        const selector = `[data-key="${CSS.escape(t.key)}"] :is(${IDENTITY})`;
        const name = incoming.querySelector(selector);
        const old = ghost?.querySelector(selector);
        if (!name) continue;
        const look = getComputedStyle(name);
        const copy = name.cloneNode(true);
        copy.removeAttribute("id");
        copy.setAttribute("aria-hidden", "true");
        Object.assign(copy.style, { position: "fixed", left: `${t.to.left}px`, top: `${t.to.top}px`, margin: "0", padding: "0",
          font: look.font, color: look.color, letterSpacing: look.letterSpacing, whiteSpace: "nowrap", pointerEvents: "none", zIndex: "30", display: "block" });
        document.body.append(copy);
        name.style.visibility = "hidden";
        if (old) old.style.visibility = "hidden";
        animations.push(copy.animate([{ translate: `${t.from.left - t.to.left}px ${t.from.top - t.to.top}px` }, { translate: "0 0" }], { duration: morph, easing, id: "aster:switch" }));
        cleanups.push(() => { copy.remove(); name.style.visibility = ""; });
      }
      Promise.allSettled(animations.map((a) => a.finished)).then(() => { for (const cleanup of cleanups) cleanup(); });
    },
  };
}
