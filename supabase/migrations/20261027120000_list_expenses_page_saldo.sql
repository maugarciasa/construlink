-- Total do filtro: "pagas" soma o pago, "a-pagar" soma o saldo, sem filtro soma o valor.
CREATE OR REPLACE FUNCTION public.list_expenses_page(
  p_work_id uuid,
  p_month text DEFAULT NULL,
  p_category_id uuid DEFAULT NULL,
  p_situation text DEFAULT NULL,
  p_page integer DEFAULT 1
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  month_start date;
  result jsonb;
BEGIN
  IF p_work_id IS NULL OR p_page IS NULL
    OR (p_month IS NOT NULL AND p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
    OR (p_situation IS NOT NULL AND p_situation NOT IN ('pagas', 'a-pagar')) THEN
    RAISE EXCEPTION 'Invalid expense page filters' USING ERRCODE = '22023';
  END IF;
  IF p_month IS NOT NULL THEN
    month_start := (p_month || '-01')::date;
  END IF;
  WITH filtered AS MATERIALIZED (
    SELECT e.id, e.occurred_on, e.amount_cents, e.description, e.counterparty,
      e.category_id, e.paid, e.due_on, e.partial, e.paid_cents, e.created_at
    FROM public.expenses e
    WHERE e.work_id = p_work_id
      AND (month_start IS NULL OR (e.occurred_on >= month_start AND e.occurred_on < month_start + interval '1 month'))
      AND (p_category_id IS NULL OR e.category_id = p_category_id)
      AND (p_situation IS NULL
        OR (p_situation = 'pagas' AND (e.paid OR e.paid_cents > 0))
        OR (p_situation = 'a-pagar' AND NOT e.paid))
  ), totals AS (
    SELECT count(*) AS count,
      coalesce(sum(CASE p_situation
        WHEN 'pagas' THEN paid_cents
        WHEN 'a-pagar' THEN amount_cents - paid_cents
        ELSE amount_cents END), 0) AS total
    FROM filtered
  ), bounds AS (
    SELECT *, least(greatest(p_page::bigint, 1), greatest(1, (count + 49) / 50)) AS page FROM totals
  ), page_rows AS (
    SELECT * FROM filtered
    ORDER BY CASE WHEN p_situation = 'a-pagar' THEN due_on END ASC NULLS LAST,
      occurred_on DESC, created_at DESC, id DESC
    LIMIT 50 OFFSET (SELECT (page - 1) * 50 FROM bounds)
  )
  SELECT jsonb_build_object(
    'count', b.count, 'totalCents', b.total, 'page', b.page,
    'expenses', coalesce((SELECT jsonb_agg(to_jsonb(r) - 'created_at' ORDER BY
      CASE WHEN p_situation = 'a-pagar' THEN r.due_on END ASC NULLS LAST,
      r.occurred_on DESC, r.created_at DESC, r.id DESC) FROM page_rows r), '[]'::jsonb)
  ) INTO result FROM bounds b;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.list_expenses_page(uuid, text, uuid, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_expenses_page(uuid, text, uuid, text, integer) TO authenticated;

-- Rollback: reaplicar o CTE totals de 20261017150342 (coalesce(sum(amount_cents), 0)).
