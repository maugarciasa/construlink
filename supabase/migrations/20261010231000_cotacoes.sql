-- Cotações: propostas de fornecedores para um item, comparadas antes de comprar; a escolhida vira despesa "a pagar".
create table public.work_quotes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  item text not null check (length(btrim(item)) between 1 and 150),
  quantity numeric(12,3) not null default 1 check (quantity > 0),
  unit text not null default 'un' check (length(btrim(unit)) between 1 and 20),
  status text not null default 'open' check (status in ('open', 'decided')),
  -- despesa lançada a partir da proposta escolhida (some se a despesa for excluída)
  expense_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  foreign key (expense_id, work_id) references public.expenses (id, work_id) on delete set null (expense_id),
  unique (id, work_id)
);
create index work_quotes_work_idx on public.work_quotes (work_id, created_at desc);
-- apagar uma despesa não varre a tabela de cotações
create index work_quotes_expense_idx on public.work_quotes (expense_id) where expense_id is not null;

create table public.work_quote_offers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  work_id uuid not null,
  quote_id uuid not null,
  supplier text not null check (length(btrim(supplier)) between 1 and 150),
  total_cents bigint not null check (total_cents > 0),
  delivery_days smallint check (delivery_days is null or delivery_days between 0 and 365),
  note text check (note is null or length(note) <= 300),
  chosen boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (work_id, owner_id) references public.works (id, owner_id) on delete cascade,
  foreign key (quote_id, work_id) references public.work_quotes (id, work_id) on delete cascade,
  unique (quote_id, supplier)
);
create index work_quote_offers_quote_idx on public.work_quote_offers (quote_id);
-- no máximo uma proposta escolhida por cotação, mesmo por escrita direta
create unique index work_quote_offers_one_chosen on public.work_quote_offers (quote_id) where chosen;

do $$
declare t text;
begin
  foreach t in array array['work_quotes', 'work_quote_offers'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t || '_owner', t);
    execute format('create policy %I on public.%I for select to authenticated using (app_private.is_work_viewer(work_id))', t || '_viewer_select', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
create trigger work_quotes_updated_at before update on public.work_quotes
  for each row execute function public.set_updated_at();

-- Troca a proposta escolhida de forma atômica. Security invoker: vale a RLS de quem chama.
-- O FOR UPDATE da cotação aplica a policy de UPDATE: acompanhante e estranho não acham a linha (P0002),
-- e duas escolhas ao mesmo tempo ficam em fila. Cotação já lançada como despesa não troca de proposta.
create function public.choose_quote_offer(p_offer_id uuid) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  v_quote uuid;
  v_expense uuid;
begin
  select q.id, q.expense_id into v_quote, v_expense
    from public.work_quotes q
    join public.work_quote_offers o on o.quote_id = q.id
    where o.id = p_offer_id
    for update of q;
  if v_quote is null then raise exception 'Proposta não encontrada.' using errcode = 'P0002'; end if;
  if v_expense is not null then raise exception 'Cotação já lançada como despesa.' using errcode = 'P0001'; end if;
  -- desmarca antes de marcar: o índice único parcial não aceita duas escolhidas nem por um instante
  update public.work_quote_offers set chosen = false where quote_id = v_quote and chosen and id <> p_offer_id;
  update public.work_quote_offers set chosen = true where id = p_offer_id;
  update public.work_quotes set status = 'decided' where id = v_quote;
end $$;
revoke all on function public.choose_quote_offer(uuid) from public, anon;
grant execute on function public.choose_quote_offer(uuid) to authenticated;
