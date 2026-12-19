import { MOTION_EFFECTS, motionFault, type MotionEffect } from "../motion.ts";

/** Why `value` is not a motion setting, as "path: expected …"; undefined when it is one. */
export function motionMessage(value: unknown, values: readonly string[], effects: readonly string[]): string | undefined {
  const path = motionFault(value, values, effects);
  if (path === undefined) return undefined;
  const list = (items: readonly string[]) => `${items.slice(0, -1).join(", ")} or ${items.at(-1)}`;
  const effect = path.startsWith("effects.") ? path.slice(8) : undefined;
  const message = effect !== undefined && !MOTION_EFFECTS.includes(effect as MotionEffect) ? `unknown effect; expected ${list(MOTION_EFFECTS)}`
    : effect !== undefined ? `expected ${list(effects)}`
    : path === "enabled" ? `expected ${list(values)}`
    : path === "effects" ? `expected an object keyed by ${list(MOTION_EFFECTS)}`
    : path ? "expected enabled or effects"
    : typeof value === "string" ? `expected ${list(values)}` : `expected ${list(values)}, or an object with enabled and effects`;
  return path ? `${path}: ${message}` : message;
}
