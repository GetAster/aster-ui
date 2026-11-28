import type { Schema } from "@getaster/data";

export interface FieldSelectionOption {
  readonly path: string;
  readonly label?: string;
}

/**
 * A schema source may list its top-level fields in `root`, in the order to
 * offer them; a root option may name a path the schema does not describe, as
 * long as it has a label. Without `root`, every field of the entity type is
 * offered.
 */
export type FieldSelectionSource =
  | { readonly schema: Schema; readonly entitySet: string; readonly root?: readonly FieldSelectionOption[] }
  | { readonly fields: readonly FieldSelectionOption[] };

/** How top-level relationships appear; see `FieldSelectionModel.relationships`. */
export type FieldSelectionRelationships = "rows" | "foreign-keys";

/** Whether a field (`branch: false`) or relationship (`branch: true`) path is offered. */
export type FieldSelectionOffered = (path: string, kind: { readonly branch: boolean; readonly collection: boolean }) => boolean;

export type FieldSelectionFilter = "all" | "direct" | "related";

/** A reason refuses that action; omitted actions are allowed. */
export interface FieldSelectionPolicy {
  readonly select?: string;
  readonly hide?: string;
  readonly move?: string;
}

export interface SelectedField {
  readonly path: string;
  /** Complete labelled path, relative to the source. */
  readonly label: string;
}

export interface FieldSelectionChange {
  readonly value: readonly string[];
  readonly fields: readonly SelectedField[];
}

export interface FieldSelectionRow extends SelectedField {
  /** Label of this field or relationship, without its ancestors. */
  readonly localLabel: string;
  /** Selected scalar descendants, including those hidden by collapse or search. */
  readonly selectedCount: number;
  readonly depth: number;
  readonly branch: boolean;
  readonly collection: boolean;
  readonly expanded: boolean;
  readonly reason?: string;
  /** A top-level foreign-key field's relationship, in `"foreign-keys"` mode. */
  readonly attached?: { readonly path: string; readonly expanded: boolean; readonly selectedCount: number };
}

