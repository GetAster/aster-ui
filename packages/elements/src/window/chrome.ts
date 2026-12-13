import { html, nothing } from "lit-html";
import type { View } from "../base/element.ts";
import { styles } from "../base/styles.ts";
import { anchorName, anchorPlace } from "../overlay/anchor.ts";

export interface LayoutAction {
  readonly label: string;
  readonly disabled?: string;
  readonly run: () => void;
}

interface LayoutControl {
  readonly id: string;
  readonly label: string;
  readonly help: string;
  readonly icon: View;
  readonly disabled: boolean;
  readonly actions: readonly LayoutAction[];
  readonly closeAfterAction?: boolean;
  readonly key: (event: KeyboardEvent) => void;
  readonly drag?: (event: PointerEvent) => void;
  readonly click?: (event: MouseEvent) => void;
}

/** Keeps arrow keys on the trigger while offering the same adjustments by tap. */
export function layoutControl({ id, label, help, icon, disabled, actions, closeAfterAction, key, drag, click }: LayoutControl): View {
  const dismiss = (panel: HTMLElement) => {
    panel.hidePopover();
    if (panel.previousElementSibling instanceof HTMLButtonElement) panel.previousElementSibling.focus({ preventScroll: true });
  };
  const panelKey = (event: KeyboardEvent) => {
    const target = event.currentTarget;
    const panel = target instanceof HTMLButtonElement ? target.nextElementSibling : target;
    if (!(panel instanceof HTMLElement) || !panel.matches(":popover-open")) return;
    if (event.key === "Tab") {
      // Wait for native tab navigation. Pointer focus can leave before a tap becomes a click.
      requestAnimationFrame(() => {
        if (!panel.matches(":popover-open")) return;
        const root = panel.getRootNode();
        const focused = root instanceof Document || root instanceof ShadowRoot ? root.activeElement : null;
        if (focused !== panel.previousElementSibling && !panel.contains(focused)) panel.hidePopover();
      });
      return;
    }
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    dismiss(panel);
  };
  return html`<button class="aster-layout-trigger" type="button" aria-label=${label} title=${label}
    aria-describedby=${`${id}-help`} popovertarget=${id} ?disabled=${disabled} ${styles(anchorName(id))}
    @pointerdown=${drag} @click=${(event: MouseEvent) => {
      click?.(event);
      if (!event.defaultPrevented) (event.currentTarget as HTMLButtonElement).focus({ preventScroll: true });
    }} @keydown=${(event: KeyboardEvent) => { panelKey(event); if (!event.defaultPrevented) key(event); }}>${icon}</button>
    <div id=${id} class="aster-popover aster-layout-options" role="group" aria-label=${label}
      popover=${disabled ? nothing : "auto"} ${styles(anchorPlace(id))}
      @pointerdown=${(event: PointerEvent) => event.stopPropagation()} @keydown=${panelKey}>
      <p id=${`${id}-help`}>${help}</p>
      <div class="aster-layout-actions">${actions.map(action => html`<button type="button" class="aster-button"
        ?disabled=${!!action.disabled} title=${action.disabled ?? nothing} @click=${(event: MouseEvent) => {
          if (closeAfterAction) {
            const panel = (event.currentTarget as HTMLElement).closest<HTMLElement>(".aster-layout-options");
            if (panel) dismiss(panel);
          }
          action.run();
        }}>${action.label}</button>`)}</div>
    </div>`;
}

export interface WindowBarOptions {
  /** The heading's outline level. `2` is the native h2 level and adds no attribute. */
  readonly level?: number;
}

/** Shared title/chrome geometry for floating windows and dashboard portlets. */
export function windowBar(id: string, heading: string | View, actions: View, drag?: (event: PointerEvent) => void, options?: WindowBarOptions): View {
  const level = options?.level === undefined || options.level === 2 ? nothing : options.level;
  return html`<div class="aster-window-bar" @pointerdown=${drag}>
    <h2 id=${id} aria-level=${level}>${heading}</h2>${actions}
  </div>`;
}
