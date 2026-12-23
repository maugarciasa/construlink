import Link from "next/link";
import { Badge, Card, CardContent, Disclosure, NumericText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { formatBRL, formatDateBR } from "@/lib/format";
import { DeleteMeasurement } from "./delete-measurement";
import { MeasurementForm, ReleaseForm } from "./measurement-form";
import type { MeasurementGroup } from "./service";

const KINDS: Record<string, string> = { diaria: "Diária", empreitada: "Empreitada" };

/** Server Component: uma seção por combinado, com as medições e as ações do dono. */
export function MeasurementList({ workId, groups, laborCategories, today, canEdit }: {
  workId: string;
  groups: MeasurementGroup[];
  laborCategories: { id: string; name: string }[];
  today: string;
  canEdit: boolean;
}) {
  return (
    <ul className="grid gap-4">
      {groups.map((group) => {
        const last = group.rows.at(-1);
        const lastPct = last?.percentCumulative ?? 0;
        return (
          <li key={group.agreementId}>
            <Card>
              <CardContent>
                <div className="grid gap-1.5">
                  <h2 className="ui-card-title break-words">{group.name}</h2>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-[var(--muted)]">
                    <Badge variant="outline">{KINDS[group.kind] ?? group.kind}</Badge>
                    <span>Combinado: <NumericText>{formatBRL(group.agreedCents)}</NumericText></span>
                    <span>Liberado: <NumericText>{group.releasedPct}%</NumericText></span>
                  </div>
                </div>
                {group.rows.length === 0 ? (
                  <p className="mt-3 text-sm text-[var(--muted)]">Nenhuma medição ainda.</p>
                ) : (
                  <div className="mt-3">
                    <Table caption={`Medições de ${group.name}`} className="data-table-stack">
                      <TableHead>
                        <TableRow>
                          <TableHeader>Data</TableHeader>
                          <TableHeader numeric>Acumulado</TableHeader>
                          <TableHeader numeric>Valor da etapa</TableHeader>
                          <TableHeader>Pagamento</TableHeader>
                          {canEdit ? <TableHeader>Ações</TableHeader> : null}
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {group.rows.map((row) => {
                          const label = `${row.percentCumulative}% de ${group.name}`;
                          return (
                            <TableRow key={row.id}>
                              <TableCell label="Data">
                                {formatDateBR(row.measuredOn)}
                                {row.note ? <span className="block text-sm text-[var(--muted)] break-words">{row.note}</span> : null}
                              </TableCell>
                              <TableCell label="Acumulado" numeric>{row.percentCumulative}%</TableCell>
                              <TableCell label="Valor da etapa" numeric>{formatBRL(row.amountCents)}</TableCell>
                              <TableCell label="Pagamento" wide={canEdit && !row.releasedAt}>
                                {row.releasedAt ? (
                                  row.expenseId ? (
                                    <Link href={`/obras/${workId}/despesas/${row.expenseId}`}>
                                      <Badge variant="success">Liberada · despesa</Badge>
                                    </Link>
                                  ) : (
                                    <Badge variant="warning">Liberada · despesa excluída</Badge>
                                  )
                                ) : canEdit && laborCategories.length > 0 ? (
                                  <Disclosure title="Liberar pagamento" variant="inline">
                                    <ReleaseForm categories={laborCategories} label={label} measurementId={row.id} today={today} workId={workId} />
                                  </Disclosure>
                                ) : (
                                  <Badge variant="outline">A liberar</Badge>
                                )}
                              </TableCell>
                              {canEdit ? (
                                <TableCell data-actions label="Ações">
                                  {row === last && !row.releasedAt ? <DeleteMeasurement id={row.id} label={label} workId={workId} /> : "—"}
                                </TableCell>
                              ) : null}
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
                {canEdit && lastPct < 100 ? (
                  <div className="mt-4 max-w-xl">
                    <Disclosure open={group.rows.length === 0} title="Registrar medição" variant="inline">
                      <MeasurementForm agreementId={group.agreementId} lastPct={lastPct} name={group.name} today={today} workId={workId} />
                    </Disclosure>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
