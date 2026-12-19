/** Whether motion plays at an element. */
export type Motion = "on" | "off";
/** An element's own motion setting; `"inherit"` follows the nearest ancestor that sets one. */
export type MotionSetting = "inherit" | "off" | "on";
/** A motion effect that can be turned off or back on by itself. */
export type MotionEffect = "reorder" | "switch";
/** Every {@link MotionEffect}. */
export const MOTION_EFFECTS: readonly MotionEffect[] = Object.freeze(["reorder", "switch"]);
/**
 * Motion for an element and everything inside it. `enabled` governs all of
 * it; each effect can then be turned off, or back on below an ancestor's
 * `"off"` for that effect. A scalar setting is shorthand for `{ enabled }`.
 */
export interface MotionOptions {
  readonly enabled?: MotionSetting;
  readonly effects?: { readonly [E in MotionEffect]?: MotionSetting };
}
/** How an application's composition sets motion; its effects are what components inherit. */
export interface AppMotionOptions {
  readonly enabled?: "system" | "off";
  readonly effects?: { readonly [E in MotionEffect]?: "on" | "off" };
}

const REDUCED = "(prefers-reduced-motion: reduce)";
/** Set on a component host that turns motion off or back on for its subtree. */
export const MOTION_ATTRIBUTE = "data-aster-motion";
/** Set by a composite whose definition turns motion off; nothing inside restores it. */
export const APP_MOTION_ATTRIBUTE = "data-aster-app-motion";
/** Set on a host or composite that turns one effect off or back on for its subtree. */
export const effectAttribute = (effect: MotionEffect): string => `data-aster-motion-${effect}`;

const SETTINGS: readonly string[] = ["inherit", "off", "on"];

/**
 * Where `value` stops being a motion setting or {@link MotionOptions}: `""`
 * for the value itself, else the path inside it, such as `effects.fade`.
 * Undefined when it is one.
 */
export function motionFault(value: unknown, values = SETTINGS, effectValues = SETTINGS): string | undefined {
  if (typeof value === "string") return values.includes(value) ? undefined : "";
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  for (const [key, item] of Object.entries(value)) {
    if (key === "enabled") { if (!values.includes(item as string)) return key; }
    else if (key !== "effects" || !item || typeof item !== "object" || Array.isArray(item)) return key;
    else for (const [effect, own] of Object.entries(item)) if (!MOTION_EFFECTS.includes(effect as MotionEffect) || !effectValues.includes(own as string)) return `effects.${effect}`;
  }
  return undefined;
}

/** Writes `value`'s settings onto `element` as the attributes `motionAt` and the CSS read. */
export function writeMotion(element: Element, value: MotionSetting | MotionOptions): void {
  const options: MotionOptions = typeof value === "string" ? { enabled: value } : value;
  const write = (name: string, own = "inherit") => own === "inherit" ? element.removeAttribute(name) : element.setAttribute(name, own);
  write(MOTION_ATTRIBUTE, options.enabled);
  for (const effect of MOTION_EFFECTS) write(effectAttribute(effect), options.effects?.[effect]);
}

let globalOff = false;
let sessionOff = false;
let media: MediaQueryList | undefined;
const watchers = new Set<(motion: Motion) => void>();

function reducedQuery(): MediaQueryList {
  if (!media) {
    media = matchMedia(REDUCED);
    media.addEventListener("change", publish);
  }
  return media;
}

/** The page-level value: the OS setting, the app's switch and the session choice. Each can only turn motion off. */
function pageMotion(): Motion {
  reducedQuery();
  // A fresh query: some engines update a kept list's `matches` only at their next rendering step, after the CSS.
  return globalOff || sessionOff || matchMedia(REDUCED).matches ? "off" : "on";
}

function publish(): void {
  const motion = pageMotion();
  const root = document.documentElement;
  const changed = root.dataset.motion !== motion;
  root.dataset.motion = motion;
  if (motion === "off") settleMotion(root);
  if (changed) for (const watch of [...watchers]) watch(motion);
}

/**
 * Whether Aster motion plays at `element`, by the same rules as the CSS
 * factors: off everywhere when the OS asks for reduced motion or the app or
 * session turned it off; otherwise the nearest host with its own `motion`
 * decides, and on when none does. With `effect`, that effect must also be
 * on: the nearest host or composite that sets it decides, and on when none does.
 */
export function motionAt(element: Element = document.documentElement, effect?: MotionEffect): Motion {
  if (pageMotion() === "off" || element.closest(`[${APP_MOTION_ATTRIBUTE}=off]`)) return "off";
  if (element.closest(`[${MOTION_ATTRIBUTE}]`)?.getAttribute(MOTION_ATTRIBUTE) === "off") return "off";
  if (!effect) return "on";
  const name = effectAttribute(effect);
  return element.closest(`[${name}]`)?.getAttribute(name) === "off" ? "off" : "on";
}

/**
 * Turns motion off for the whole app, or lifts that switch. `"on"` never
 * overrides the operating system's reduced-motion setting or a session's
 * choice to reduce motion.
 */
export function setMotion(motion: Motion): void {
  if (motion !== "on" && motion !== "off") throw new TypeError(`setMotion: expected "on" or "off", got ${String(motion)}`);
  globalOff = motion === "off";
  publish();
}

/**
 * Follows the system's reduced-motion setting, with a choice for this tab:
 * `"off"` reduces motion in the app, `"system"` follows the system again.
 * The choice survives reloads and back-forward navigation in the tab.
 */
export function followMotion(options: {
  readonly onChange?: (motion: Motion) => void;
  readonly storageKey?: string;
} = {}) {
  const { onChange, storageKey: key = "aster-ui-motion" } = options;
  const notify = () => onChange?.(pageMotion());
  const restore = () => {
    try { sessionOff = sessionStorage.getItem(key) === "off"; } catch { /* Keep the in-memory choice. */ }
    publish();
    notify();
  };
  const resume = (event: PageTransitionEvent) => { if (event.persisted) restore(); };
  const watch = () => notify();
  watchers.add(watch);
  window.addEventListener("pageshow", resume);
  restore();
  return {
    /** The session's choice: `"off"` or `"system"`. */
    get choice(): "off" | "system" { return sessionOff ? "off" : "system"; },
    choose(value: "off" | "system") {
      if (value !== "off" && value !== "system") throw new TypeError(`followMotion.choose: expected "off" or "system", got ${String(value)}`);
      sessionOff = value === "off";
      try {
        if (sessionOff) sessionStorage.setItem(key, "off");
        else sessionStorage.removeItem(key);
      } catch { /* Storage is optional. */ }
      publish();
    },
    dispose() {
      watchers.delete(watch);
      window.removeEventListener("pageshow", resume);
    },
  };
}

/** Called with the page-level value whenever it changes. Returns the unsubscribe. */
export function watchMotion(watch: (motion: Motion) => void): () => void {
  reducedQuery();
  watchers.add(watch);
  return () => watchers.delete(watch);
}

const running = new Set<Animation>();
const owned = new WeakMap<Element, Set<Animation>>();

/**
 * Starts an Aster Web Animation when motion plays at `target`, tracked so
 * that turning motion off finishes it and disconnecting `owner` cancels it.
 * Returns undefined, having started nothing, when motion is off there.
 */
export function animate(target: Element, keyframes: Keyframe[] | PropertyIndexedKeyframes, options: KeyframeAnimationOptions & { readonly owner?: Element }): Animation | undefined {
  if (motionAt(target) === "off") return undefined;
  const { owner, ...timing } = options;
  const animation = target.animate(keyframes, { ...timing, id: `aster:${timing.id ?? "motion"}` });
  running.add(animation);
  let set: Set<Animation> | undefined;
  if (owner) {
    set = owned.get(owner);
    if (!set) owned.set(owner, set = new Set());
    set.add(animation);
  }
  const forget = () => { running.delete(animation); set?.delete(animation); };
  animation.addEventListener("finish", forget);
  animation.addEventListener("cancel", forget);
  animation.finished.catch(forget);
  return animation;
}

/** Aster Web Animations running now; for tests and diagnostics. */
export function runningMotion(): readonly Animation[] {
  return [...running];
}

function inside(scope: Element, animation: Animation): boolean {
  if (scope === document.documentElement) return true;
  const target = (animation.effect as KeyframeEffect | null)?.target;
  return !!target && scope.contains(target);
}

function milliseconds(value: string): number {
  const number = parseFloat(value);
  if (!Number.isFinite(number)) return 0;
  return value.trim().endsWith("ms") ? number : number * 1000;
}

/** A duration token's value in ms, as computed for the element whose style this is. */
export function durationOf(style: CSSStyleDeclaration, token: string): number {
  return milliseconds(style.getPropertyValue(token));
}

/** The computed duration, in ms, that `transition-property` gives `property` on the element now. */
function transitionDuration(style: CSSStyleDeclaration, property: string): number {
  const names = style.transitionProperty.split(/\s*,\s*/);
  const durations = style.transitionDuration.split(/\s*,\s*/);
  const index = names.lastIndexOf(property) < 0 ? names.lastIndexOf("all") : names.lastIndexOf(property);
  return index < 0 ? 0 : milliseconds(durations[index % durations.length]!);
}

/**
 * Brings every animation the motion switch governs in `scope` to its end:
 * Aster's Web Animations, and CSS transitions whose duration the switch
 * has just made zero. A running transition keeps the duration it started
 * with, so the factor alone would not stop it. A transition still non-zero
 * belongs to someone else and is left alone. CSS animations need nothing:
 * their timing follows the computed duration live.
 */
export function settleMotion(scope: Element): void {
  for (const animation of [...running]) if (inside(scope, animation)) finish(animation);
  if (typeof CSSTransition === "undefined") return;
  for (const animation of scope.getAnimations({ subtree: true })) {
    if (!(animation instanceof CSSTransition)) continue;
    const effect = animation.effect as KeyframeEffect | null;
    if (!effect?.target) continue;
    const style = getComputedStyle(effect.target, effect.pseudoElement);
    if (transitionDuration(style, animation.transitionProperty) === 0) finish(animation);
  }
}

/** Cancels the Web Animations `owner` started; for disconnection. */
export function cancelMotion(owner: Element): void {
  const set = owned.get(owner);
  if (!set) return;
  for (const animation of [...set]) animation.cancel();
  owned.delete(owner);
}

function finish(animation: Animation): void {
  try { animation.finish(); } catch { animation.cancel(); }
}

/**
 * Runs a DOM change as a view transition, so a container with a
 * `view-transition-name` morphs to its new shape and the content fades in
 * after it. The browser applies the change asynchronously and the page
 * takes no input until the transition ends. Without support, or when motion
 * is off at the root, the change happens at once.
 */
export function morph(change: () => void): void {
  if (!document.startViewTransition || motionAt(document.documentElement) === "off") {
    change();
    return;
  }
  document.startViewTransition(change);
}

/**
 * Selects the colour scheme. The change is immediate; the page's colours
 * fade through `--aster-t-scheme`, or switch at once with `animate` false.
 */
export function setScheme(scheme: "light" | "dark", animate = true): void {
  settleMotion(document.documentElement);
  document.documentElement.dataset.scheme = scheme;
  if (animate || !document.body) return;
  // Reading the style starts the body's colour transitions now, so they can be ended now.
  getComputedStyle(document.body).color;
  for (const animation of document.body.getAnimations()) if (animation instanceof CSSTransition) animation.finish();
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
  const systemChanged = () => { if (!preview && !override) apply(true); };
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
