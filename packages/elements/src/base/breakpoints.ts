/**
 * The shared width breakpoints, in CSS px of the component's own container
 * (a container query, never the viewport). CSS cannot read these, so each
 * `@container` rule repeats the number; a unit test fails
 * when a rule for a named breakpoint disagrees.
 */
export const BREAKPOINTS = Object.freeze({
  /** A phone: the whole container is about one column of text. */
  narrow: 560,
  /** A small tablet or a split pane beside a list. */
  medium: 840,
});

export type BreakpointName = keyof typeof BREAKPOINTS;
