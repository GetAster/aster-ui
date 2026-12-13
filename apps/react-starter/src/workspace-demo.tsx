import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { signal, type Signal } from "@preact/signals-core";
import { Collection, DataContext, EditModel, Selection, type KeyText } from "@getaster/data";
import {
  asterComponents, Composite, compositeTypes, defineCompositeModel, defineCompositeRegistry,
  type Grid as GridElement, type FieldPresentationContext, type RowState,
} from "@getaster/elements";
import { CompositeHost, Grid, useAsterContent, useDataResource, useEditModel, useSelection } from "@getaster/react";
import "@getaster/elements/styles/lamplight.css";
import "@getaster/elements/styles/base.css";
import "@getaster/elements/styles/elements.css";

function DraftNotice({ model }: { model: EditModel }) {
  const { dirty, values } = useEditModel(model);
  return <p role="status">{dirty ? "Draft: " : "Saved: "}{String(values.title ?? "")}</p>;
}

function EditorLink({ context, keyText, editor }: {
  context: DataContext; keyText: KeyText; editor: Signal<EditModel | undefined>;
}) {
  const acquire = useCallback(() => {
    const value = new EditModel(context, "Issues", keyText);
    return { value, dispose: () => value.dispose() };
  }, [context, keyText]);
  const model = useDataResource(acquire);
  useLayoutEffect(() => {
    editor.value = model;
    return () => { editor.value = undefined; };
  }, [editor, model]);
  return model ? <DraftNotice model={model} /> : null;
}

function Workspace({ context, rows, selection }: { context: DataContext; rows: Collection; selection: Selection }) {
  const editor = useMemo(() => signal<EditModel | undefined>(undefined), []);
  const selected = useSelection(selection);
  const content = useAsterContent();
  const grid = useRef<GridElement>(null);
  const [activationCount, setActivationCount] = useState(0);
  const [eventKey, setEventKey] = useState<KeyText>();
  const fieldPresentation = useMemo(() => ({
    fields: { points: {
      display: ({ value }: FieldPresentationContext) => content.view(<strong>{String(value)} points</strong>),
    } },
  }), [content]);
  const toolbar = useMemo(() => ({
    extra: content.view(<button type="button" onClick={() => selection.clear()}>Clear selection</button>),
  }), [content, selection]);
  const expansion = useMemo(() => ({
    content: (row: RowState) => ({ view: content.view(<p>Details for {String(row.entity.title)}</p>) }),
  }), [content]);
  const createWorkspace = useCallback(() => {
    const t = compositeTypes;
    const authoring = defineCompositeRegistry({
      models: { issue: defineCompositeModel({
        inputs: {},
        exports: {
          rows: t.instance(Collection), selection: t.instance(Selection),
          ctx: t.instance(DataContext), editor: t.signal(t.optional(t.instance(EditModel))),
        },
        create: () => ({ values: { rows, selection, ctx: context, editor } }),
      }) },
      components: { Grid: asterComponents.Grid, Form: asterComponents.Form },
    });
    const definition = authoring.validate({
      version: 1, name: "issue-workspace", model: { type: "issue" },
      children: {
        issues: { type: "Grid", props: {
          ctx: { ref: "model.ctx" }, set: "Issues", collection: { ref: "model.rows" },
          selection: { ref: "model.selection" }, selectable: true, label: "Workspace issues",
        } },
        editor: { type: "Form", props: {
          model: { bind: "model.editor" }, sections: [{ items: [{ field: "title", title: "Workspace title" }] }],
          features: [{ kind: "save" }],
        } },
      },
      layout: { type: "stack", items: [{ child: "issues" }, { child: "editor" }] },
    });
    return new Composite(definition, authoring.registry);
  }, [context, editor, rows, selection]);

  return (
    <section aria-label="Aster and React workspace">
      <h2>Shared workspace</h2>
      <p>Selected issue: {String(selected.selected?.title ?? "None")}</p>
      <p>Selection events: {activationCount}{eventKey ? ` · ${eventKey}` : ""}</p>
      <button type="button" disabled={!selected.key}
        onClick={() => { if (selected.key) grid.current?.expand(selected.key); }}>
        Show selected issue details
      </button>
      <Grid ref={grid} ctx={context} set="Issues" collection={rows} selection={selection}
        selectable label="React JSX issues" fieldPresentation={fieldPresentation}
        toolbar={toolbar} expansion={expansion}
        events={{ "selection-change": ({ detail }) => {
          setEventKey(detail.keys[0]);
          setActivationCount(count => count + 1);
        } }} />
      {content.portals}
      {selected.key && <EditorLink context={context} keyText={selected.key} editor={editor} />}
      <CompositeHost create={createWorkspace} className="issue-composite" />
    </section>
  );
}

export default function WorkspaceDemo({ context }: { context: DataContext }) {
  const acquire = useCallback(() => {
    const rows = context.collection({ set: "Issues" });
    const selection = new Selection(context.store, rows, { fallback: false });
    return { value: { rows, selection }, dispose: () => context.release(rows) };
  }, [context]);
  const models = useDataResource(acquire);
  return models ? <Workspace context={context} {...models} /> : <p>Loading workspace…</p>;
}
