-- Estoque da obra: itens com quantidade mínima e movimentos de entrada e saída. O saldo sai da view.
create table public.work_stock_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 100),
  unit text not null default 'un' check (length(btrim(unit)) between 1 and 20),
  min_qty numeric(12,3) not null default 0 check (min_qty >= 0),
  created_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  unique (work_id, name),
  unique (id, work_id)
);

create table public.work_stock_moves (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  item_id uuid not null,
  kind text not null check (kind in ('in', 'out')),
  qty numeric(12,3) not null check (qty > 0),
  moved_on date not null default (now() at time zone 'America/Sao_Paulo')::date,
  -- compra que trouxe o material (some se a despesa for excluída)
  expense_id uuid,
  note text check (note is null or length(note) <= 200),
  created_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  foreign key (item_id, work_id) references public.work_stock_items (id, work_id) on delete cascade,
  foreign key (expense_id, work_id) references public.expenses (id, work_id) on delete set null (expense_id)
);
create index work_stock_moves_item_idx on public.work_stock_moves (item_id);
-- apagar uma despesa não varre a tabela de movimentos
create index work_stock_moves_expense_idx on public.work_stock_moves (expense_id) where expense_id is not null;

do $$
declare t text;
begin
  foreach t in array array['work_stock_items', 'work_stock_moves'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t || '_owner', t);
    execute format('create policy %I on public.%I for select to authenticated using (app_private.is_work_viewer(work_id))', t || '_viewer_select', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Security invoker: a RLS das duas tabelas vale para quem lê (lançador e estranho não veem linha).
-- Saldo negativo é permitido: saída maior que o saldo não quebra nada, só aparece em vermelho.
create view public.work_stock_balance with (security_invoker = true) as
select i.work_id, i.id as item_id, i.name, i.unit, i.min_qty,
  coalesce((select sum(case m.kind when 'in' then m.qty else -m.qty end)
            from public.work_stock_moves m where m.work_id = i.work_id and m.item_id = i.id), 0)::numeric(12,3) as balance
from public.work_stock_items i;
-- a view seria atualizável pelas colunas simples: fica só de leitura, a escrita passa pelas tabelas
revoke all on public.work_stock_balance from public, anon, authenticated;
grant select on public.work_stock_balance to authenticated;
