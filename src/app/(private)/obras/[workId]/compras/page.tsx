import { randomUUID } from "node:crypto";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PurchasingPanel } from "@/modules/purchasing/purchasing-panel";
import { fetchPurchasingWorkspace } from "@/modules/purchasing/workspace";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ workId: string }>;
  searchParams: Promise<{ revisar?: string | string[] }>;
};

function civilToday(timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (key: string) => parts.find((item) => item.type === key)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function LoadFailure() {
  return <section aria-labelledby="purchasing-error-title" className="mx-auto grid w-full max-w-4xl gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6" role="alert">
    <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--warning)]">Compras indisponíveis</p>
    <h1 className="text-xl font-semibold" id="purchasing-error-title">Não foi possível carregar as cotações e pedidos</h1>
    <p className="text-sm text-[var(--muted)]">Atualize a página. Se o problema continuar, confirme se a migration de compras foi aplicada.</p>
  </section>;
}

export default async function PurchasingPage({ params, searchParams }: PageProps) {
  const [{ workId }, query] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(workId).success) notFound();

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/entrar");

  const { data: work, error: workError } = await supabase.from("works")
    .select("id,timezone")
    .eq("id", workId)
    .maybeSingle();
  if (workError || !work) notFound();

  let workspace;
  try {
    workspace = await fetchPurchasingWorkspace(supabase, work.id);
  } catch {
    return <LoadFailure />;
  }

  const idempotencyKeys = {
    quote: randomUUID(),
    quoteDecisions: Object.fromEntries(workspace.quotes
      .filter((quote) => quote.decision === null)
      .map((quote) => [quote.id, { confirm: randomUUID(), reject: randomUUID() }])),
    orders: Object.fromEntries(workspace.orders
      .filter((order) => order.remainingItemCount > 0)
      .map((order) => [order.id, { delivery: randomUUID(), cancel: randomUUID() }])),
  };

  return <PurchasingPanel
    key={workId}
    idempotencyKeys={idempotencyKeys}
    revisionQuoteId={Array.isArray(query.revisar) ? query.revisar[0] : query.revisar}
    today={civilToday(work.timezone)}
    workId={work.id}
    workspace={workspace}
  />;
}
