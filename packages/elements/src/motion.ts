const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Runs a DOM change as a view transition, so a container with a
 * `view-transition-name` morphs to its new shape and the content fades in
 * after it. Without support, or with reduced motion, the change just happens.
 */
export function morph(change: () => void): void {
  if (!document.startViewTransition || reduced()) {
    change();
    return;
  }
  document.startViewTransition(change);
}

/** Selects the colour scheme, cross-fading the whole page. */
export function setScheme(scheme: "light" | "dark", animate = true): void {
  const apply = () => {
    document.documentElement.dataset.scheme = scheme;
  };
  if (animate) morph(apply);
  else apply();
}

type Scheme = "light" | "dark";

/** Follow the system until the user chooses a scheme in this tab. Choosing also ends a page-local preview. */
export function followScheme(options: {
  readonly onChange?: (scheme: Scheme) => void;
  readonly preview?: Scheme;
  readonly storageKey?: string;
} = {}) {
  const { onChange, storageKey: key = "aster-ui-scheme" } = options;
  let preview = options.preview;
  const media = matchMedia("(prefers-color-scheme: dark)");
  let override: Scheme | undefined;
  const apply = (animate = false) => {
    const scheme = preview ?? override ?? (media.matches ? "dark" : "light");
    setScheme(scheme, animate);
    onChange?.(scheme);
  };
  const restore = () => {
    try {
      const saved = sessionStorage.getItem(key);
      override = saved === "light" || saved === "dark" ? saved : undefined;
    } catch { /* Keep the in-memory preference. */ }
    apply();
  };
  const systemChanged = () => { if (!preview && !override) apply(); };
  const resume = (event: PageTransitionEvent) => { if (event.persisted) restore(); };
  restore();
  media.addEventListener("change", systemChanged);
  window.addEventListener("pageshow", resume);
  return {
    choose(value: Scheme | "system") {
      preview = undefined;
      override = value === "system" ? undefined : value;
      try {
        if (override) sessionStorage.setItem(key, override);
        else sessionStorage.removeItem(key);
      } catch { /* Storage is optional. */ }
      apply(true);
    },
    dispose() {
      media.removeEventListener("change", systemChanged);
      window.removeEventListener("pageshow", resume);
    },
  };
}
