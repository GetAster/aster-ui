import type { AsterEntitySets } from "./entity-sets.ts";
import type { Criteria, Query, RelationshipAddress, RelativeDate } from "./criteria/ast.ts";
import type { Value } from "./schema/model.ts";

/** Entity sets a generated model file has registered in `AsterEntitySets`. */
export type EntitySetName = keyof AsterEntitySets & string;

/**
 * A record interface reduced to its scalar properties, which is what a
 * collection holds: navigations are present only through a `$select` path.
 * An anonymous mapped type, so it is assignable to `Entity`.
 */
export type Row<R> = { readonly [K in keyof R as NonNullable<R[K]> extends Value ? K : never]: R[K] };

/** The scalar property names of a record. */
export type FieldName<R> = keyof Row<R> & string;

/** The navigation property names of a record. */
export type NavigationName<R> = Exclude<keyof R & string, keyof Row<R>>;

/** Navigations to a single related record. */
export type ToOneName<R> = { [K in NavigationName<R>]: NonNullable<R[K]> extends readonly unknown[] ? never : K }[NavigationName<R>];

/** Navigations to many related records. */
export type ToManyName<R> = Exclude<NavigationName<R>, ToOneName<R>>;

/**
 * A scalar property, or a path to one through to-one navigations
 * (`customer/name`), up to three steps deep.
 */
export type FieldPath<R, Depth extends unknown[] = []> =
  | FieldName<R>
  | (Depth["length"] extends 3 ? never : { [K in ToOneName<R>]: `${K}/${FieldPath<NonNullable<R[K]>, [...Depth, unknown]>}` }[ToOneName<R>]);

/**
 * A row as a collection holds it: each field typed as declared, and each
 * possibly absent. A query's `select`, or a view that narrows it later (a
 * grid does), decides which fields were asked for, so no field is promised.
 */
export type Loaded<R> = Partial<Row<R>>;

/** One sort key of a [[object:TypedQuery]]: a field of the set's record type and a direction. */
export interface TypedSort<R> {
  /** A scalar property, or a path through to-one navigations (`customer/name`). */
  readonly field: FieldPath<R>;
  /** Sort from highest to lowest. Default `false`. */
  readonly descending?: boolean;
}

/** The value a field holds, without `null`. Int64 and Decimal fields hold exact strings. */
type FieldValue<R, K extends keyof R> = NonNullable<R[K]>;

/** Scalar fields whose values are strings. */
type TextFieldName<R> = { [K in FieldName<R>]: FieldValue<R, K> extends string ? K : never }[FieldName<R>];

/** One comparison per field, its value typed as that field's. A string field also takes a relative date. */
type TypedComparison<R> = { [K in FieldName<R>]:
  | { readonly op: "eq" | "ne" | "gt" | "ge" | "lt" | "le"; readonly field: K; readonly value: FieldValue<R, K> | null | (FieldValue<R, K> extends string ? RelativeDate : never) }
  | { readonly op: "in"; readonly field: K; readonly values: readonly (FieldValue<R, K> | null)[] }
}[FieldName<R>];

/**
 * `Criteria` over one registered set: field names are checked, and each value
 * has its field's type, so an Int64 or Decimal value is the exact string from
 * its source. Criteria on related records stay untyped.
 */
export type TypedCriteria<R> =
  | { readonly op: "and" | "or"; readonly args: readonly TypedCriteria<R>[] }
  | { readonly op: "not"; readonly arg: TypedCriteria<R> }
  | TypedComparison<R>
  | { readonly op: "eq" | "ne" | "gt" | "ge" | "lt" | "le"; readonly field: FieldName<R>; readonly other: FieldName<R> }
  | { readonly op: "contains" | "startswith" | "endswith"; readonly field: TextFieldName<R>; readonly value: string; readonly caseInsensitive?: boolean }
  | { readonly op: "any" | "all"; readonly field: ToManyName<R>; readonly where: Criteria }
  | { readonly op: "via"; readonly field: ToOneName<R>; readonly where: Criteria };

/**
 * A query over a registered set. A query with `compute` columns takes the
 * untyped signature instead, since its aliases are not in the model.
 */
export interface TypedQuery<S extends EntitySetName> {
  /** An entity set the generated model file registered; it decides the row type. */
  readonly set: S;
  /** Reads the records related to one record instead of the whole set, as in [[object:Query]]. */
  readonly relationship?: RelationshipAddress;
  /** Not allowed: computed columns have aliases the model doesn't know, so such a query is untyped. */
  readonly compute?: never;
  /** Which records to read, with field names checked against the set's record type. */
  readonly filter?: TypedCriteria<AsterEntitySets[S]>;
  /** The sort keys, first key first. */
  readonly orderBy?: readonly TypedSort<AsterEntitySets[S]>[];
  /** Scalar properties, or paths through to-one navigations. */
  readonly select?: readonly FieldPath<AsterEntitySets[S]>[];
}

