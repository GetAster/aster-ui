import { effect, signal, type ReadonlySignal } from "@preact/signals-core";
import type { SessionData } from "../context.ts";
import { Lifetime } from "./lifetime.ts";
import { SessionActivity, type InactivePolicy } from "./activity.ts";
import { PageScope } from "../scope/scope.ts";
import { diagnoseMount } from "./session-diagnostics.ts";

export interface SessionDescriptor {
  readonly key: string;
  readonly type: string;
  readonly inputs?: Readonly<Record<string, unknown>>;
  readonly lazy?: boolean;
  readonly inactive?: InactivePolicy;
  readonly pinned?: boolean;
}
export interface SessionResource {
  dispose?(): void;
  canClose?(signal: AbortSignal): boolean | Promise<boolean>;
  /** Whether a retained inactive view can be evicted without a close prompt. */
  canEvict?(): boolean;
  setActive?(active: boolean): void;
}
export interface SessionMount {
  readonly lifetime: Lifetime;
  readonly scope: PageScope;
  readonly activity: SessionActivity;
  readonly data: SessionData | undefined;
  effect(run: () => void | (() => void)): () => void;
  /** Runs a delegated factory's synchronous part with the same diagnostics. */
  runFactory<T>(factory: () => T): T;
}
export interface KeyedSessionsOptions<D extends SessionDescriptor, T extends SessionResource> {
  readonly create: (descriptor: D, mount: SessionMount) => T | Promise<T>;
  readonly validate?: (descriptor: D) => void;
  /** Validate immutable identity before any reconciliation mutations. */
  readonly checkUpdate?: (previous: D, next: D) => void;
  readonly update?: (resource: T, previous: D, next: D) => void;
  readonly parentScope?: PageScope;
  readonly activity?: SessionActivity;
  /** Reports teardown failures. Without a handler, the error is thrown in a microtask. */
  readonly onError?: (error: unknown, key?: string) => void;
  /** At most this many unprotected inactive views are retained alongside the active view. */
  readonly retention?: { readonly maxInactive: number };
}
export type SessionStatus = "idle" | "loading" | "ready" | "error" | "disposed";

function reportCleanup(onError: KeyedSessionsOptions<SessionDescriptor, SessionResource>["onError"], error: unknown, key?: string): void {
  if (onError) {
    try {
      onError(error, key);
      return;
    } catch (reporterError) {
      error = new AggregateError([error, reporterError], "Session error reporting failed");
    }
  }
  queueMicrotask(() => { throw error; });
}

/** A bounded collection: only descriptors in the current reconciliation are retained. */
export class KeyedSessions<D extends SessionDescriptor, T extends SessionResource> {
  readonly lifetime = new Lifetime();
  readonly #entries = new Map<string, KeyedSession<D, T>>();
  readonly #sessions = signal<readonly KeyedSession<D, T>[]>([]);
  readonly sessions: ReadonlySignal<readonly KeyedSession<D, T>[]> = this.#sessions;
  #active: string | undefined;
  readonly #recency = new Map<string, number>();
  #visit = 0;
  constructor(readonly options: KeyedSessionsOptions<D, T>) {
    const limit = options.retention?.maxInactive;
    if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 0)) throw new RangeError("maxInactive must be a nonnegative integer");
    this.lifetime.defer(() => {
      const entries = [...this.#entries.values()];
      this.#entries.clear();
      this.#recency.clear();
      this.#sessions.value = [];
      for (const entry of entries.reverse()) entry.dispose();
    });
    const parent = options.parentScope?.lifetime?.signal;
    if (parent?.aborted) this.dispose();
    else if (parent) {
      const dispose = () => this.dispose();
      parent.addEventListener("abort", dispose, { once: true });
      this.lifetime.defer(() => parent.removeEventListener("abort", dispose));
    }
  }
  get(key: string): KeyedSession<D, T> | undefined { return this.#entries.get(key); }
  reconcile(descriptors: readonly D[]): void {
    if (this.lifetime.disposed) throw new Error("Sessions are disposed");
    for (const descriptor of descriptors) {
      if (!descriptor || typeof descriptor !== "object" || Array.isArray(descriptor)) throw new TypeError("Session descriptor must be a record");
      if (typeof descriptor.key !== "string" || !descriptor.key.trim()) throw new TypeError("Session key must be a nonempty string");
      if (typeof descriptor.type !== "string" || !descriptor.type.trim()) throw new TypeError("Session type must be a nonempty string");
      if (descriptor.lazy !== undefined && typeof descriptor.lazy !== "boolean") throw new TypeError("Session lazy must be a boolean");
      if (descriptor.pinned !== undefined && typeof descriptor.pinned !== "boolean") throw new TypeError("Session pinned must be a boolean");
      if (descriptor.inactive !== undefined && descriptor.inactive !== "pause" && descriptor.inactive !== "continue") throw new TypeError("Session inactive must be pause or continue");
      if (descriptor.inputs !== undefined) {
        const inputs = descriptor.inputs;
        if (!inputs || typeof inputs !== "object" || (Object.getPrototypeOf(inputs) !== Object.prototype && Object.getPrototypeOf(inputs) !== null)) throw new TypeError("Session inputs must be an ordinary record");
      }
    }
    descriptors = descriptors.map(descriptor => Object.freeze({ ...descriptor, ...(descriptor.inputs ? { inputs: Object.freeze({ ...descriptor.inputs }) } : {}) }) as D);
    const keys = new Set<string>();
    for (const descriptor of descriptors) {
      if (!descriptor.key || keys.has(descriptor.key)) throw new Error(`Duplicate or empty session key '${descriptor.key}'`);
      keys.add(descriptor.key); this.options.validate?.(descriptor);
      const previous = this.#entries.get(descriptor.key)?.descriptor;
      if (previous) {
        if (previous.type !== descriptor.type) throw new Error(`Session '${descriptor.key}' cannot change type`);
        if (previous.inactive !== descriptor.inactive) throw new Error(`Session '${descriptor.key}' cannot change inactive policy`);
        if (this.options.checkUpdate) this.options.checkUpdate(previous, descriptor);
        else for (const key of new Set([...Object.keys(previous.inputs ?? {}), ...Object.keys(descriptor.inputs ?? {})])) {
          if (!Object.is(previous.inputs?.[key], descriptor.inputs?.[key])) throw new Error(`Session '${descriptor.key}' cannot change immutable input '${key}'`);
        }
      }
    }
    for (const key of this.#entries.keys()) if (!keys.has(key)) this.remove(key);
    const ordered = descriptors.map(descriptor => {
      let entry = this.#entries.get(descriptor.key);
      if (entry) entry.update(descriptor);
      else { entry = new KeyedSession(descriptor, this.options); this.#entries.set(descriptor.key, entry); }
      return entry;
    });
    this.#sessions.value = ordered;
    for (const entry of ordered) {
      entry.activate(entry.descriptor.key === this.#active);
      if (entry.descriptor.lazy === false) void entry.ensure().catch(() => {});
    }
    this.#trimRetention();
  }
  ensure(key: string): Promise<T> {
    const entry = this.#entries.get(key);
    if (!entry) return Promise.reject(new Error(`Unknown session '${key}'`));
    const resource = entry.ensure();
    this.#trimRetention();
    return resource;
  }
  activate(key: string | undefined): void {
    if (key !== undefined && !this.#entries.has(key)) throw new Error(`Unknown session '${key}'`);
    this.#active = key;
    if (key !== undefined) this.#recency.set(key, ++this.#visit);
    for (const entry of this.#entries.values()) entry.activate(entry.descriptor.key === key);
    this.#trimRetention();
  }
  async requestClose(key: string): Promise<boolean> {
    const entry = this.#entries.get(key);
    if (!entry) return false;
    if (!await entry.requestClose()) return false;
    if (this.#entries.get(key) !== entry) return false;
    this.remove(key); return true;
  }
  /** Descriptor removal and owner disposal are unconditional, unlike user close. */
  remove(key: string): void {
    const entry = this.#entries.get(key); if (!entry) return;
    this.#entries.delete(key);
    this.#recency.delete(key);
    if (this.#active === key) this.#active = undefined;
    this.#sessions.value = this.#sessions.peek().filter(item => item !== entry);
    entry.dispose();
  }
  dispose(): void {
    try { this.lifetime.dispose(); }
    catch (error) { reportCleanup(this.options.onError, error); }
  }

  #trimRetention(): void {
    const limit = this.options.retention?.maxInactive;
    if (limit === undefined) return;
    const inactive = [...this.#entries.values()].filter(entry => entry.descriptor.key !== this.#active && entry.status.peek() !== "idle");
    if (inactive.length <= limit) return;
    const age = (entry: KeyedSession<D, T>) => this.#recency.get(entry.descriptor.key) ?? 0;
    inactive.sort((a, b) => age(a) - age(b));
    let excess = inactive.length - limit;
    for (const entry of inactive) {
      if (excess === 0) break;
      const { key, pinned } = entry.descriptor;
      if (pinned || key === this.#active || this.#entries.get(key) !== entry) continue;
      try {
        if (!entry.canEvict()) continue;
      } catch (error) {
        reportCleanup(this.options.onError, error, key);
        continue;
      }
      if (key === this.#active || this.#entries.get(key) !== entry) continue;
      const replacement = new KeyedSession(entry.descriptor, this.options);
      this.#entries.set(key, replacement);
      this.#sessions.value = this.#sessions.peek().map(candidate => candidate === entry ? replacement : candidate);
      entry.dispose();
      excess--;
    }
  }
}

export class KeyedSession<D extends SessionDescriptor, T extends SessionResource> {
  readonly lifetime = new Lifetime();
  readonly #rootScope: PageScope;
  #attemptScope: PageScope | undefined;
  get scope(): PageScope { return this.#attemptScope ?? this.#rootScope; }
  readonly activity: SessionActivity;
  readonly #status = signal<SessionStatus>("idle");
  readonly #value = signal<T | undefined>(undefined);
  readonly #error = signal<unknown>(undefined);
  readonly status: ReadonlySignal<SessionStatus> = this.#status;
  readonly value: ReadonlySignal<T | undefined> = this.#value;
  readonly error: ReadonlySignal<unknown> = this.#error;
  #descriptor: D;
  #pending: Promise<T> | undefined;
  #closing: Promise<boolean> | undefined;
  #attempt: Lifetime | undefined;
  get descriptor(): D { return this.#descriptor; }
  constructor(descriptor: D, readonly options: KeyedSessionsOptions<D, T>) {
    this.#descriptor = descriptor;
    this.#rootScope = new PageScope(options.parentScope);
    const parent = options.activity ?? this.#rootScope.activity;
    this.activity = this.lifetime.own(new SessionActivity({ ...(parent ? { parent } : {}), inactive: descriptor.inactive ?? "pause", active: false }));
    this.lifetime.defer(() => {
      this.#status.value = "disposed"; this.#value.value = undefined; this.#attempt?.dispose();
    });
  }
  update(descriptor: D): void {
    const previous = this.#descriptor;
    if (this.#value.peek()) this.options.update?.(this.#value.peek()!, previous, descriptor);
    this.#descriptor = descriptor;
  }
  activate(active: boolean): void {
    this.activity.setActive(active); this.#value.peek()?.setActive?.(active);
    if (active) void this.ensure().catch(() => {});
  }
  ensure(): Promise<T> {
    if (this.lifetime.disposed) return Promise.reject(new Error("Session is disposed"));
    if (this.#pending) return this.#pending;
    if (this.#value.peek()) return Promise.resolve(this.#value.peek()!);
    const attempt = this.#attempt = new Lifetime();
    this.#status.value = "loading"; this.#error.value = undefined;
    const initial = this.#descriptor;
    const diagnostics = diagnoseMount(this.#rootScope.ctx, initial.key, attempt);
    const activity = attempt.own(new SessionActivity({
      parent: this.activity, inactive: initial.inactive ?? "pause", active: this.activity.active.peek(),
    }));
    attempt.defer(this.activity.active.subscribe(active => activity.setActive(active)));
    const scope = this.#attemptScope = new PageScope(this.#rootScope, { lifetime: attempt, activity });
    const runFactory = <T>(factory: () => T): T => {
      attempt.signal.throwIfAborted();
      return diagnostics ? diagnostics(factory) : factory();
    };
    const pending = Promise.resolve().then(() => {
      return runFactory(() => this.options.create(initial, {
        lifetime: attempt, scope, activity, data: scope.ctx?.ownedBy(attempt, activity.running),
        effect: run => {
          attempt.signal.throwIfAborted();
          const stop = effect(run);
          attempt.defer(stop);
          return stop;
        },
        runFactory,
      }));
    }).then(resource => {
      attempt.defer(() => resource.dispose?.());
      attempt.signal.throwIfAborted();
      this.options.update?.(resource, initial, this.#descriptor);
      resource.setActive?.(this.activity.active.peek());
      this.#value.value = resource; this.#status.value = "ready"; return resource;
    }).catch(error => {
      if (!this.lifetime.disposed) { this.#error.value = error; this.#status.value = "error"; }
      else if (error !== attempt.signal.reason && !(error instanceof Error && error.name === "AbortError")) {
        reportCleanup(this.options.onError, error, initial.key);
      }
      try { attempt.dispose(); }
      catch (failure) { reportCleanup(this.options.onError, failure, initial.key); }
      throw error;
    }).finally(() => { this.#pending = undefined; });
    this.#pending = pending; return pending;
  }
  requestClose(): Promise<boolean> {
    if (this.#closing) return this.#closing;
    const pending = Promise.resolve().then(async () => {
      if (this.lifetime.disposed) return false;
      // A started factory must finish before its resource's guard can be consulted.
      const resource = this.#pending ? await this.#pending : this.#value.peek();
      const accepted = await resource?.canClose?.(this.lifetime.signal) ?? true;
      return accepted && !this.lifetime.disposed;
    }).finally(() => { this.#closing = undefined; });
    this.#closing = pending; return pending;
  }
  canEvict(): boolean {
    if (this.#closing) return false;
    const resource = this.#value.peek();
    return resource ? resource.canEvict?.() ?? !resource.canClose : true;
  }
  dispose(): void {
    try { this.lifetime.dispose(); }
    catch (error) { reportCleanup(this.options.onError, error, this.#descriptor.key); }
  }
}
