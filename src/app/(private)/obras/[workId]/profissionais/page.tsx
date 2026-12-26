import { notFound } from "next/navigation";
import { Badge, Disclosure, EmptyState, LoadError, NumericText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { centsToInput, formatBRL } from "@/lib/format";
import { listCounterparties } from "@/modules/expenses/service";
import { AgreementForm } from "@/modules/professionals/agreement-form";
import { EditAgreement } from "@/modules/professionals/edit-agreement";
import { DeleteAgreement } from "@/modules/professionals/delete-agreement";
import { listProfessionals } from "@/modules/professionals/service";
import { loadWorkData } from "@/modules/works/queries";

const KINDS: Record<string, string> = { diaria: "Diária", empreitada: "Empreitada" };

export const metadata = { title: "Profissionais" };

export default async function ProfessionalsPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const { work, role, data: [result, counterparties] } = await loadWorkData(workId, (db) =>
    Promise.all([listProfessionals(db, workId), listCounterparties(db, workId)]),
  );
  if (role === "launcher") notFound();
  const canEdit = role === "owner" && work.status === "active";
  const rows = result.ok ? result.data : [];

  return (
    <div className="grid gap-6">
      <div>
        <p className="ui-page-eyebrow">{work.name}</p>
        <h1 className="ui-page-title">Profissionais</h1>
        <p className="ui-page-description">Saldo é o combinado menos o que já foi lançado.</p>
      </div>
      {canEdit ? (
        <div className="max-w-xl">
          <Disclosure open={result.ok && rows.length === 0} title="Combinar valor">
            <AgreementForm
              names={[...new Set([...counterparties, ...rows.filter((r) => r.agreement).map((r) => r.name)])].sort((a, b) => a.localeCompare(b, "pt-BR"))}
              workId={work.id}
            />
          </Disclosure>
        </div>
      ) : null}
      {!result.ok ? (
        <LoadError>Não foi possível carregar os profissionais.</LoadError>
      ) : rows.length === 0 ? (
        <EmptyState
          description={canEdit ? "Lance despesas em uma categoria de mão de obra ou combine um valor acima." : "Ainda não há despesas de mão de obra nesta obra."}
          title="Nenhum profissional ainda"
        />
      ) : (
        <Table caption="Profissionais e mão de obra" className="data-table-stack">
          <TableHead>
            <TableRow>
              <TableHeader>Profissional</TableHeader>
              <TableHeader numeric>Pago</TableHeader>
              <TableHeader numeric>A pagar</TableHeader>
              <TableHeader numeric>Total</TableHeader>
              <TableHeader numeric>Combinado</TableHeader>
              <TableHeader numeric>Saldo</TableHeader>
              {canEdit ? <><TableHeader>Editar</TableHeader><TableHeader>Ações</TableHeader></> : null}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.key}>
                <TableCell label="Profissional">
                  <span className="category-name">
                    {row.name}
                    {row.agreement ? <Badge variant="outline">{KINDS[row.agreement.kind] ?? row.agreement.kind}</Badge> : null}
                  </span>
                </TableCell>
                <TableCell label="Pago" numeric>{formatBRL(row.paidCents)}</TableCell>
                <TableCell label="A pagar" numeric>{formatBRL(row.dueCents)}</TableCell>
                <TableCell label="Total" numeric>{formatBRL(row.totalCents)}</TableCell>
                <TableCell data-empty={!row.agreement || undefined} label="Combinado" numeric>{row.agreement ? formatBRL(row.agreement.agreedCents) : "—"}</TableCell>
                <TableCell data-empty={row.balanceCents === null || undefined} label="Saldo" numeric>
                  {row.balanceCents === null ? (
                    "—"
                  ) : (
                    <NumericText className={row.balanceCents < 0 ? "text-[var(--danger-text)]" : undefined}>{formatBRL(row.balanceCents)}</NumericText>
                  )}
                </TableCell>
                {canEdit ? (
                  <TableCell className="table-edit" data-empty={!row.agreement || undefined} wide>
                    {row.agreement ? (
                      <EditAgreement agreement={{ id: row.agreement.id, name: row.name, kind: row.agreement.kind, agreed: centsToInput(row.agreement.agreedCents) }} workId={work.id} />
                    ) : "—"}
                  </TableCell>
                ) : null}
                {canEdit ? (
                  <TableCell data-actions label="Ações">
                    {row.agreement ? <DeleteAgreement id={row.agreement.id} name={row.name} workId={work.id} /> : "—"}
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
