import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAnonClient } from "@/lib/supabase/anon";
import { PublicSummaryView } from "@/modules/transparency/public-summary-view";
import { loadPublicSummary } from "@/modules/transparency/service";

export const dynamic = "force-dynamic";

// Título genérico: o nome da obra não vai para a aba, histórico nem pré-visualização.
export const metadata: Metadata = {
  title: "Acompanhamento da obra",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PublicSummaryPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // null cobre token malformado, inexistente, desligado e vencido: todos caem no mesmo 404.
  const summary = await loadPublicSummary(createAnonClient(), token);
  if (!summary) notFound();
  return (
    <main className="mx-auto grid max-w-3xl gap-6 px-4 py-8" id="main-content">
      <PublicSummaryView summary={summary} />
    </main>
  );
}
