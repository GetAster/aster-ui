"use client";

import { createElement, useLayoutEffect, useRef } from "react";
import type { Composite } from "@getaster/elements";

export interface CompositeHostProps {
  /** A fresh composite for each mount. Memoize the create callback. */
  readonly create: () => Pick<Composite, "mount" | "dispose">;
  readonly className?: string;
}

/** Mount an Aster workspace into a React-owned node. */
export function CompositeHost({ create, className }: CompositeHostProps) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const composite = create();
    try {
      composite.mount(host.current!);
    } catch (error) {
      composite.dispose();
      throw error;
    }
    return () => composite.dispose();
  }, [create]);
  return createElement("div", { className, ref: host });
}
