import { useState, type SyntheticEvent } from "react";

/**
 * Controla `<details>`: começa conforme `trigger`, abre automaticamente quando `trigger` passa a verdadeiro,
 * permite que o usuário feche manualmente via `onToggle` e acompanha um `resetKey` para novo lançamento.
 */
export function useStickyOpen(trigger: boolean, resetKey = 0) {
  const [state, setState] = useState({ open: trigger, prevTrigger: trigger, resetKey });

  if (state.resetKey !== resetKey) {
    setState({ open: trigger, prevTrigger: trigger, resetKey });
  } else if (trigger && !state.prevTrigger) {
    setState({ open: true, prevTrigger: true, resetKey });
  } else if (!trigger && state.prevTrigger) {
    setState((current) => ({ ...current, prevTrigger: false }));
  }

  function onToggle(event: SyntheticEvent<HTMLDetailsElement>) {
    const nextOpen = event.currentTarget.open;
    setState((current) => (current.open === nextOpen ? current : { ...current, open: nextOpen }));
  }

  return { open: state.open, onToggle };
}
