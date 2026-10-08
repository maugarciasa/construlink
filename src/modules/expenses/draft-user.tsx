"use client";

import { createContext, useContext } from "react";

const DraftUserContext = createContext<string | null>(null);

/** Quem é o usuário logado, para amarrar os rascunhos do aparelho a ele. */
export function DraftUserProvider({ userId, children }: { userId: string; children: React.ReactNode }) {
  return <DraftUserContext value={userId}>{children}</DraftUserContext>;
}

export const useDraftUser = () => useContext(DraftUserContext);
