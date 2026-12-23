import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, CardContent, CardHeader, Disclosure, EmptyState, NumericText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { formatDateBR, todayISO } from "@/lib/format";
import { quantityText } from "@/modules/quotes/service";
import { shoppingList, stockLevel } from "@/modules/stock/balance";
import { listMoves, listStock, recentExpenseOptions } from "@/modules/stock/service";
import { CopyShoppingList, DeleteItem, ItemForm, MoveForm } from "@/modules/stock/stock-forms";
import { loadWorkData } from "@/modules/works/queries";
import styles from "@/modules/stock/stock-moves.module.css";

export const metadata = { title: "Estoque" };

const LEVEL_COLOR = { negative: "text-[var(--danger-text)]", low: "text-[var(--warning-text)]", ok: "" } as const;

export default async function StockPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const { work, role, data: [result, moves, expenses] } = await loadWorkData(workId, (db) =>
    Promise.all([listStock(db, workId), listMoves(db, workId), recentExpenseOptions(db, workId)]));
  if (role === "launcher") notFound();
  const canEdit = role === "owner" && work.status === "active";
  const items = result.ok ? result.data : [];
  const toBuy = shoppingList(items);
  const listText = toBuy.map((i) => `${i.name} — ${quantityText(i.toBuy)} ${i.unit}`).join("\n");
  const today = todayISO();

  return (
    <div className="grid gap-6">
      <div>
        <p className="ui-page-eyebrow">{work.name}</p>
        <h1 className="ui-page-title">Estoque</h1>
        <p className="ui-page-description">
          Material comprado e o que sobrou na obra. Registre as entradas e as saídas; o que ficar abaixo do mínimo vai para a lista de compras.
        </p>
      </div>
      {canEdit ? (
        <div className="max-w-xl">
          <Disclosure open={result.ok && items.length === 0} title="Novo item">
            <ItemForm workId={work.id} />
          </Disclosure>
        </div>
      ) : null}
      {canEdit && !expenses.ok ? <p className="field-error" role="alert">Não foi possível carregar as despesas para vincular. Recarregue a página.</p> : null}
      {!moves.ok ? <p className="field-error" role="alert">Não foi possível carregar as movimentações. Recarregue a página.</p> : null}
      {!result.ok ? (
        <p className="text-sm text-[var(--danger-text)]" role="alert">{result.error}</p>
      ) : items.length === 0 ? (
        <EmptyState
          description={canEdit ? "Cadastre os materiais da obra com a quantidade mínima de cada um." : "Ainda não há itens no estoque desta obra."}
          title="Nenhum item no estoque"
        />
      ) : (
        <>
          <Table caption="Saldo do estoque" className="data-table-stack">
            <TableHead>
              <TableRow>
                <TableHeader>Item</TableHeader>
                <TableHeader numeric>Saldo</TableHeader>
                <TableHeader numeric>Mínimo</TableHeader>
                {canEdit ? <TableHeader>Entrada ou saída</TableHeader> : null}
                {canEdit ? <TableHeader>Ações</TableHeader> : null}
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((item) => {
                const level = stockLevel(item.balance, item.minQty);
                return (
                  <TableRow key={item.id}>
                    <TableCell className="break-words">
                      {item.name}
                      {level === "negative" ? <Badge className="ml-2" variant="danger">Saldo negativo</Badge> : null}
                      {level === "low" ? <Badge className="ml-2" variant="warning">Abaixo do mínimo</Badge> : null}
                      <span className="block text-sm font-normal text-[var(--muted)]">Unidade: {item.unit}</span>
                      {canEdit ? (
                        <details className="mt-2">
                          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium underline">Editar {item.name}</summary>
                          <div className="mt-2">
                            <ItemForm item={item} workId={work.id} />
                          </div>
                        </details>
                      ) : null}
                    </TableCell>
                    <TableCell label="Saldo" numeric>
                      <NumericText className={LEVEL_COLOR[level]}>{quantityText(item.balance)}</NumericText>
                    </TableCell>
                    <TableCell label="Mínimo" numeric>{quantityText(item.minQty)}</TableCell>
                    {canEdit ? (
                      <TableCell wide>
                        <Disclosure title="Registrar entrada ou saída" variant="inline">
                          <MoveForm expenses={expenses.ok ? expenses.data : []} itemId={item.id} name={item.name} today={today} workId={work.id} />
                        </Disclosure>
                      </TableCell>
                    ) : null}
                    {canEdit ? (
                      <TableCell data-actions label="Ações">
                        <DeleteItem id={item.id} name={item.name} workId={work.id} />
                      </TableCell>
                    ) : null}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          <Card className="max-w-xl">
            <CardHeader>
              <h2 className="ui-card-title">Lista de compras</h2>
            </CardHeader>
            <CardContent>
              {toBuy.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">Nada a comprar: nenhum item está abaixo do mínimo.</p>
              ) : (
                <div className="grid gap-3">
                  <ul aria-label="Itens para comprar" className="grid gap-1">
                    {toBuy.map((i) => (
                      <li className="break-words" key={i.name}>
                        {i.name} — <NumericText>{quantityText(i.toBuy)}</NumericText> {i.unit}
                      </li>
                    ))}
                  </ul>
                  <CopyShoppingList text={listText} />
                </div>
              )}
            </CardContent>
          </Card>

          {moves.ok && moves.data.length ? (
            <Disclosure title="Movimentações recentes">
              <div className={styles.moves}>
                <Table caption="Movimentações recentes" className="data-table-stack">
                  <TableHead>
                    <TableRow>
                      <TableHeader>Data</TableHeader>
                      <TableHeader>Item</TableHeader>
                      <TableHeader>Tipo</TableHeader>
                      <TableHeader numeric>Quantidade</TableHeader>
                      <TableHeader>Despesa</TableHeader>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {moves.data.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell label="Data">{formatDateBR(m.movedOn)}</TableCell>
                        <TableCell className="break-words" label="Item">{items.find((i) => i.id === m.itemId)?.name ?? "Item"}</TableCell>
                        <TableCell label="Tipo">{m.kind === "in" ? "Entrada" : "Saída"}</TableCell>
                        <TableCell label="Quantidade" numeric><NumericText>{quantityText(m.qty)}</NumericText></TableCell>
                        <TableCell label="Despesa">
                          {m.expenseId ? <Link href={`/obras/${work.id}/despesas/${m.expenseId}`}>Ver despesa</Link> : "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Disclosure>
          ) : null}
        </>
      )}
    </div>
  );
}
