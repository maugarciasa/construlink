import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatCents, formatCivilDate } from "@/modules/dashboard/format";
import { fetchFinancialAccounts } from "@/modules/finance/activity";
import { formatUnitPrice } from "@/modules/budget/format";
import { measurementCents } from "@/modules/professionals/domain";
import {
  ContractEditor,
  MeasurementApprovalForm,
  MeasurementCancellationForm,
  MeasurementEditor,
  ProfessionalAdvanceForm,
  ProfessionalCreditForm,
} from "@/modules/professionals/forms";
import { fetchProfessionalOverview, parseProfessionalPageLimit, PROFESSIONAL_PAGE_LIMITS } from "@/modules/professionals/queries";
import "@/modules/professionals/professionals.css";

type PageProps = { params: Promise<{ workId: string }>; searchParams: Promise<{ limite?: string }> };

function civilToday(timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (key: string) => parts.find((item) => item.type === key)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function remainingScopeCents(contract: Awaited<ReturnType<typeof fetchProfessionalOverview>>["contracts"][number]) {
  return contract.lines.reduce((sum, line) => {
    if (line.remainingQuantity.startsWith("-")
        || (BigInt(line.remainingQuantity.split(".")[0] ?? "0") <= BigInt(0)
            && !/[1-9]/.test(line.remainingQuantity.split(".")[1] ?? ""))) return sum;
    return sum + BigInt(measurementCents(line.remainingQuantity, line.unitPrice));
  }, BigInt(0)).toString();
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="professional-empty">{children}</div>;
}

export default async function ProfessionalsPage({ params, searchParams }: PageProps) {
  const { workId } = await params;
  const limit = parseProfessionalPageLimit((await searchParams).limite);
  const nextLimit = PROFESSIONAL_PAGE_LIMITS.find((value) => value > limit);
  const supabase = await createSupabaseServerClient();
  const { data: work, error: workError } = await supabase.from("works").select("id,name,timezone").eq("id", workId).maybeSingle();
  if (workError || !work) notFound();
  const [overviewResult, scopeResult, counterpartiesResult, accountsResult] = await Promise.all([
    fetchProfessionalOverview(supabase, workId, limit).then((data) => ({ data, error: null })).catch((error: unknown) => ({ data: null, error })),
    supabase.from("scope_items").select("id,name,unit").eq("work_id", workId).is("archived_at", null).order("name"),
    supabase.from("counterparties").select("id,name").eq("work_id", workId).is("archived_at", null).order("name"),
    fetchFinancialAccounts(supabase, workId).then((data) => ({ data, error: null })).catch((error: unknown) => ({ data: [], error })),
  ]);
  if (scopeResult.error || counterpartiesResult.error) {
    return <section className="professional-page" role="alert"><h1>Profissionais indisponíveis</h1><p>Não foi possível carregar os itens da obra. Nenhum lançamento foi alterado.</p></section>;
  }
  if (overviewResult.error || !overviewResult.data) {
    return <section className="professional-page" role="alert"><h1>Profissionais indisponíveis</h1><p>Não foi possível consultar contratos e medições com segurança.</p></section>;
  }

  const overview = overviewResult.data;
  const today = civilToday(work.timezone);
  const scopeItems = scopeResult.data ?? [];
  const counterparties = counterpartiesResult.data ?? [];
  const accounts = accountsResult.data.map((account) => ({ id: account.id, name: account.name, balanceCents: account.balanceCents }));

  return <main className="professional-page">
    <nav aria-label="Navegação da obra" className="professional-breadcrumb"><Link href={`/obras/${workId}`}>{work.name}</Link><span aria-hidden="true">/</span><span aria-current="page">Profissionais</span></nav>
    <header className="professional-header">
      <div><p className="professional-eyebrow">Acompanhamento de mão de obra</p><h1>Profissionais</h1><p>Contratos versionados, produção aprovada e adiantamentos ligados ao financeiro da obra.</p></div>
      <Link className="ui-button ui-button-secondary" href={`/obras/${workId}/financeiro`}>Abrir financeiro</Link>
    </header>

    <section className="professional-panel" aria-labelledby="new-professional-title">
      <div><p className="professional-eyebrow">Cadastro e contrato inicial</p><h2 id="new-professional-title">Adicionar profissional</h2>
        <p className="professional-help">Informe valores e condições reais. Cada aprovação usará o livro financeiro existente.</p></div>
      {scopeItems.length ? <ContractEditor workId={workId} today={today} scopeItems={scopeItems} counterparties={counterparties} />
        : <Empty>Cadastre primeiro um item de escopo no orçamento para vincular o contrato à categoria, etapa ou ambiente correto.</Empty>}
    </section>

    <section aria-labelledby="contracts-title" className="professional-section">
      <div><p className="professional-eyebrow">Contratos e produção</p><h2 id="contracts-title">Contratos ativos e histórico</h2></div>
      {overview.contracts.length === 0 ? <Empty>Cadastre o primeiro profissional para acompanhar escopo, medições, vencimentos e adiantamentos.</Empty> : null}
      {overview.contracts.map((contract) => {
        const measurements = overview.measurements.filter((item) => item.contractId === contract.id);
        const advances = overview.advances.filter((item) => item.contractId === contract.id);
        const credits = overview.credits.filter((item) => item.contractId === contract.id);
        const approvedMeasurementIds = new Set(measurements.filter((item) => item.status === "approved").map((item) => item.id));
        const payables = overview.payables.filter((item) => item.contractId === contract.id && approvedMeasurementIds.has(item.measurementId));
        const { totals } = contract;
        const acceptedCents = totals.acceptedCents;
        const paidInstallments = totals.settledCents;
        const openCents = totals.openCents;
        const advanceCents = totals.advanceNetCents;
        const availableCredit = totals.availableCreditCents;
        const hiddenMeasurements = totals.measurements - measurements.length;
        const hiddenAdvances = totals.advances - advances.length;
        const hiddenPayables = totals.payables - overview.payables.filter((item) => item.contractId === contract.id).length;
        const showMore = nextLimit && (hiddenMeasurements > 0 || hiddenAdvances > 0 || hiddenPayables > 0)
          ? <Link className="professional-text-link" href={`/obras/${workId}/profissionais?limite=${nextLimit}`}>Mostrar mais registros (até {nextLimit} por contrato)</Link>
          : null;
        const remainingCents = remainingScopeCents(contract);
        const currentLines = contract.lines;
        return <article className="professional-contract" key={contract.id}>
          <header className="professional-contract-header">
            <div><p className="professional-eyebrow">{contract.specialty} · Versão {contract.currentVersionNumber}</p><h3>{contract.professionalName}</h3>
              <p>{contract.validUntil ? `Vigência ${formatCivilDate(contract.validFrom!)} a ${formatCivilDate(contract.validUntil)}` : `Vigência desde ${formatCivilDate(contract.validFrom!)}`}</p></div>
            <Link className="professional-text-link" href={`/obras/${workId}/financeiro?visao=contas&counterpartyId=${contract.counterpartyId}`}>Consultar contas</Link>
          </header>
          <div className="professional-metrics">
            <div><span>Valor contratado nesta versão</span><strong>{formatCents(contract.contractedCents)}</strong></div>
            <div><span>Custo aceito</span><strong>{formatCents(acceptedCents)}</strong></div>
            <div><span>Saldo de escopo</span><strong>{formatCents(remainingCents)}</strong></div>
            <div><span>Em aberto a pagar</span><strong>{formatCents(openCents)}</strong></div>
            <div><span>Parcelas liquidadas</span><strong>{formatCents(paidInstallments)}</strong></div>
            <div><span>Adiantado em caixa</span><strong>{formatCents(advanceCents)}</strong></div>
            <div><span>Crédito disponível</span><strong>{formatCents(availableCredit)}</strong></div>
          </div>
          <details className="professional-details"><summary>Escopo e condições da versão {contract.currentVersionNumber}</summary>
            <p className="professional-terms">{contract.paymentTerms}. {contract.reason}</p>
            <div className="professional-scope-list">{currentLines.map((line) => <div className="professional-scope-row" key={line.id}>
              <span><strong>{line.scopeName}</strong><small>{line.pricingMode === "daily" ? "Diária" : line.pricingMode === "fixed" ? "Valor fixo" : "Unidade"} · {line.producedQuantity} de {line.quantity} {line.unit}</small></span>
              <strong>{formatCents(line.amountCents)}</strong>
            </div>)}</div>
          </details>
          {contract.versions.length > 1 ? <details className="professional-details"><summary>Histórico de versões ({contract.versions.length - 1})</summary>
            <div className="professional-scope-list">{contract.versions.filter((version) => version.versionNumber !== contract.currentVersionNumber).map((version) => <section className="professional-version-history" key={version.versionNumber}>
              <header><strong>Versão {version.versionNumber}</strong><strong>{formatCents(version.contractedCents)}</strong></header>
              <p>{version.reason} · {version.paymentTerms}</p>
              <small>{version.validUntil ? `Vigência ${formatCivilDate(version.validFrom)} a ${formatCivilDate(version.validUntil)}` : `Vigência desde ${formatCivilDate(version.validFrom)}`}</small>
              {version.lines.map((line) => <div className="professional-scope-row" key={line.scopeItemId}>
                <span><strong>{line.scopeName}</strong><small>{line.pricingMode === "daily" ? "Diárias" : line.pricingMode === "fixed" ? "Valor fixo" : "Por unidade"} · {line.quantity} {line.unit} × {formatUnitPrice(line.unitPrice)}</small></span>
                <strong>{formatCents(line.amountCents)}</strong>
              </div>)}
            </section>)}</div>
          </details> : null}
          {scopeItems.length ? <details className="professional-details"><summary>Criar aditivo, versão {contract.currentVersionNumber + 1}</summary>
            <p className="professional-help">A versão anterior e suas linhas ficam preservadas. Linhas com produção aprovada não podem ser removidas nem reduzidas abaixo do produzido.</p>
            <ContractEditor key={`${contract.id}-${contract.currentVersionNumber}`} workId={workId} today={today} scopeItems={scopeItems} counterparties={counterparties} contract={contract} />
          </details> : null}
          <details className="professional-details" open={measurements.some((item) => item.status === "draft")}>
            <summary>Medições, diárias e pagamentos</summary>
            {currentLines.length ? <div className="professional-subpanel"><h4>Nova medição</h4><MeasurementEditor workId={workId} contractId={contract.id} today={today} lines={currentLines} validFrom={contract.validFrom ?? undefined} validUntil={contract.validUntil ?? undefined} /></div> : null}
            {advances.length || accounts.length ? <div className="professional-subpanel"><h4>Adiantamento</h4><p className="professional-help">Sai da conta informada e vira crédito do mesmo profissional. Não é custo reconhecido.</p>
              <ProfessionalAdvanceForm key={`${workId}:${contract.id}:advance`} workId={workId} contractId={contract.id} today={today} accounts={accounts} idempotencyKey={randomUUID()} /></div> : null}
            <ProfessionalCreditForm key={`${workId}:${contract.id}:credit`} workId={workId} contractId={contract.id} today={today} credits={credits} payables={payables} idempotencyKey={randomUUID()} />
            {measurements.length ? <div className="professional-measurement-list"><h4>Histórico de medições</h4>
              {measurements.map((measurement) => <article className="professional-measurement" key={measurement.id}>
                <header><div><span className={`professional-status professional-status-${measurement.status}`}>{measurement.status === "draft" ? "Rascunho" : measurement.status === "approved" ? "Aprovada" : "Cancelada"}</span>
                  <strong>{formatCivilDate(measurement.measuredOn)}</strong><small>{measurement.lines?.map((line) => `${line.scopeName}: ${line.quantity} ${line.unit}`).join(" · ")}</small></div>
                  <strong>{measurement.amountCents ? formatCents(measurement.amountCents) : "Ainda sem custo"}</strong></header>
                {measurement.status === "draft" ? <>
                  <details className="professional-details"><summary>Editar rascunho · revisão {measurement.revision}</summary>
                    <MeasurementEditor workId={workId} contractId={contract.id} today={today} lines={currentLines} validFrom={contract.validFrom ?? undefined} validUntil={contract.validUntil ?? undefined} draft={{
                      id: measurement.id, revision: measurement.revision, measuredOn: measurement.measuredOn,
                      lines: (measurement.lines ?? []).map((line) => ({ contractLineId: line.contractLineId, quantity: line.quantity })),
                    }} />
                  </details>
                  <MeasurementApprovalForm key={`${workId}:${measurement.id}:approve`} workId={workId} measurement={measurement} today={today} idempotencyKey={randomUUID()} />
                </> : null}
                {measurement.status === "approved" ? <>
                  <p className="professional-help">Aprovada em {measurement.approvedAt ? formatCivilDate(measurement.approvedAt.slice(0,10)) : "data indisponível"} · vencimento {measurement.dueOn ? formatCivilDate(measurement.dueOn) : "não informado"}. Pagamentos parciais podem ser lançados na página financeira.</p>
                  <MeasurementCancellationForm key={`${workId}:${measurement.id}:cancel`} workId={workId} measurement={measurement} today={today} idempotencyKey={randomUUID()} />
                </> : null}
                {measurement.status === "cancelled" ? <p className="professional-help">Cancelada: {measurement.cancellationReason}. Ajuste financeiro ligado ao evento {measurement.cancellationEventId ? measurement.cancellationEventId.slice(0,8) : measurement.approvalEventId?.slice(0,8)}.</p> : null}
                {measurement.revisionHistory?.length ? <details className="professional-revisions"><summary>Revisões do rascunho ({measurement.revisionHistory.length})</summary>
                  <ol>{measurement.revisionHistory.map((revision) => <li key={revision.revision}>Revisão {revision.revision} · {formatCivilDate(revision.createdAt.slice(0,10))} · autor {revision.actorId.slice(0,8)}</li>)}</ol>
                </details> : null}
              </article>)}
              {hiddenMeasurements > 0 ? <p className="professional-help">Mostrando {measurements.length} de {totals.measurements} medições, as mais recentes primeiro.</p> : null}
            </div> : <Empty>Nenhuma medição registrada. Rascunhos ainda não criam custo nem obrigação.</Empty>}
            {payables.length ? <div className="professional-subpanel"><h4>Obrigações vinculadas</h4><div className="professional-payable-list">{payables.map((payable) => <div className="professional-payable" key={payable.installmentId}>
              <span>{formatCivilDate(payable.dueOn)} · parcela da medição <code>{payable.measurementId.slice(0,8)}</code></span>
              <span>Saldo {formatCents(payable.remainingCents)} · liquidado {formatCents(payable.settledCents)}</span>
            </div>)}</div>{hiddenPayables > 0 ? <p className="professional-help">Mostrando {overview.payables.filter((item) => item.contractId === contract.id).length} de {totals.payables} parcelas, as em aberto primeiro.</p> : null}<Link className="professional-text-link" href={`/obras/${workId}/financeiro?visao=contas&counterpartyId=${contract.counterpartyId}`}>Pagar ou consultar parcelas</Link></div> : null}
          </details>
          {advances.length ? <details className="professional-details"><summary>Histórico de adiantamentos ({totals.advances})</summary>
            <div className="professional-payable-list">{advances.map((advance) => <div className="professional-payable" key={advance.id}>
              <span>{formatCivilDate(advance.occurredOn)} · {advance.reason}</span><span>{formatCents(advance.amountCents)} · crédito disponível {formatCents(advance.availableCents)}</span>
            </div>)}</div>
            {hiddenAdvances > 0 ? <p className="professional-help">Mostrando {advances.length} de {totals.advances} adiantamentos.</p> : null}
          </details> : null}
          {showMore}
        </article>;
      })}
    </section>
  </main>;
}
