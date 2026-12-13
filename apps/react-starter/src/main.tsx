import { lazy, StrictMode, Suspense, useCallback, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { EditModel, Selection, type Collection, type DataContext, type KeyText, type Summary } from "@getaster/data";
import { useCollection, useDataResource, useEditField, useEditModel, useSelection, useSummary } from "@getaster/react/data";
import { connectDemo } from "./fixture.ts";
import "./style.css";

const query = { set: "Issues", orderBy: [{ field: "id" }] } as const;
const WorkspaceDemo = lazy(() => import("./workspace-demo.tsx"));

function subscribeToRoute(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

function IssueEditor({ context, issue }: { context: DataContext; issue: KeyText }) {
  const createEditor = useCallback(() => {
    const value = new EditModel(context, "Issues", issue);
    return { value, dispose: () => value.dispose() };
  }, [context, issue]);
  const edit = useDataResource(createEditor);
  return edit ? <IssueForm edit={edit} /> : null;
}

function IssueForm({ edit }: { edit: EditModel }) {
  const state = useEditModel(edit);
  const title = useEditField(edit, "title");
  return (
    <form onSubmit={event => { event.preventDefault(); void edit.save(); }}>
      <h2>Edit issue</h2>
      <label htmlFor="issue-title">Title</label>
      <input id="issue-title" value={String(state.values.title ?? "")}
        aria-invalid={Boolean(state.errors.title?.length)}
        readOnly={title.readOnly}
        onChange={event => edit.set("title", event.currentTarget.value)}
        onBlur={() => { edit.validateField("title"); }} />
      {state.errors.title?.map(message => <p role="alert" key={message}>{message}</p>)}
      {state.formError && <p role="alert">{state.formError}</p>}
      {state.conflict && (
        <div role="alert">
          <p>This issue changed on the server.</p>
          <button type="button" onClick={() => edit.rebase()}>Keep my changes</button>
          <button type="button" onClick={() => edit.discard()}>Use the server version</button>
        </div>
      )}
      <button type="submit" disabled={!state.dirty || !state.valid || state.busy || !!state.conflict}>
        {state.busy ? "Saving…" : "Save"}
      </button>
    </form>
  );
}

function IssueList({ rows, selection, summary, context }: {
  rows: Collection; selection: Selection; summary: Summary; context: DataContext;
}) {
  const collection = useCollection(rows);
  const selected = useSelection(selection);
  const report = useSummary(summary);
  return (
    <>
      <section className="issues" aria-labelledby="issues-heading">
        <h2 id="issues-heading">Issues</h2>
        <p>{collection.count ?? "Loading"} issues · {report.values ? String(report.values.points) : "…"} points</p>
        <ul>
          {collection.items.map((item, index) => {
            const key = collection.keys[index];
            return item && key ? (
              <li key={key}>
                <button type="button" aria-pressed={selected.key === key} onClick={() => selection.select(key)}>
                  {String(item.title)}
                </button>
              </li>
            ) : null;
          })}
        </ul>
      </section>
      {selected.key && <IssueEditor key={selected.key} context={context} issue={selected.key} />}
    </>
  );
}

function Issues({ context }: { context: DataContext }) {
  const createModels = useCallback(() => {
    const rows = context.collection(query);
    const selection = new Selection(context.store, rows);
    const summary = context.summary(query, [{ as: "points", field: "points", method: "sum" }]);
    void rows.ensure(0, 20).catch(() => {});
    return { value: { rows, selection, summary }, dispose: () => {
      summary.dispose();
      context.release(rows);
    } };
  }, [context]);
  const models = useDataResource(createModels);
  return models ? <IssueList {...models} context={context} /> : <p>Loading issues…</p>;
}

function App({ context }: { context: DataContext }) {
  const route = useSyncExternalStore(subscribeToRoute, () => location.hash, () => "");
  return (
    <main>
      <h1>Aster issue tracker</h1>
      <nav aria-label="Views">
        <a href="#issues" aria-current={route !== "#about" && route !== "#workspace" ? "page" : undefined}>Issues</a>
        <a href="#workspace" aria-current={route === "#workspace" ? "page" : undefined}>Workspace</a>
        <a href="#about" aria-current={route === "#about" ? "page" : undefined}>About</a>
      </nav>
      {route === "#about" && <p>The tracker uses React controls and a shared Aster data context.</p>}
      {route === "#workspace" && (
        <Suspense fallback={<p>Loading workspace…</p>}><WorkspaceDemo context={context} /></Suspense>
      )}
      {route !== "#about" && route !== "#workspace" && <div className="workspace"><Issues context={context} /></div>}
    </main>
  );
}

const root = createRoot(document.getElementById("root")!);
try {
  const demo = await connectDemo();
  if (new URLSearchParams(location.search).has("test")) {
    Object.defineProperty(globalThis, "asterReactTest", { value: () => ({
      liveCollections: demo.context.liveCollections, saves: demo.saves(),
    }) });
    Object.defineProperty(globalThis, "asterReactChangeTitle", { value: demo.changeTitle });
  }
  root.render(<StrictMode><App context={demo.context} /></StrictMode>);
  import.meta.hot?.dispose(() => { root.unmount(); demo.context.dispose(); });
} catch {
  root.render(<p role="alert">The issue service could not start.</p>);
}
