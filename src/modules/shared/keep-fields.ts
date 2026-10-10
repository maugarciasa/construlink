import { startTransition, useState, type FormEvent } from "react";

/**
 * onSubmit for a `<form action={dispatch}>` driven by useActionState.
 * React 19 resets uncontrolled fields after every form action, even when the action returns an
 * error, so the user would retype everything. Dispatching inside our own transition from onSubmit
 * skips that reset; `action` stays on the form as the no-JS fallback. Forms that must clear on
 * success keep doing it with a `key` that changes on success.
 */
export function keepFieldsOnSubmit(dispatch: (formData: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    startTransition(() => dispatch(formData));
  };
}

/**
 * Form `key` that changes only on each success, so the form clears after a save but an error
 * that follows a save does not remount it (a key derived from the latest state would).
 */
export function useSuccessKey(state: { success?: string }) {
  const [seen, setSeen] = useState({ state, count: 0 });
  // adjusting state during render: https://react.dev/learn/you-might-not-need-an-effect
  if (seen.state !== state) setSeen({ state, count: seen.count + (state.success ? 1 : 0) });
  return seen.count;
}
