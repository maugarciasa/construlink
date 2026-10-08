/** Teto de linhas que o PostgREST devolve por resposta sem paginação explícita. */
export const PAGE_SIZE = 1000;

/**
 * Lê todas as páginas de uma consulta com `range`. Devolve null se alguma página falhar,
 * para que quem chama nunca trate um corte como lista completa. A consulta precisa de `order` estável (inclua `id`).
 */
export async function readAllPages<T>(
  readPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[] | null> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const res = await readPage(from, from + PAGE_SIZE - 1);
    if (res.error) return null;
    const page = res.data ?? [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}
