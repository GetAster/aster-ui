/**
 * The token contract: every custom property an identity must define, by
 * role. Elements and apps style themselves only through these, so an
 * identity is a complete set of values and nothing else.
 *
 * A dark scheme (`:root[data-scheme="dark"]`) may override any of them and
 * needs to define none.
 */
export const TOKENS = {
  type: [
    "font-ui", "font-figure", "font-mono", "font-size", "line", "weight", "weight-strong", "weight-label",
    "figure-settings", "title-settings", "heading-settings", "prose-settings",
  ],
  surfaces: ["page", "surface", "sunk", "pane", "backdrop", "frame", "texture", "texture-blend", "texture-opacity"],
  text: ["text", "text-2", "text-3"],
  /** `mark-ring` outlines identity dots and avatars so a pale hue still shows. */
  edges: ["rule", "rule-2", "mark-ring"],
  /** Accent acts (buttons, links, focus); indicator only marks where to look (the caret). */
  accent: ["accent", "accent-hi", "accent-soft", "on-accent", "accent-sheen", "focus", "focus-offset", "indicator"],
  status: ["positive", "negative", "caution"],
  /** Identity colours take their hue from data and lightness and chroma from here. */
  identity: ["identity-l", "identity-c"],
  /** `press` is the inset shadow colour of a pressed primary button. */
  elevation: ["shadow", "highlight", "ring", "e1", "e2", "e3", "well", "scrim", "press"],
  shape: ["r-ctl", "r-card", "r-pop", "r-dialog"],
  motion: ["ease", "t-morph", "t-ink", "t-micro", "t-caret", "t-flash", "t-scheme"],
  toast: ["toast-bg", "toast-text", "toast-action", "toast-mark", "toast-success", "toast-warning", "toast-error"],
  /** Lamplight's lamp, which other identities set to something neutral; `lamp-bulb` is the glow round the switch's bulb. */
  light: ["lamp", "glow", "lamp-bulb"],
} as const;

export const TOKEN_NAMES: readonly string[] = Object.values(TOKENS).flat().map((t) => `--aster-${t}`);

/**
 * Sizes that follow density rather than identity: control height, a tighter
 * control for grids, vertical and inline padding of grid cells, vertical padding of
 * single-line rows, and of panels and bars, the gap between fields, the step added to text sizes, and the trim taken from line heights. `base.css` defines them for each density.
 */
export const DENSITY = ["ctl", "ctl-tight", "pad-y", "pad-x", "row-y", "pad", "gap", "type-step", "line-trim"] as const;
/**
 * Text sizes by role, resolved at each density boundary. Each has a line-height
 * token, `--aster-line-<role>`. Identities keep their faces, weights and colours.
 */
export const TYPE_ROLES = ["title", "panel", "section", "record", "support", "label", "value", "action", "action-2", "reading"] as const;
export const TYPE_ROLE_NAMES: readonly string[] = TYPE_ROLES.flatMap((r) => [`--aster-type-${r}`, `--aster-line-${r}`]);

/** `dense` is the Compact appearance, `consumer` is chosen only on request. */
export const DENSITIES = ["dense", "standard", "comfortable", "consumer"] as const;
/** Names an earlier release accepted, with the density each one now means. */
export const DENSITY_ALIASES = { compact: "dense" } as const;
export const DENSITY_NAMES: readonly string[] = [...DENSITY.map((t) => `--aster-${t}`), ...TYPE_ROLE_NAMES];

/**
 * Component styling options, by component. Unlike [[TOKENS]] an identity
 * need not define these: each has a default in `base.css`. An app may set
 * one on a placement.
 */
export const COMPONENT_VARS = {
  form: ["label-width"],
  grid: ["header-height", "toolbar-height", "row-min-height", "tree-indent", "summary-height", "overscroll"],
  "tile-grid": ["overscroll"],
  listbox: ["selected-fill"],
  menu: ["cell-height", "icon-size"],
  window: ["header-height", "title-size", "control-size", "inset", "body-padding-block", "body-padding-inline"],
  dialog: ["max-width"],
  scrollbar: ["clearance"],
  conversation: ["measure", "pad-inline", "pad-block"],
  "app-loading": ["delay", "cycle", "stagger", "size", "step", "from", "min-size"],
} as const;
/** Every name in [[constant:COMPONENT_VARS]] as a full custom property name, such as `--aster-grid-header-height`. */
export const COMPONENT_VAR_NAMES: readonly string[] = /* @__PURE__ */ Object.entries(COMPONENT_VARS)
  .flatMap(([component, names]) => names.map((name) => `--aster-${component}-${name}`));

/**
 * Properties the application sets to tell an element about its host, outside
 * a theme: the space a native shell reserves in the title bar, and the host's
 * viewport insets. Each is documented where it is described, and the lint
 * accepts them in application CSS.
 */
export const HOST_VAR_NAMES: readonly string[] = [
  "--aster-title-bar-inset-start",
  "--aster-title-bar-inset-end",
  ...["top", "right", "bottom", "left"].map((edge) => `--aster-host-inset-${edge}`),
];

/**
 * The viewport inset properties, documented under "Viewport insets" in the
 * elements reference. The measured inputs are written by their features, the
 * host insets by the app, and `base.css` composes the rest. An open sheet
 * writes `--aster-sheet-visible` on its own dialog for the toasts above it.
 */
export const INSET_VAR_NAMES: readonly string[] = [
  ...["top", "right", "bottom", "left"].flatMap((edge) => [`--aster-inset-${edge}`, `--aster-host-inset-${edge}`, `--aster-safe-${edge}`]),
  "--aster-measured-keyboard",
  "--aster-measured-pan",
  "--aster-measured-title-bar",
  "--aster-title-bar-inset-start",
  "--aster-title-bar-inset-end",
  "--aster-usable-width",
  "--aster-usable-height",
  "--aster-sheet-visible",
];

/**
 * The motion factors every Aster duration is multiplied by, documented
 * under "Motion" in the elements reference. `--aster-motion` follows the
 * nearest host's `motion`; `--aster-motion-page` is internal.
 */
export const MOTION_VAR_NAMES: readonly string[] = ["--aster-motion", "--aster-motion-page"];
