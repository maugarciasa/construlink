import { useState } from "react";

/** Vira verdadeiro quando `cond` fica verdadeira e nunca volta a falso: `<details open>` não pode fechar sozinho enquanto a pessoa digita. */
export function useStickyOpen(cond: boolean): boolean {
  const [sticky, setSticky] = useState(cond);
  if (cond && !sticky) setSticky(true);
  return sticky || cond;
}
