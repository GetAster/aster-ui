import type { Value } from "@getaster/data";
import { html, nothing, type TemplateResult } from "lit-html";
import { actionIcons } from "../action-icons.ts";
import { compositeTypes as t } from "../composition/contracts.ts";

export interface FieldActionContext {
  /** The draft model value, or the current input text for a standalone field. */
  readonly value: Value | undefined;
  /** The text currently in the input, including any picker search text. */
  readonly text: string;
  /** The actual button, for placing a popup and returning focus to it. */
  readonly opener: HTMLButtonElement;
}

export interface FieldAction {
  readonly label: string;
  readonly icon: keyof typeof actionIcons | TemplateResult;
  readonly run: (context: FieldActionContext) => void;
  readonly disabled?: boolean;
  readonly opensDialog?: boolean;
}

export const fieldActionList = t.array(t.object({
  label: t.refine(t.string, "non-blank accessible label", label => label.trim().length > 0, { pattern: "\\S" }),
  icon: t.custom<FieldAction["icon"]>("Aster icon name or icon template", (value): value is FieldAction["icon"] =>
    typeof value === "string" ? Object.hasOwn(actionIcons, value)
      : value !== null && typeof value === "object" && "_$litType$" in value, { enum: Object.keys(actionIcons) }),
  run: t.custom<FieldAction["run"]>("field action callback", (value): value is FieldAction["run"] => typeof value === "function"),
  disabled: t.optional(t.boolean),
  opensDialog: t.optional(t.boolean),
}));

export function validateFieldActions(actions: readonly FieldAction[]): void {
  if (!fieldActionList.validate(actions))
    throw new TypeError("Field actions each need a non-blank label, an icon and a callback");
}

interface FieldActionButton {
  readonly label: string;
  readonly icon: TemplateResult;
  readonly run: (opener: HTMLButtonElement) => void;
  readonly disabled?: boolean;
  readonly opensDialog?: boolean;
  readonly controls?: string;
  readonly expanded?: boolean;
  readonly pressed?: boolean;
  readonly mouseDown?: (event: MouseEvent) => void;
  readonly tabIndex?: -1;
}

export function fieldActionButton({ label, icon, run, disabled, opensDialog, controls, expanded, pressed, mouseDown, tabIndex }: FieldActionButton): TemplateResult {
  return html`<button type="button" class="aster-field-action" aria-label=${label} title=${label}
    ?disabled=${disabled} tabindex=${tabIndex ?? nothing} aria-haspopup=${opensDialog ? "dialog" : nothing}
    aria-controls=${controls ?? nothing} aria-expanded=${expanded ?? nothing} aria-pressed=${pressed ?? nothing}
    @mousedown=${mouseDown} @click=${(event: MouseEvent) => run(event.currentTarget as HTMLButtonElement)}>${icon}</button>`;
}

export function fieldActions(
  actions: readonly FieldAction[],
  disabled: boolean,
  context: (opener: HTMLButtonElement) => FieldActionContext,
): TemplateResult[] {
  return actions.map(action => fieldActionButton({
    label: action.label,
    icon: typeof action.icon === "string" ? actionIcons[action.icon] : action.icon,
    disabled: disabled || action.disabled === true,
    opensDialog: action.opensDialog === true,
    run: (opener) => action.run(context(opener)),
  }));
}
