"use client";

import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Button } from "./button";

/** Diálogo modal de confirmação. `trigger` recebe a função que o abre. */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  tone,
  onConfirm,
  trigger,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  tone?: "danger";
  onConfirm: () => void;
  trigger: (open: (event?: MouseEvent<HTMLElement>) => void) => ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [triggerElement, setTriggerElement] = useState<HTMLElement | null>(null);
  const id = useId();
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (opened && dialog && !dialog.open) dialog.showModal();
  }, [opened]);

  return (
    <>
      {trigger((event) => {
        setTriggerElement(event?.currentTarget ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null));
        setOpened(true);
      })}
      <dialog
        aria-describedby={`${id}-description`}
        aria-labelledby={`${id}-title`}
        className="app-dialog"
        onClose={() => {
          setOpened(false);
          if (triggerElement?.isConnected) triggerElement.focus({ preventScroll: true });
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current) dialogRef.current.close();
        }}
        ref={dialogRef}
      >
        <div className="grid gap-4 p-5">
          <h2 className="text-lg font-bold" id={`${id}-title`}>{title}</h2>
          <p className="text-base text-[var(--muted)]" id={`${id}-description`}>{description}</p>
          <div className="grid gap-2 sm:flex sm:justify-end">
            <Button autoFocus onClick={() => dialogRef.current?.close()} type="button" variant="secondary">Cancelar</Button>
            <Button
              onClick={() => {
                dialogRef.current?.close();
                onConfirm();
              }}
              type="button"
              variant={tone === "danger" ? "danger" : "primary"}
            >
              {confirmLabel}
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
