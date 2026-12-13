"use client";

import { useCallback, useEffect, useState } from "react";
import { DataContext, fetchTransport, Selection } from "@getaster/data";
import { Grid, registerAsterElements } from "@getaster/react";
import { useDataResource, useSelection } from "@getaster/react/data";

function LoadedIssues({ context }: { context: DataContext }) {
  const acquire = useCallback(() => {
    const rows = context.collection({ set: "Issues" });
    const selection = new Selection(context.store, rows, { fallback: false });
    return { value: { selection, rows }, dispose: () => context.release(rows) };
  }, [context]);
  const models = useDataResource(acquire);
  return models
    ? <IssueGrid context={context} selection={models.selection} />
    : <p role="status">Loading issues…</p>;
}

function IssueGrid({ context, selection }: { context: DataContext; selection: Selection }) {
  const { selected } = useSelection(selection);
  return (
    <section>
      <Grid ctx={context} set="Issues" label="Issue list" selection={selection} selectable />
      <p role="status">Selected: {String(selected?.title ?? "None")}</p>
    </section>
  );
}

export function Issues({ serviceRoot }: { serviceRoot: string }) {
  const [ready, setReady] = useState<{ serviceRoot: string; context?: DataContext; failed?: boolean }>();
  useEffect(() => {
    const abort = new AbortController();
    let activeContext: DataContext | undefined;
    async function connect() {
      await registerAsterElements();
      if (abort.signal.aborted) return;
      const url = new URL(serviceRoot, location.href).href;
      const context = await DataContext.connect(fetchTransport(url, { signal: abort.signal }));
      if (abort.signal.aborted) {
        context.dispose();
        return;
      }
      activeContext = context;
      setReady({ serviceRoot, context });
    }
    void connect().catch(() => { if (!abort.signal.aborted) setReady({ serviceRoot, failed: true }); });
    return () => { abort.abort(); activeContext?.dispose(); };
  }, [serviceRoot]);
  if (ready?.serviceRoot !== serviceRoot) return <p role="status">Connecting to the issue service…</p>;
  if (ready.failed || !ready.context) return <p role="alert">Could not connect to the issue service.</p>;
  return <LoadedIssues context={ready.context} />;
}
