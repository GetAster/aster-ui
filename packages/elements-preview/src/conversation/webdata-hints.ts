// Change hints from an Aster WebData service over SSE: one watch per tracked
// range, keyed by its last applied delta link. A hint only wakes the range;
// the pull that follows is what changes anything, so a lost or late hint
// costs latency, never correctness.
import { NetworkError, ODataError, RetryLaterError, type TrackedQuery } from "@getaster/data";
import type { ChangeHints } from "./windowed-collection.ts";

export interface WebDataChangeHintsOptions {
  /** The service root the tracked queries read from, ending in `/`. */
  readonly root: string;
  /** Sends the watch requests with the reader's credentials and context; `fetch` by default. */
  readonly fetch?: (input: string, init: RequestInit) => Promise<Response>;
  /** Counts what the watches did, for diagnosis. */
  readonly stats?: WebDataHintStats;
}

/** `refused` counts streams the service turned away as too many (429); `denied` counts refusals of access (401, 403). */
export interface WebDataHintStats { opened: number; hints: number; pulls: number; acks: number; reopened: number; refused: number; denied: number }

/** The longest wait before a failed pull is made again, without its random extra. */
const RETRY_CAP_MS = 30_000;

/** Hints for {@link windowedConversation} from the service's `$changes` stream. */
export function webDataChangeHints(options: WebDataChangeHintsOptions): ChangeHints {
  const send = options.fetch ?? ((input, init) => fetch(input, init));
  const endpoint = new URL("$changes", options.root).href;
  // Every watch uses this one URL with its checkpoint in a header, so a cached answer (a 410 is cacheable) would be
  // replayed to later watches without reaching the service.
  const count = (key: keyof WebDataHintStats) => { if (options.stats) options.stats[key]++; };
  // The service limits watch requests per caller and says when to ask again; every watch from this source keeps to it.
  // A random extra of up to a quarter keeps watches refused together from all asking again at once.
  let notBefore = 0;
  const refused = (response: Response | undefined): number | undefined => {
    const ms = retryAfter(response);
    if (ms === undefined) return undefined;
    const wait = ms + Math.random() * ms * 0.25;
    notBefore = Math.max(notBefore, Date.now() + wait);
    return wait;
  };
  return (tracked: TrackedQuery, pull) => {
    let stopped = false;
    let controller: AbortController | undefined;
    let pulling: Promise<void> | undefined;
    let again = false;
    let watch: { id: string; revision: string } | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    /** Leaving a busy service alone: a hint waits for the retry, which covers it. */
    let resting = false;
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const allowed = () => sleep(Math.max(0, notBefore - Date.now()));
    // Delta links are kept relative to the service root; the watch headers take them absolute.
    const absolute = (link: string) => new URL(link, options.root).href;
    const reopen = () => { count("reopened"); controller?.abort(); };

    // The service hints again only once the last hint's change is acknowledged, so a failed pull is repeated here until it works or the watch ends.
    // Without an open watch there is nothing to do: opening one pulls.
    const repeat = (error: unknown) => {
      if (stopped || !watch || !passing(error)) return;
      // The tracked query has already used up its own retries on a busy service, so that waits the longest at once.
      resting = error instanceof RetryLaterError;
      const ms = error instanceof RetryLaterError ? Math.max(RETRY_CAP_MS, error.retryAfterMs ?? 0) : Math.min(100 * 2 ** failures++, RETRY_CAP_MS);
      retry = setTimeout(() => { if (watch && !tracked.disposed) void wake(); }, ms + Math.random() * ms * 0.25);
    };

    /** One pull at a time; a hint during a pull that works queues exactly one more. Settles when the pulls do. */
    const wake = (): Promise<void> => {
      if (pulling) { again = true; return pulling; }
      clearTimeout(retry);
      resting = false;
      pulling = (async () => {
        try {
          do {
            again = false;
            const link = tracked.checkpoint;
            count("pulls");
            let failed: { readonly error: unknown } | undefined;
            const result = await (async () => pull())().catch((error: unknown) => { failed = { error }; return undefined; });
            if (stopped || tracked.disposed) return;
            if (failed) return repeat(failed.error);
            failures = 0;
            // A re-read starts a new checkpoint, which needs a watch of its own.
            if (result?.rebaselined) return reopen();
            if (watch && tracked.checkpoint && tracked.checkpoint !== link) await acknowledge();
          } while (again && !stopped);
        } finally {
          // In the same step as the last look at `again`: a hint in between would be lost, and the service sends no other until it's acknowledged.
          pulling = undefined;
        }
      })();
      return pulling;
    };

    /** Moves the watch to the checkpoint just applied. Only a 429, a 503 or a lost reply is retried as it was. */
    const acknowledge = async (): Promise<void> => {
      for (let attempt = 0; attempt < 3 && watch && !stopped; attempt++) {
        await allowed();
        if (!watch || stopped) return;
        const response = await send(endpoint, {
          method: "POST",
          cache: "no-store",
          headers: { "Aster-Watch": watch.id, "Aster-Watch-Revision": watch.revision, "Aster-Delta-Link": absolute(tracked.checkpoint!) },
        }).catch(() => undefined);
        if (response?.status === 204) {
          count("acks");
          watch.revision = response.headers.get("Aster-Watch-Revision") ?? watch.revision;
          return;
        }
        if (response && response.status !== 429 && response.status !== 503) break;
        await sleep(refused(response) ?? 100 * (attempt + 1));
      }
      reopen();
    };

    void (async () => {
      let backoff = 100;
      let gone = 0;
      const wait = async (response?: Response) => {
        await sleep(refused(response) ?? backoff + Math.random() * backoff);
        backoff = Math.min(backoff * 2, 5_000);
      };
      while (!stopped && !tracked.disposed) {
        const link = tracked.checkpoint;
        if (!link) { await sleep(250); continue; }
        await allowed();
        if (stopped || tracked.disposed) return;
        controller = new AbortController();
        try {
          const response = await send(endpoint, { cache: "no-store", headers: { "Aster-Delta-Link": absolute(link), Accept: "text/event-stream" }, signal: controller.signal });
          if (response.status === 410) {
            // The checkpoint is gone: re-read, then watch the new one. Only the first re-read in a row goes straight
            // back; a service that also refuses the new checkpoint gets the backoff.
            await response.body?.cancel();
            void wake();
            await pulling;
            if (tracked.checkpoint === link || ++gone > 1) await wait();
            continue;
          }
          if (response.status === 401 || response.status === 403) {
            // Access ended: a pull lets the data layer see it and withdraw, which stops this stream.
            count("denied");
            await response.body?.cancel();
            void wake();
            await pulling;
            await wait(response);
            continue;
          }
          if (!response.ok || !response.body) {
            if (response.status === 429) count("refused");
            await response.body?.cancel();
            await wait(response);
            continue;
          }
          backoff = 100;
          gone = 0;
          failures = 0;
          count("opened");
          watch = { id: response.headers.get("Aster-Watch") ?? "", revision: response.headers.get("Aster-Watch-Revision") ?? "0" };
          // Whatever changed before the watch opened is caught up now.
          void wake();
          const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
          let buffer = "";
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += value.replaceAll("\r\n", "\n");
            let end;
            while ((end = buffer.indexOf("\n\n")) >= 0) {
              const event = buffer.slice(0, end);
              buffer = buffer.slice(end + 2);
              if (/^event: changed$/m.test(event)) { count("hints"); if (!resting) void wake(); }
            }
          }
        } catch {
          if (stopped) return;
        }
        watch = undefined;
        await wait();
      }
    })();

    return { stop: () => { stopped = true; clearTimeout(retry); controller?.abort(); }, wake };
  };
}

/** Whether the same pull may work later: the service was out of reach, timed out or busy. Nothing else is assumed to pass. */
function passing(error: unknown): boolean {
  if (error instanceof ODataError) return [408, 429, 502, 503, 504].includes(error.status);
  return error instanceof NetworkError;
}

function retryAfter(response: Response | undefined): number | undefined {
  const value = response?.headers.get("Retry-After");
  if (!value) return undefined;
  const seconds = Number(value);
  return Number.isFinite(seconds) ? seconds * 1_000 : Math.max(0, Date.parse(value) - Date.now()) || undefined;
}
