import { DENSITIES, DENSITY_ALIASES } from "./contract.ts";

/** A canonical density name, or the deprecated `compact` that means `dense`. */
export type Density = (typeof DENSITIES)[number] | keyof typeof DENSITY_ALIASES;
export type CanonicalDensity = (typeof DENSITIES)[number];

/** The canonical name for a density, accepting the alias; anything else is `undefined`. */
export function normaliseDensity(value: unknown): CanonicalDensity | undefined {
  if (typeof value !== "string") return undefined;
  const name = Object.hasOwn(DENSITY_ALIASES, value) ? DENSITY_ALIASES[value as keyof typeof DENSITY_ALIASES] : value;
  return (DENSITIES as readonly string[]).includes(name) ? (name as CanonicalDensity) : undefined;
}

/**
 * The density in force for a node: its nearest `data-density`, with the alias
 * resolved. With none set anywhere it is standard, or comfortable on a coarse pointer.
 */
export function densityOf(node: Node | null | undefined): CanonicalDensity {
  const start = node instanceof Element ? node : node?.parentElement ?? null;
  for (let el = start; el; el = el.parentElement) {
    const named = normaliseDensity(el.getAttribute("data-density"));
    if (named) return named;
  }
  return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches ? "comfortable" : "standard";
}

export const DENSITY_CHOICES = "one of dense, standard, comfortable, consumer, compact";

/** Sets or clears a container's own density; `undefined` inherits. Never touches the saved preference. */
export function setDensity(host: Element, value: Density | undefined): void {
  if (value === undefined) {
    host.removeAttribute("data-density");
    return;
  }
  if (!normaliseDensity(value)) throw new RangeError(`density must be ${DENSITY_CHOICES}`);
  host.setAttribute("data-density", value);
}

/** The density a container sets for itself, or `undefined` when it inherits. */
export function ownDensity(host: Element): CanonicalDensity | undefined {
  return normaliseDensity(host.getAttribute("data-density"));
}
