import { Command, Collection, DataContext, Selection, command, selectionPublication, keyText } from "@getaster/data";
import { CompositeSessions, compositeTypes as t, defineCompositeModel } from "@getaster/elements";
import { computed, effect, signal } from "@preact/signals-core";
import { text } from "./mail-language.js";

export const validRecipient = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
export const mailboxAddress = "alex@example.test";
const addresses = value => value.split(",").map(address => address.trim().toLowerCase()).filter(Boolean);
export const validRecipients = value => addresses(value).length > 0 && addresses(value).every(validRecipient);
export const attachmentList = record => JSON.parse(record.attachments || "[]");

export function createMailWorkspace({ ctx, refreshCounts, sessionRegistry }, lifetime, activity) {
  const folder = signal("Inbox"), search = signal(""), filter = signal("all");
  const notice = signal("");
  const preview = signal();
  const conversation = signal([]);
  const collection = ctx.ownedBy(lifetime, activity?.running).collection(computed(() => ({ set: "Messages", orderBy: [{ field: "id", descending: true }],
    filter: { op: "and", args: [
      { op: "eq", field: "folder", value: folder.value },
      ...(search.value.trim() ? [{ op: "or", args: ["subject", "sender", "recipient"].map(field => ({ op: "contains", field, value: search.value.trim() })) }] : []),
      ...(filter.value === "all" ? [] : [{ op: "eq", field: filter.value, value: true }]),
    ] },
  })), { pageSize: 20, keepPages: 3 });
  const selection = new Selection(ctx.store, collection, { multiple: true, fallback: false });
  const active = signal("welcome");
  const panels = lifetime.own(new CompositeSessions(sessionRegistry, { activity, retention: { maxInactive: 3 } }));
  const sessions = computed(() => panels.sessions.value.map(handle => handle.descriptor.inputs.session));
  lifetime.defer(effect(() => panels.activate(active.value === "welcome" ? undefined : active.value)));
  const add = session => panels.reconcile([...panels.sessions.peek().map(handle => handle.descriptor),
    { key: session.id, type: "MailPanel", inputs: { session }, inactive: "pause" }]);
  let nextDraft = 1;
  let nextMessage = 1000;
  const currentDraft = computed(() => sessions.value.find(session => session.id === active.value && session.kind === "draft"));
  const items = computed(() => [{ value: "welcome", label: text("Reading pane") }, ...sessions.value.map(session => ({ value: session.id,
    label: (session.subject.value || text("New message")) + (session.dirty.value ? " •" : ""), closable: true }))]);
  const own = options => lifetime.own(command(options));
  async function loadConversation(record) {
    if (!record?.thread) return [];
    const result = await ctx.source.query({ set: "Messages", filter: { op: "eq", field: "thread", value: record.thread }, orderBy: [{ field: "date" }] });
    return result.records.map(item => item.entity);
  }
  const threadError = signal("");
  async function read(record) {
    preview.value = record;
    conversation.value = [];
    threadError.value = "";
    try {
      const entries = await loadConversation(record);
      if (preview.peek()?.id === record.id) conversation.value = entries;
    } catch (error) {
      if (preview.peek()?.id === record.id) threadError.value = friendlyError(error);
    }
  }
  function open(record) {
    if (!record) return;
    const id = `message-${record.id}`;
    if (!sessions.peek().some(session => session.id === id)) {
      const session = { id, kind: "message", record, entries: signal([]), error: signal(""),
        subject: signal(record.subject), dirty: signal(false) };
      session.load = async () => {
        session.error.value = "";
        try { session.entries.value = await loadConversation(record); }
        catch (error) { session.error.value = friendlyError(error); }
      };
      add(session);
      void session.load();
    }
    active.value = id;
  }
  async function close(id) {
    const closed = await panels.requestClose(id);
    if (closed && active.peek() === id) active.value = "welcome";
    return closed;
  }
  function newDraft(values = {}) {
    const draft = { id: `draft-${nextDraft++}`, kind: "draft", to: signal(values.to ?? ""), subject: signal(values.subject ?? ""),
      body: signal(values.body ?? ""), markup: signal(""), rich: signal(""), files: signal(values.files ?? []), uploading: signal(false), inlineUploads: signal(0), uploadError: signal(""),
      dirty: signal(false), busy: signal(false), error: signal("") };
    add(draft); active.value = draft.id;
    return draft;
  }
  function reply(record, mode = "reply") {
    const forward = mode === "forward";
    const participants = mode === "all" ? [record.senderAddress, ...addresses(record.recipient), ...addresses(record.cc ?? "")] : [record.senderAddress];
    const to = [...new Set(participants)].filter(address => address !== mailboxAddress).join(", ");
    newDraft({
      to: forward ? "" : to,
      subject: forward ? `Fwd: ${record.subject.replace(/^fwd:\s*/i, "")}` : `Re: ${record.subject.replace(/^re:\s*/i, "")}`,
      body: `\n\n${forward ? "Forwarded from" : "From"} ${record.sender}:\n${record.body}`,
      files: forward ? attachmentList(record) : [],
    });
  }
  const mark = async (records, fields) => {
    await Promise.all(records.map(record => ctx.update("Messages", keyText([record.id]), fields)));
    await refreshCounts();
  };
  const commands = {
    open: own({ label: "Open selected", enabled: () => selection.any.value, run: () => { for (const record of selection.records.peek()) open(record); } }),
    compose: own({ label: "New message", run: () => newDraft() }),
    refresh: own({ label: "Refresh mail", run: async () => {
      const results = await Promise.allSettled([collection.refresh(), refreshCounts()]);
      const failed = results.find(result => result.status === "rejected");
      if (failed) throw failed.reason;
      notice.value = "Mail refreshed. Open messages and drafts are retained.";
    } }),
    read: own({ label: "Mark read", enabled: () => selection.any.value, run: async () => {
      await mark(selection.records.peek(), { unread: false }); notice.value = "Selected messages marked as read.";
    } }),
    unread: own({ label: "Mark unread", enabled: () => selection.any.value, run: async () => {
      await mark(selection.records.peek(), { unread: true }); notice.value = "Selected messages marked as unread.";
    } }),
    archive: own({ label: "Archive", enabled: () => folder.value === "Inbox" && selection.any.value, run: async () => {
      await mark(selection.records.peek(), { folder: "Archive" }); selection.clear(); notice.value = "Selected messages moved to Archive.";
    } }),
    star: own({ label: "Toggle star", enabled: () => selection.any.value, run: async () => {
      const records = selection.records.peek(); await mark(records, { starred: records.some(record => !record.starred) });
      notice.value = "Stars updated.";
    } }),
    send: own({ label: "Send message", enabled: () => {
      const draft = currentDraft.value;
      return !!draft && !draft.busy.value && !draft.uploading.value && draft.inlineUploads.value === 0 && validRecipients(draft.to.value) && !!draft.subject.value.trim() && !!(draft.body.value.trim() || draft.rich.value);
    }, reason: () => "Enter a valid recipient email address, subject and message before sending.", run: async signal => {
      const draft = currentDraft.peek();
      if (!draft || !validRecipients(draft.to.peek())) throw new Error("Enter a valid recipient email address.");
      draft.busy.value = true; draft.error.value = "";
      try {
        const id = nextMessage++;
        await ctx.create("Messages", { id, sender: "Alex Morgan", senderAddress: mailboxAddress, recipient: draft.to.peek(), subject: draft.subject.peek(), body: draft.body.peek(),
          folder: "Sent", unread: false, starred: false, date: new Date().toISOString(), thread: `sent-${id}`, snippet: draft.body.peek().trim().slice(0, 180), locale: "en",
          cc: "", rich: draft.rich.peek(), attachments: JSON.stringify(draft.files.peek()) });
        signal.throwIfAborted(); draft.dirty.value = false;
        panels.remove(draft.id);
        if (active.peek() === draft.id) active.value = "welcome";
        notice.value = "Message sent to the mock Sent folder."; await refreshCounts();
      } catch (error) { draft.error.value = friendlyError(error); throw error; }
      finally { draft.busy.value = false; }
    } }),
  };
  return { values: { collection, selection, folder, search, filter, notice, active, sessions, panels, items, currentDraft, preview, conversation, threadError, read, mark, open, close, reply, newDraft }, commands, publications: { selection: selectionPublication(selection) } };
}

export function friendlyError(error) {
  switch (error?.reason) {
    case "cancelled": return "Sign-in cancelled. Your unsent messages are still here. Try again when you’re ready.";
    case "identity-changed": return "The account changed. Reload before continuing; this operation was not resumed.";
    case "failed": return "Sign-in could not be completed. Your unsent messages are still here. Try again.";
    case "timeout": return "Sign-in timed out. Your draft is retained.";
    case "retry-limit": return "The service still requires sign-in. Try again later.";
    default: return "Please try again. Your open messages and drafts have been kept.";
  }
}

export const mailWorkspaceType = defineCompositeModel({
  inputs: { ctx: t.instance(DataContext), refreshCounts: t.custom("refresh counts function", value => typeof value === "function"), sessionRegistry: t.custom("session component registry", value => typeof value?.component === "function") },
  exports: { collection: t.instance(Collection), selection: t.instance(Selection), folder: t.signal(t.string), search: t.signal(t.string), filter: t.signal(t.string), notice: t.signal(t.string), active: t.signal(t.string),
    preview: t.signal(t.optional(t.custom("mail preview record", value => !!value?.id))), conversation: t.signal(t.array(t.custom("mail conversation record", value => !!value?.id))), threadError: t.signal(t.string),
    read: t.custom("read message function", value => typeof value === "function"), mark: t.custom("update messages function", value => typeof value === "function"),
    newDraft: t.custom("new draft function", value => typeof value === "function"),
    panels: t.instance(CompositeSessions), sessions: t.signal(t.array(t.custom("mail session", value => !!value?.id))), items: t.signal(t.array(t.object({ value: t.string, label: t.string, closable: t.optional(t.boolean), disabled: t.optional(t.boolean) }))),
    currentDraft: t.signal(t.optional(t.custom("mail draft", value => value?.kind === "draft"))), open: t.custom("open message function", value => typeof value === "function"), close: t.custom("close tab function", value => typeof value === "function"), reply: t.custom("reply function", value => typeof value === "function") },
  commands: Object.fromEntries(["open", "compose", "refresh", "read", "unread", "archive", "star", "send"].map(name => [name, t.instance(Command)])),
  publications: { selection: t.publication({ any: t.boolean, many: t.boolean, count: t.number }) }, create: createMailWorkspace,
});
