"use client";

import { createElement, useImperativeHandle, useLayoutEffect, useRef, type AriaAttributes, type HTMLAttributes, type Ref } from "react";
import { batch } from "@preact/signals-core";

type HostAttributes = AriaAttributes
  & Pick<HTMLAttributes<HTMLElement>, "id" | "className" | "title" | "tabIndex" | "role" | "lang" | "dir">;

type EventHandlers<E, Events> = { [Name in keyof Events]?: (event: Events[Name], element: E) => void };
type OptionalKeys<E, Keys extends keyof E> = { [Key in Keys]: undefined extends E[Key] ? Key : never }[Keys];

export type ElementProps<E, Keys extends keyof E, Events> = { [Key in Keys]?: E[Key] | undefined } & {
  readonly host?: HostAttributes;
  readonly events?: EventHandlers<E, Events>;
  readonly ref?: Ref<E>;
};

/** Register browser controls before mounting JSX bindings. */
export async function registerAsterElements(): Promise<void> {
  await import("@getaster/elements");
}

/** Bind documented JavaScript properties and native events to one custom element. */
export function bindElement<E extends HTMLElement, Keys extends keyof E & string, Events extends object>(
  tag: string, keys: readonly Keys[], eventNames: readonly (keyof Events & string)[],
  clearTogether: readonly OptionalKeys<E, Keys>[] = [],
) {
  return function Binding(props: ElementProps<E, Keys, Events>) {
    const element = useRef<E>(null);
    const handlers = useRef(props.events);
    const applied = useRef(new Map<Keys, { initial: E[Keys]; input: E[Keys]; written: E[Keys] }>());

    useLayoutEffect(() => {
      const node = element.current!;
      if (!customElements.get(tag)) throw new Error(`Register Aster elements before mounting <${tag}>.`);
      const listeners = new AbortController();
      for (const name of eventNames) {
        node.addEventListener(name, event => handlers.current?.[name]?.(event as Events[typeof name], node),
          { signal: listeners.signal });
      }
      return () => listeners.abort();
    }, []);

    useLayoutEffect(() => {
      const node = element.current!;
      handlers.current = props.events;
      batch(() => {
        // Collection and selection have synchronous compatibility checks.
        // Release the previous borrowed pair before applying either member.
        if (clearTogether.some(key => !Object.is(applied.current.get(key)?.input, props[key]))) {
          for (const key of clearTogether) {
            if (applied.current.delete(key)) node[key] = undefined as E[typeof key];
          }
        }
        for (const key of keys) {
          const before = applied.current.get(key);
          const value = props[key] as E[Keys] | undefined;
          if (value === undefined) {
            if (before) {
              if (Object.is(node[key], before.written)) node[key] = before.initial;
              applied.current.delete(key);
            }
            continue;
          }
          if (before && Object.is(before.input, value)) continue;
          const initial = before ? before.initial : node[key];
          node[key] = value;
          applied.current.set(key, { initial, input: value, written: node[key] });
        }
      });
    });
    useImperativeHandle(props.ref, () => element.current!, []);

    return createElement(tag, { ...props.host, ref: element });
  };
}
