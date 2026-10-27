BEGIN;
SELECT no_plan();

-- 17..01 dono A, 17..02 outro dono B, 17..03 acompanhante V, 17..04 lançador L
INSERT INTO auth.users (id, email) VALUES
  ('17000000-0000-4000-8000-000000000001', 'dono@pagamento.test'),
  ('17000000-0000-4000-8000-000000000002', 'outro@pagamento.test'),
  ('17000000-0000-4000-8000-000000000003', 'acomp@pagamento.test'),
  ('17000000-0000-4000-8000-000000000004', 'lancador@pagamento.test');
-- 27..01 obra ativa do dono A, 27..02 obra que será arquivada
INSERT INTO public.works (id, owner_id, name) VALUES
  ('27000000-0000-4000-8000-000000000001', '17000000-0000-4000-8000-000000000001', 'Obra pagamento'),
  ('27000000-0000-4000-8000-000000000002', '17000000-0000-4000-8000-000000000001', 'Obra arquivada');
INSERT INTO public.categories (id, owner_id, work_id, name, kind, position) VALUES
  ('37000000-0000-4000-8000-000000000001', '17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', 'Mão de obra', 'labor', 0),
  ('37000000-0000-4000-8000-000000000002', '17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000002', 'Mão de obra', 'labor', 0);
INSERT INTO public.work_members (work_id, user_id, role) VALUES
  ('27000000-0000-4000-8000-000000000001', '17000000-0000-4000-8000-000000000003', 'viewer'),
  ('27000000-0000-4000-8000-000000000001', '17000000-0000-4000-8000-000000000004', 'launcher');

-- Executa o SQL e devolve 'SQLSTATE|hint' do erro (ou 'sem erro'). Casa o hint estável, não só a mensagem.
CREATE FUNCTION pg_temp.erro_de(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_state text; v_hint text;
BEGIN
  EXECUTE p_sql;
  RETURN 'sem erro';
EXCEPTION WHEN others THEN
  GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_hint = PG_EXCEPTION_HINT;
  RETURN v_state || '|' || coalesce(v_hint, '');
END $$;

-- 1. Estrutura nova
SELECT has_table('public', 'expense_payments', 'existe a tabela de lançamentos de pagamento');
SELECT has_column('public', 'expenses', 'partial', 'despesa tem a marca de pagamento aos poucos');
SELECT has_column('public', 'expenses', 'paid_cents', 'despesa tem o total efetivamente pago');

-- 2. authenticated não escreve direto na tabela de lançamentos
SELECT ok(NOT has_table_privilege('authenticated', 'public.expense_payments', 'INSERT'), 'authenticated não insere lançamento direto');
SELECT ok(NOT has_table_privilege('authenticated', 'public.expense_payments', 'UPDATE'), 'authenticated não atualiza lançamento direto');
SELECT ok(NOT has_table_privilege('authenticated', 'public.expense_payments', 'DELETE'), 'authenticated não apaga lançamento direto');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"17000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

-- 3. Despesa comum: paga => pago = total; volta a pendente => pago = 0
SELECT lives_ok($$INSERT INTO public.expenses (id, owner_id, work_id, category_id, occurred_on, amount_cents, description, paid)
  VALUES ('47000000-0000-4000-8000-000000000002', '17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', '37000000-0000-4000-8000-000000000001', current_date - 5, 20000, 'Cimento', true)$$,
  'despesa comum paga é inserida');
SELECT is((SELECT paid_cents FROM public.expenses WHERE id = '47000000-0000-4000-8000-000000000002'), 20000::bigint, 'despesa comum paga: pago = total');
SELECT lives_ok($$UPDATE public.expenses SET paid = false, due_on = current_date + 5 WHERE id = '47000000-0000-4000-8000-000000000002'$$, 'despesa comum volta a pendente');
SELECT is((SELECT paid_cents FROM public.expenses WHERE id = '47000000-0000-4000-8000-000000000002'), 0::bigint, 'despesa comum pendente: pago = 0');

-- 4. Despesa parcial sem vencimento é aceita e começa pendente
SELECT lives_ok($$INSERT INTO public.expenses (id, owner_id, work_id, category_id, occurred_on, amount_cents, description, paid, partial)
  VALUES ('47000000-0000-4000-8000-000000000001', '17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', '37000000-0000-4000-8000-000000000001', current_date - 10, 15000000, 'Pedreiro empreitada', false, true)$$,
  'despesa parcial sem vencimento é aceita');
SELECT is((SELECT paid_cents FROM public.expenses WHERE id = '47000000-0000-4000-8000-000000000001'), 0::bigint, 'parcial nova: pago = 0');
SELECT is((SELECT paid FROM public.expenses WHERE id = '47000000-0000-4000-8000-000000000001'), false, 'parcial nova: não está quitada');

-- 5. Pagamentos parciais abatem o saldo
SELECT lives_ok($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000001', '57000000-0000-4000-8000-000000000001', 3000000, current_date - 2, 'pix', 'Sinal', NULL, NULL)$$,
  'primeiro pagamento parcial é registrado');
SELECT is((SELECT paid_cents FROM public.expenses WHERE id = '47000000-0000-4000-8000-000000000001'), 3000000::bigint, 'após 3.000.000: pago = 3.000.000');
SELECT lives_ok($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000001', '57000000-0000-4000-8000-000000000002', 4500000, current_date - 2, 'transferencia', 'Segunda etapa', NULL, NULL)$$,
  'segundo pagamento parcial é registrado');
SELECT is((SELECT paid_cents FROM public.expenses WHERE id = '47000000-0000-4000-8000-000000000001'), 7500000::bigint, 'após mais 4.500.000: pago = 7.500.000 (saldo 7.500.000)');

-- 6. Acima do saldo é recusado
SELECT throws_ok($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000001', '57000000-0000-4000-8000-000000000003', 7500001, current_date - 2, NULL, NULL, NULL, NULL)$$,
  'P0001', 'O pagamento passa do saldo devedor.', 'pagamento acima do saldo é recusado');

-- 7. Saldo zerado vira quitada; mais um centavo é recusado
SELECT lives_ok($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000001', '57000000-0000-4000-8000-000000000004', 7500000, current_date - 2, NULL, NULL, NULL, NULL)$$,
  'pagamento que zera o saldo é registrado');
SELECT is((SELECT paid FROM public.expenses WHERE id = '47000000-0000-4000-8000-000000000001'), true, 'saldo zerado: despesa quitada');
SELECT is((SELECT paid_cents FROM public.expenses WHERE id = '47000000-0000-4000-8000-000000000001'), 15000000::bigint, 'quitada: pago = total');
SELECT throws_ok($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000001', '57000000-0000-4000-8000-000000000005', 1, current_date - 2, NULL, NULL, NULL, NULL)$$,
  'P0001', 'O pagamento passa do saldo devedor.', 'quitada não aceita mais centavos');

-- 8. Mesmo pedido repetido devolve o mesmo lançamento, sem duplicar
SELECT is(
  (SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000001', '57000000-0000-4000-8000-000000000001', 3000000, current_date - 2, 'pix', 'Sinal', NULL, NULL)),
  (SELECT id FROM public.expense_payments WHERE request_key = '57000000-0000-4000-8000-000000000001'),
  'mesma chave e mesmo conteúdo devolve o lançamento já gravado');
SELECT is((SELECT count(*) FROM public.expense_payments WHERE expense_id = '47000000-0000-4000-8000-000000000001')::int, 3, 'repetição não cria linha nova');
SELECT throws_ok($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000001', '57000000-0000-4000-8000-000000000001', 1000, current_date - 2, 'pix', 'Sinal', NULL, NULL)$$,
  '22023', NULL, 'mesma chave com outro valor é recusada');

-- 9. Estorno: marca o lançamento, devolve o saldo, não apaga; repetir não muda nada
SELECT lives_ok($$SELECT public.reverse_expense_payment((SELECT id FROM public.expense_payments WHERE request_key = '57000000-0000-4000-8000-000000000002'), 'Valor errado')$$,
  'estorno de pagamento ativo é aceito');
SELECT is((SELECT paid_cents FROM public.expenses WHERE id = '47000000-0000-4000-8000-000000000001'), 10500000::bigint, 'após estorno de 4.500.000: pago = 10.500.000');
SELECT is((SELECT paid FROM public.expenses WHERE id = '47000000-0000-4000-8000-000000000001'), false, 'após estorno: despesa volta a não quitada');
SELECT ok((SELECT reversed_at IS NOT NULL FROM public.expense_payments WHERE request_key = '57000000-0000-4000-8000-000000000002'), 'estornado continua no histórico, com data de estorno');
SELECT lives_ok($$SELECT public.reverse_expense_payment((SELECT id FROM public.expense_payments WHERE request_key = '57000000-0000-4000-8000-000000000002'), 'de novo')$$,
  'estornar de novo não é erro');
SELECT is((SELECT paid_cents FROM public.expenses WHERE id = '47000000-0000-4000-8000-000000000001'), 10500000::bigint, 'estornar de novo não muda o saldo');

-- 10. Correção: estorna o anterior e lança o novo na mesma transação; corrigir de novo é recusado
SELECT lives_ok($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000001', '57000000-0000-4000-8000-000000000006', 3000000, current_date - 2, 'pix', 'Sinal (corrigido)', NULL,
  (SELECT id FROM public.expense_payments WHERE request_key = '57000000-0000-4000-8000-000000000001'))$$,
  'correção lança o novo valor e estorna o anterior');
SELECT is((SELECT reversal_reason FROM public.expense_payments WHERE request_key = '57000000-0000-4000-8000-000000000001'), 'Corrigido', 'o lançamento corrigido fica estornado com o motivo Corrigido');
SELECT throws_ok($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000001', '57000000-0000-4000-8000-000000000007', 3000000, current_date - 2, NULL, NULL, NULL,
  (SELECT id FROM public.expense_payments WHERE request_key = '57000000-0000-4000-8000-000000000001'))$$,
  'P0001', 'O pagamento a corrigir não existe ou já foi estornado.', 'corrigir de novo o mesmo lançamento é recusado');

-- 11. Total não pode ficar abaixo do pago; igual ao pago quita
SELECT throws_ok($$UPDATE public.expenses SET amount_cents = 10000000 WHERE id = '47000000-0000-4000-8000-000000000001'$$,
  'P0001', 'O valor total não pode ficar abaixo do que já foi pago.', 'total abaixo do pago é recusado');
SELECT lives_ok($$UPDATE public.expenses SET amount_cents = 10500000 WHERE id = '47000000-0000-4000-8000-000000000001'$$, 'total igual ao pago é aceito');
SELECT is((SELECT paid FROM public.expenses WHERE id = '47000000-0000-4000-8000-000000000001'), true, 'total igual ao pago: quitada');

-- 12. Não dá para desligar o parcial com pagamentos; o pago não é forjado pela API
SELECT throws_ok($$UPDATE public.expenses SET partial = false WHERE id = '47000000-0000-4000-8000-000000000001'$$,
  'P0001', 'A despesa tem pagamentos registrados.', 'desligar parcial com pagamentos é recusado');
SELECT lives_ok($$UPDATE public.expenses SET paid_cents = 0 WHERE id = '47000000-0000-4000-8000-000000000001'$$, 'tentativa de zerar paid_cents não quebra');
SELECT is((SELECT paid_cents FROM public.expenses WHERE id = '47000000-0000-4000-8000-000000000001'), 10500000::bigint, 'paid_cents continua igual à soma dos lançamentos ativos');

-- 13. Lançamento: authenticated não altera; registrado é imutável (checado como postgres)
SELECT throws_ok($$UPDATE public.expense_payments SET amount_cents = 1 WHERE request_key = '57000000-0000-4000-8000-000000000004'$$,
  '42501', NULL, 'authenticated não altera lançamento');
RESET ROLE;
SELECT throws_ok($$UPDATE public.expense_payments SET amount_cents = 1 WHERE request_key = '57000000-0000-4000-8000-000000000004'$$,
  'P0001', 'Pagamento registrado não muda; estorne e lance de novo.', 'lançamento registrado é imutável');
SET LOCAL ROLE authenticated;

-- 14. Despesa com histórico não é apagada
SELECT throws_ok($$DELETE FROM public.expenses WHERE id = '47000000-0000-4000-8000-000000000001'$$,
  '23503', NULL, 'despesa com histórico de pagamentos não é apagada');

-- 15. Permissões: outro dono e lançador não registram; acompanhante lê; lançador não lê
SELECT set_config('request.jwt.claims', '{"sub":"17000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT throws_ok($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000001', '57000000-0000-4000-8000-000000000008', 1000, current_date - 2, NULL, NULL, NULL, NULL)$$,
  '42501', NULL, 'outro dono não registra pagamento');
SELECT set_config('request.jwt.claims', '{"sub":"17000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT throws_ok($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000001', '57000000-0000-4000-8000-000000000008', 1000, current_date - 2, NULL, NULL, NULL, NULL)$$,
  '42501', NULL, 'acompanhante não registra pagamento');
SELECT ok((SELECT count(*) FROM public.expense_payments WHERE expense_id = '47000000-0000-4000-8000-000000000001') > 0, 'acompanhante lê o histórico');
SELECT set_config('request.jwt.claims', '{"sub":"17000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
SELECT throws_ok($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000001', '57000000-0000-4000-8000-000000000008', 1000, current_date - 2, NULL, NULL, NULL, NULL)$$,
  '42501', NULL, 'lançador não registra pagamento');
SELECT is((SELECT count(*) FROM public.expense_payments)::int, 0, 'lançador não lê histórico de pagamentos');

-- 16. Obra arquivada não recebe pagamento
SELECT set_config('request.jwt.claims', '{"sub":"17000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$INSERT INTO public.expenses (id, owner_id, work_id, category_id, occurred_on, amount_cents, description, paid, partial)
  VALUES ('47000000-0000-4000-8000-000000000003', '17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000002', '37000000-0000-4000-8000-000000000002', current_date - 3, 1000000, 'Parcial da obra arquivada', false, true)$$,
  'despesa parcial em obra ativa é criada');
SELECT lives_ok($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000003', '57000000-0000-4000-8000-00000000000d', 400000, current_date - 2, 'pix', 'Antes de arquivar', NULL, NULL)$$,
  'pagamento é registrado antes de arquivar a obra');
RESET ROLE;
UPDATE public.works SET status = 'archived' WHERE id = '27000000-0000-4000-8000-000000000002';
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000003', '57000000-0000-4000-8000-000000000009', 1000, current_date - 2, NULL, NULL, NULL, NULL)$$,
  'P0001', 'Obra arquivada. Reative para lançar despesas.', 'obra arquivada não recebe pagamento');
SELECT throws_ok($$SELECT public.reverse_expense_payment((SELECT id FROM public.expense_payments WHERE request_key = '57000000-0000-4000-8000-00000000000d'), 'Teste')$$,
  'P0001', 'Obra arquivada. Reative para lançar despesas.', 'estorno em obra arquivada não é aceito');

-- 17. Data futura é recusada
SELECT throws_ok($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000001', '57000000-0000-4000-8000-00000000000a', 1000, current_date + 2, NULL, NULL, NULL, NULL)$$,
  '22023', NULL, 'data de pagamento no futuro é recusada');

-- 18. Totais, resumo e link público refletem o efetivo, sem dupla contagem
SELECT lives_ok($$INSERT INTO public.expenses (id, owner_id, work_id, category_id, occurred_on, amount_cents, description, paid, partial)
  VALUES ('47000000-0000-4000-8000-000000000004', '17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', '37000000-0000-4000-8000-000000000001', current_date - 3, 1000000, 'Parcial de teste', false, true)$$,
  'segunda despesa parcial é criada');
SELECT lives_ok($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000004', '57000000-0000-4000-8000-00000000000b', 400000, current_date - 1, 'cartao', NULL, NULL, NULL)$$,
  'pagamento parcial de 400.000 é registrado');
SELECT lives_ok($$INSERT INTO public.work_public_links (token, work_id, owner_id) VALUES ('67000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', '17000000-0000-4000-8000-000000000001')$$,
  'link público é criado');
-- Esperado na obra 1: gasto 11.520.000 (15M quitada pelo total atual 10,5M + 20.000 + 1M); pago 10.900.000; a pagar 620.000
SELECT is((SELECT sum(paid_cents)::bigint FROM public.work_category_totals WHERE work_id = '27000000-0000-4000-8000-000000000001'), 10900000::bigint, 'categorias: pago só o efetivo');
SELECT is((SELECT sum(pending_cents)::bigint FROM public.work_category_totals WHERE work_id = '27000000-0000-4000-8000-000000000001'), 620000::bigint, 'categorias: a pagar é o saldo');
SELECT is((SELECT sum(paid_cents)::bigint FROM public.work_month_totals WHERE work_id = '27000000-0000-4000-8000-000000000001'), 10900000::bigint, 'meses: pago só o efetivo');
SELECT is((SELECT sum(pending_cents)::bigint FROM public.work_month_totals WHERE work_id = '27000000-0000-4000-8000-000000000001'), 620000::bigint, 'meses: a pagar é o saldo');
SELECT is((SELECT (x.amount_cents)::bigint FROM jsonb_to_recordset(public.get_work_summary('27000000-0000-4000-8000-000000000001')->'payables') AS x(id uuid, amount_cents bigint) WHERE x.id = '47000000-0000-4000-8000-000000000004'),
  600000::bigint, 'resumo da obra: a pagar de parcial é o saldo');
SELECT is((SELECT (public.get_public_summary('67000000-0000-4000-8000-000000000001')->'totals'->>'paidCents')::bigint), 10900000::bigint, 'link público: pago só o efetivo');
SELECT is((SELECT (public.get_public_summary('67000000-0000-4000-8000-000000000001')->'totals'->>'pendingCents')::bigint), 620000::bigint, 'link público: a pagar é o saldo');

-- 19. Despesa parcial não pode ser parcela
SELECT throws_ok($$INSERT INTO public.expenses (id, owner_id, work_id, category_id, occurred_on, amount_cents, description, paid, partial, installment_group, installment_number, installment_count)
  VALUES ('47000000-0000-4000-8000-00000000000c', '17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', '37000000-0000-4000-8000-000000000001', current_date, 1000, 'Parcela inválida', false, true, '58000000-0000-4000-8000-000000000001', 1, 2)$$,
  '23514', NULL, 'parcial com grupo de parcelas é recusada no banco');

-- 19b. Estorno: só o dono, em obra ativa. Outro dono, acompanhante e lançador recebem 42501
SELECT set_config('test.pagamento_pid', (SELECT id::text FROM public.expense_payments WHERE request_key = '57000000-0000-4000-8000-000000000004'), true);
SELECT set_config('request.jwt.claims', '{"sub":"17000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT throws_ok($$SELECT public.reverse_expense_payment(current_setting('test.pagamento_pid')::uuid, 'Outro dono')$$,
  '42501', NULL, 'outro dono não estorna pagamento');
SELECT set_config('request.jwt.claims', '{"sub":"17000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT throws_ok($$SELECT public.reverse_expense_payment(current_setting('test.pagamento_pid')::uuid, 'Acompanhante')$$,
  '42501', NULL, 'acompanhante não estorna pagamento');
SELECT set_config('request.jwt.claims', '{"sub":"17000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
SELECT throws_ok($$SELECT public.reverse_expense_payment(current_setting('test.pagamento_pid')::uuid, 'Lançador')$$,
  '42501', NULL, 'lançador não estorna pagamento');
SELECT set_config('request.jwt.claims', '{"sub":"17000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT is((SELECT reversed_at IS NULL FROM public.expense_payments WHERE request_key = '57000000-0000-4000-8000-000000000004'), true,
  'nenhuma tentativa de estorno alterou o pagamento');

-- 19c. Lançador muda o total da própria despesa parcial só enquanto não há pagamento
SELECT set_config('request.jwt.claims', '{"sub":"17000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
SELECT lives_ok($$INSERT INTO public.expenses (id, owner_id, work_id, category_id, occurred_on, amount_cents, description, paid, partial, created_by)
  VALUES ('47000000-0000-4000-8000-000000000005', '17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', '37000000-0000-4000-8000-000000000001', current_date - 1, 2000000, 'Lançada pelo lançador', false, true, '17000000-0000-4000-8000-000000000004')$$,
  'lançador cria despesa parcial');
SELECT lives_ok($$UPDATE public.expenses SET amount_cents = 1800000 WHERE id = '47000000-0000-4000-8000-000000000005'$$,
  'lançador muda o total de parcial sem pagamento');
SELECT set_config('request.jwt.claims', '{"sub":"17000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000005', '57000000-0000-4000-8000-00000000000e', 500000, current_date - 1, 'pix', NULL, NULL, NULL)$$,
  'dono paga parte da despesa lançada');
SELECT set_config('request.jwt.claims', '{"sub":"17000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
SELECT throws_ok($$UPDATE public.expenses SET amount_cents = 1900000 WHERE id = '47000000-0000-4000-8000-000000000005'$$,
  '42501', 'Só o dono altera o valor de despesa parcial com pagamentos.', 'lançador não muda o total de parcial com pagamento');
SELECT is(pg_temp.erro_de($$UPDATE public.expenses SET amount_cents = 1950000 WHERE id = '47000000-0000-4000-8000-000000000005'$$),
  '42501|owner_only_amount', 'lançador: o erro de total traz o hint owner_only_amount');
SELECT throws_ok($$UPDATE public.expenses SET description = 'Descrição do lançador' WHERE id = '47000000-0000-4000-8000-000000000005'$$,
  '42501', 'Only the owner can change or delete a paid expense', 'lançador não edita despesa com pagamento registrado');
SELECT set_config('request.jwt.claims', '{"sub":"17000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$UPDATE public.expenses SET amount_cents = 1900000 WHERE id = '47000000-0000-4000-8000-000000000005'$$,
  'dono muda o total acima do pago');
SELECT is((SELECT paid_cents FROM public.expenses WHERE id = '47000000-0000-4000-8000-000000000005'), 500000::bigint,
  'mudar o total não mexe no pago');

-- 19d. Exportação do dono traz os pagamentos parciais
SELECT ok(jsonb_array_length(public.export_my_data()->'expense_payments') > 0, 'exportação do dono inclui expense_payments');

-- 19e. Alerta de vencimento de parcial usa o saldo, não o total
SELECT lives_ok($$INSERT INTO public.expenses (id, owner_id, work_id, category_id, occurred_on, amount_cents, description, paid, partial, due_on)
  VALUES ('47000000-0000-4000-8000-000000000006', '17000000-0000-4000-8000-000000000001', '27000000-0000-4000-8000-000000000001', '37000000-0000-4000-8000-000000000001', current_date - 10, 1000000, 'Parcial com vencimento', false, true, (now() AT TIME ZONE 'America/Sao_Paulo')::date + 3)$$,
  'parcial com vencimento em 3 dias é criada');
SELECT lives_ok($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000006', '57000000-0000-4000-8000-00000000000f', 400000, current_date - 1, 'pix', NULL, NULL, NULL)$$,
  'pagamento de 400.000 na parcial com vencimento');
RESET ROLE;
DELETE FROM app_private.job_secrets WHERE name = 'vencimentos';
INSERT INTO app_private.job_secrets (name, secret_sha256) VALUES ('vencimentos', encode(sha256(convert_to('segredo-pagamento-123456', 'UTF8')), 'hex'));
INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ('17000000-0000-4000-8000-000000000001', 'https://fcm.googleapis.com/fcm/send/pagamento-parcial', repeat('a', 30), repeat('b', 12));
SELECT is((SELECT o_total_cents FROM public.claim_due_alerts('segredo-pagamento-123456') WHERE o_user_id = '17000000-0000-4000-8000-000000000001' AND o_kind = 'antes'),
  600000::bigint, 'alerta de parcial usa o saldo (1.000.000 menos 400.000)');
SET LOCAL ROLE authenticated;

-- 19f. Data de pagamento antes de 2000 é recusada (piso: lixo como 0001-01-01 não entra)
SELECT throws_ok($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000001', '57000000-0000-4000-8000-000000000010', 100, '0001-01-01', NULL, NULL, NULL, NULL)$$,
  '22023', 'A data do pagamento não pode ser anterior a 2000.', 'data anterior a 2000 é recusada');
-- limites exatos do piso: 1999-12-31 recusa com hint; 2000-01-01 é aceito
SELECT is(pg_temp.erro_de($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000006', '57000000-0000-4000-8000-000000000011', 100, '1999-12-31', NULL, NULL, NULL, NULL)$$),
  '22023|invalid_date', 'piso: 1999-12-31 recusado com hint invalid_date');
SELECT is(pg_temp.erro_de($$SELECT public.register_expense_payment('47000000-0000-4000-8000-000000000006', '57000000-0000-4000-8000-000000000012', 100, '2000-01-01', NULL, NULL, NULL, NULL)$$),
  'sem erro', 'piso: 2000-01-01 é aceito');

-- 20. Apagar a conta com histórico de pagamentos não esbarra na FK
RESET ROLE;
SELECT lives_ok($$DELETE FROM auth.users WHERE id = '17000000-0000-4000-8000-000000000001'$$,
  'apagar a conta com pagamentos não esbarra na FK (cascata pela obra)');

SELECT * FROM finish();
ROLLBACK;
