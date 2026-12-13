"use client";

import { createElement, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { html, type TemplateResult } from "lit-html";
import { directive, Directive, type PartInfo, PartType } from "lit-html/directive.js";

type Target = { key: string; node: HTMLElement; content: ReactNode; registry: PortalRegistry };
const tag = "aster-react-content";
const empty: readonly Target[] = [];
let nextKey = 0;

class PortalRegistry {
  readonly #listeners = new Set<() => void>();
  readonly #targets = new Map<HTMLElement, Target>();
  #snapshot = empty;
  #queued = false;

  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => { this.#listeners.delete(listener); };
  };

  readonly snapshot = () => this.#snapshot;

  set(target: Target) {
    if (this.#targets.get(target.node) === target) return;
    this.#targets.set(target.node, target);
    this.#publish();
  }

  remove(node: HTMLElement) {
    if (this.#targets.delete(node)) this.#publish();
  }

  #publish() {
    if (this.#queued) return;
    this.#queued = true;
    queueMicrotask(() => {
      this.#queued = false;
      this.#snapshot = [...this.#targets.values()];
      for (const listener of this.#listeners) listener();
    });
  }
}

interface ContentElement extends HTMLElement { target?: Target }

function createTarget(): ContentElement {
  if (!customElements.get(tag)) {
    customElements.define(tag, class extends HTMLElement implements ContentElement {
      target?: Target;
      connectedCallback() { if (this.target) this.target.registry.set(this.target); }
      disconnectedCallback() { this.target?.registry.remove(this); }
    });
  }
  return document.createElement(tag) as ContentElement;
}

const target = directive(class extends Directive {
  readonly #key = String(++nextKey);
  #node: ContentElement | undefined;

  constructor(part: PartInfo) {
    super(part);
    if (part.type !== PartType.CHILD) throw new Error("React content requires a child slot.");
  }

  render(registry: PortalRegistry, content: ReactNode) {
    const node = this.#node ??= createTarget();
    const previous = node.target;
    if (previous?.registry === registry && Object.is(previous.content, content)) return node;
    if (previous?.registry !== registry) previous?.registry.remove(node);
    node.target = { key: this.#key, registry, content, node };
    if (node.isConnected) registry.set(node.target);
    return node;
  }
});

function Portals({ registry }: { registry: PortalRegistry }) {
  const targets = useSyncExternalStore(registry.subscribe, registry.snapshot, () => empty);
  return targets.map(({ key, node, content }) => createPortal(content, node, key));
}

/** Render React content into Aster's public cell, toolbar and detail View slots. */
export function useAsterContent(): { view(content: ReactNode): TemplateResult; portals: ReactNode } {
  return useMemo(() => {
    const registry = new PortalRegistry();
    return {
      view: content => html`${target(registry, content)}`,
      portals: createElement(Portals, { registry }),
    };
  }, []);
}
