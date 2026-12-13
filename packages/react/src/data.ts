"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { computed, type ReadonlySignal } from "@preact/signals-core";
import type { Collection, EditModel, Entity, Selection, Summary } from "@getaster/data";

const noStore = {
  subscribe: () => () => {},
  snapshot: () => undefined,
};

/** Read a live Aster signal using React's external-store protocol. */
export function useAsterSignal<T>(source: ReadonlySignal<T>): T;
export function useAsterSignal<T>(source: ReadonlySignal<T> | undefined): T | undefined;
export function useAsterSignal<T>(source: ReadonlySignal<T> | undefined): T | undefined {
  const store = useMemo(() => source ? {
    subscribe: (notify: () => void) => source.subscribe(notify),
    snapshot: () => source.peek(),
  } : noStore, [source]);
  return useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
}

function useSnapshot<Model, Snapshot>(model: Model, read: (source: Model) => Snapshot): Snapshot {
  const source = useMemo(() => computed(() => read(model)), [model, read]);
  return useAsterSignal(source);
}

function readCollection<R>(collection: Collection<R>) {
  return {
    items: collection.items.value,
    keys: collection.keys.value,
    count: collection.count.value,
    counted: collection.counted.value,
    estimated: collection.estimated.value,
    complete: collection.complete.value,
    status: collection.status.value,
    stale: collection.stale.value,
    error: collection.error.value,
  } as const;
}

/** Subscribe to a collection's current window. The caller owns the collection and loads its pages. */
export function useCollection<R = Entity>(collection: Collection<R>): ReturnType<typeof readCollection<R>> {
  return useSnapshot(collection, readCollection);
}

function readSelection(selection: Selection) {
  return {
    key: selection.key.value,
    keys: selection.keys.value,
    selected: selection.selected.value,
    records: selection.records.value,
    hidden: selection.hidden.value,
    count: selection.count.value,
  } as const;
}

/** Subscribe to shared selection without taking ownership of it. */
export function useSelection(selection: Selection): ReturnType<typeof readSelection> {
  return useSnapshot(selection, readSelection);
}

function readEdit(model: EditModel) {
  return {
    key: model.key.value,
    baseline: model.baseline.value,
    values: model.values.value,
    hidden: model.hidden.value,
    dirty: model.dirty.value,
    valid: model.valid.value,
    busy: model.busy.value,
    errors: model.errors.value,
    formError: model.formError.value,
    recordErrors: model.recordErrors.value,
    conflict: model.conflict.value,
    deleted: model.deleted.value,
  } as const;
}

/** Subscribe to an edit session, including its draft, validation and conflict state. */
export function useEditModel(model: EditModel): ReturnType<typeof readEdit> {
  return useSnapshot(model, readEdit);
}

/** Subscribe to one field's resolved editing policy and validation state. */
export function useEditField(model: EditModel, name: string) {
  const state = useMemo(() => model.state(name), [model, name]);
  return useAsterSignal(state);
}

function readSummary(summary: Summary) {
  return { values: summary.values.value, status: summary.status.value, error: summary.error.value } as const;
}

/** Subscribe to a server-backed report summary. */
export function useSummary(summary: Summary): ReturnType<typeof readSummary> {
  return useSnapshot(summary, readSummary);
}

export interface DataResource<T> {
  readonly value: T;
  dispose(): void;
}

/** Acquire a component-owned data resource after mount. Memoize the acquisition callback. */
export function useDataResource<T>(acquire: () => DataResource<T>): T | undefined {
  const [current, setCurrent] = useState<{
    acquire: typeof acquire;
    resource: DataResource<T>;
    active: boolean;
  }>();
  useEffect(() => {
    const lease = { acquire, resource: acquire(), active: true };
    setCurrent(lease);
    return () => {
      lease.active = false;
      setCurrent(previous => previous === lease ? undefined : previous);
      lease.resource.dispose();
    };
  }, [acquire]);
  return current?.active && current.acquire === acquire ? current.resource.value : undefined;
}
