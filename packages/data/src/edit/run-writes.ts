import type { EntityType } from "../schema/model.ts";
import type { EditModel } from "./edit-model.ts";
import { writeOutcome, type WriteOutcome } from "./outcome.ts";
import type { RecordEdit } from "./record-edit.ts";

/** One write of a sequence. */
export interface WriteStep<T = unknown> {
  /** Sends the write. A rejection is its failure. */
  readonly write: () => Promise<T>;
  /**
   * The edit the write saves through, when it is one (`() => model.save()`):
   * a save that resolves to `undefined` failed when the edit reports an
   * outcome or errors, and sent nothing otherwise.
   */
  readonly edit?: EditModel | RecordEdit;
  /** The entity type the write's targets name, when there is no `edit`. */
  readonly type?: EntityType;
  /** A target name the write uses for a field of the form, by target: an action parameter called differently, say. */
  readonly aliases?: Readonly<Record<string, string>>;
  /** What the write changes, in the person's words, for messages about it ("deployment"). */
  readonly record?: string;
}

/** What happened to one write of a sequence. */
export type WriteStepResult<T = unknown> =
  | { readonly state: "done"; readonly value: T; readonly record?: string }
  | { readonly state: "failed"; readonly outcome: WriteOutcome; readonly error?: unknown; readonly record?: string; readonly aliases?: Readonly<Record<string, string>> }
  | { readonly state: "not-run"; readonly outcome: WriteOutcome; readonly record?: string };

/** A sequence's result: every write, in order, and the first failure. */
export interface WriteRun {
  readonly ok: boolean;
  readonly steps: readonly WriteStepResult[];
  /** The index of the write that failed, when one did. */
  readonly failedAt?: number;
}

const NOT_RUN: WriteOutcome = Object.freeze({ applied: "no", category: "unknown", retry: "safe", problems: Object.freeze([]) });

/**
 * Runs writes in order and stops at the first that fails. Writes before it
 * took effect, so a retry must not repeat them unless they are idempotent;
 * writes after it are reported as not run. Nothing is rethrown: a failure is
 * in its step's `outcome`, with the error it raised.
 */
export async function runWrites(steps: readonly WriteStep[]): Promise<WriteRun> {
  const out: WriteStepResult[] = [];
  let failedAt: number | undefined;
  for (const [i, step] of steps.entries()) {
    const record = step.record === undefined ? {} : { record: step.record };
    if (failedAt !== undefined) {
      out.push({ state: "not-run", outcome: NOT_RUN, ...record });
      continue;
    }
    const aliases = step.aliases ?? {};
    const failed = (outcome: WriteOutcome, error?: unknown) => {
      failedAt = i;
      out.push({ state: "failed", outcome, ...(error === undefined ? {} : { error }), ...record, ...(step.aliases ? { aliases } : {}) });
    };
    try {
      const value = await step.write();
      // An edit's save reports a refusal by resolving to `undefined`, or, for a RecordEdit, to `{ ok: false }`.
      const unsaved = value === undefined || (typeof value === "object" && value !== null && (value as { ok?: unknown }).ok === false);
      const reported = unsaved && step.edit ? refusal(step.edit) : undefined;
      if (reported) failed(reported);
      else out.push({ state: "done", value, ...record });
    } catch (error) {
      const type = step.edit ? editType(step.edit) : step.type;
      failed(writeOutcome(error, type, () => true, aliases), error);
    }
  }
  return { ok: failedAt === undefined, steps: out, ...(failedAt === undefined ? {} : { failedAt }) };
}

function editType(edit: EditModel | RecordEdit): EntityType {
  return "entitySet" in edit ? edit.type : edit.edit.type;
}

/** Why an edit's save resolved to `undefined`: its outcome, or its errors when it stopped before sending. Nothing when there was nothing to send. */
function refusal(edit: EditModel | RecordEdit): WriteOutcome | undefined {
  const model = "entitySet" in edit ? edit : edit.edit;
  // A save already in flight: this call sent nothing, and whether that one takes effect isn't known yet.
  if (model.busy.peek()) return { applied: "unknown", category: "unknown", retry: "check-first", problems: [] };
  const outcome = edit.outcome.peek() ?? model.outcome.peek();
  if (outcome) return outcome;
  const failure = "entitySet" in edit ? model.formError.peek() : edit.failure.peek();
  const errors = Object.entries(model.errors.peek()).flatMap(([field, messages]) => messages.map((message) => ({ message, target: field, field, reach: "editable" as const })));
  if (!errors.length && failure === undefined && !model.conflict.peek() && !model.deleted.peek()) return undefined;
  return {
    applied: "no",
    category: model.conflict.peek() ? "conflict" : model.deleted.peek() ? "gone" : "input",
    retry: model.deleted.peek() ? "no" : "after-fix",
    problems: [...errors, ...(failure === undefined ? [] : [{ message: failure, reach: "none" as const }])],
  };
}
