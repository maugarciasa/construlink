"use client";

import { useState } from "react";

export function useCommandKey(initial: string, next: string | undefined): string {
  const [current, setCurrent] = useState(initial);
  if (next !== undefined && next !== current) {
    setCurrent(next);
    return next;
  }
  return current;
}
