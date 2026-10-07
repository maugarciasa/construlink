-- professional_overview com limite por contrato e totais calculados no banco.
-- A versao de 1 argumento permanece para compatibilidade durante o deploy.
create or replace function public.professional_overview(p_work_id uuid, p_limit_per_contract integer)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null or not coalesce(public.owns_work(p_work_id),false) then
    raise exception using errcode='42501', message='work not found';
  end if;
  if p_limit_per_contract is null or p_limit_per_contract not between 1 and 100 then
    raise exception using errcode='22023', message='invalid per-contract limit';
  end if;
  select jsonb_build_object(
    'professionals',coalesce((
      select jsonb_agg(row_value order by name,counterparty_id)
      from (
        select jsonb_build_object('counterpartyId',cp.id::text,'name',cp.name,'specialty',profile.specialty,
          'phone',profile.phone,'email',profile.email,'notes',profile.notes) as row_value,
          cp.name as name, cp.id as counterparty_id
        from public.professional_profiles profile
        join public.counterparties cp on cp.work_id=profile.work_id and cp.id=profile.counterparty_id
        where profile.work_id=p_work_id and cp.archived_at is null
        order by cp.name,cp.id limit 500
      ) limited
    ),'[]'::jsonb),
    'contracts',coalesce((
      select jsonb_agg(row_value order by professional_name,updated_at desc,contract_id)
      from (
        select jsonb_build_object('id',contract.id::text,'counterpartyId',contract.counterparty_id::text,
        'professionalName',cp.name,'specialty',profile.specialty,'phone',profile.phone,'email',profile.email,
        'profileNotes',profile.notes,'status',contract.status,
        'currentVersionNumber',contract.current_version_number,'versionId',version.id::text,
        'validFrom',version.valid_from::text,'validUntil',version.valid_until::text,
        'paymentTerms',version.payment_terms,'reason',version.reason,
        'contractedCents',coalesce(lines.total_cents,0)::text,'lines',coalesce(lines.items,'[]'::jsonb),
        'versions',coalesce(versions.items,'[]'::jsonb),'totals',totals.value) as row_value,
        cp.name as professional_name,contract.updated_at as updated_at,contract.id as contract_id
      from public.professional_contracts contract
      join public.counterparties cp on cp.work_id=contract.work_id and cp.id=contract.counterparty_id
      join public.professional_profiles profile on profile.work_id=contract.work_id and profile.counterparty_id=contract.counterparty_id
      left join public.professional_contract_versions version on version.work_id=contract.work_id
        and version.contract_id=contract.id and version.version_number=contract.current_version_number
      left join lateral (
        select sum(line.line_total_cents)::numeric as total_cents,
          jsonb_agg(jsonb_build_object('id',line.id::text,'lineKey',line.line_key::text,
            'scopeItemId',line.scope_item_id::text,'scopeName',line.scope_name,'pricingMode',line.pricing_mode,
            'unit',line.unit,'quantity',line.contracted_quantity::text,'unitPrice',line.unit_price::text,
            'amountCents',line.line_total_cents::text,'producedQuantity',coalesce(produced.quantity,0)::text,
            'remainingQuantity',(line.contracted_quantity-coalesce(produced.quantity,0))::text,'notes',line.notes)
            order by line.scope_name,line.id) as items
        from public.professional_contract_lines line
        left join lateral (
          select sum(ml.quantity)::numeric as quantity
          from public.professional_measurement_lines ml
          join public.professional_measurements m on m.work_id=ml.work_id and m.id=ml.measurement_id
          join public.professional_contract_lines prior_line on prior_line.work_id=ml.work_id and prior_line.id=ml.contract_line_id
          where ml.work_id=line.work_id and m.contract_id=line.contract_id and m.status='approved'
            and prior_line.line_key=line.line_key
        ) produced on true
        where line.work_id=contract.work_id and line.contract_version_id=version.id
      ) lines on true
      left join lateral (
        select jsonb_agg(jsonb_build_object('versionNumber',history.version_number,
          'validFrom',history.valid_from::text,'validUntil',history.valid_until::text,
          'paymentTerms',history.payment_terms,'reason',history.reason,'createdAt',history.created_at::text,
          'contractedCents',coalesce(version_lines.total_cents,0)::text,
          'lines',coalesce(version_lines.items,'[]'::jsonb)) order by history.version_number desc) as items
        from public.professional_contract_versions history
        left join lateral (
          select sum(line.line_total_cents)::numeric as total_cents,
            jsonb_agg(jsonb_build_object('scopeItemId',line.scope_item_id::text,'scopeName',line.scope_name,
              'pricingMode',line.pricing_mode,'unit',line.unit,'quantity',line.contracted_quantity::text,
              'unitPrice',line.unit_price::text,'amountCents',line.line_total_cents::text,'notes',line.notes)
              order by line.scope_name,line.id) as items
          from public.professional_contract_lines line
          where line.work_id=history.work_id and line.contract_version_id=history.id
        ) version_lines on true
        where history.work_id=contract.work_id and history.contract_id=contract.id
      ) versions on true
      left join lateral (
        select jsonb_build_object(
          'measurements',(select count(*) from public.professional_measurements m
            where m.work_id=contract.work_id and m.contract_id=contract.id),
          'acceptedCents',(select coalesce(sum(m.amount_cents),0)::numeric::text from public.professional_measurements m
            where m.work_id=contract.work_id and m.contract_id=contract.id and m.status='approved'),
          'advances',(select count(*) from public.professional_advances a
            where a.work_id=contract.work_id and a.contract_id=contract.id),
          'advanceNetCents',(select coalesce(sum(a.amount_cents-coalesce(rev.amount_cents,0)),0)::numeric::text
            from public.professional_advances a
            join public.supplier_credit_effects c on c.work_id=a.work_id and c.id=a.credit_effect_id
            left join lateral (select sum(-r.delta_cents)::numeric as amount_cents from public.supplier_credit_effects r
              where r.work_id=c.work_id and r.source_effect_id=c.id and r.effect_type='reverse') rev on true
            where a.work_id=contract.work_id and a.contract_id=contract.id),
          'credits',(select count(*) from public.professional_contract_credits s
            join public.supplier_credit_effects c on c.work_id=s.work_id and c.id=s.credit_effect_id
            where s.work_id=contract.work_id and s.contract_id=contract.id and c.delta_cents>0),
          'availableCreditCents',(select coalesce(sum(c.delta_cents+coalesce(cons.amount_cents,0)),0)::numeric::text
            from public.professional_contract_credits s
            join public.supplier_credit_effects c on c.work_id=s.work_id and c.id=s.credit_effect_id
            left join lateral (select sum(ch.delta_cents)::numeric as amount_cents from public.supplier_credit_effects ch
              where ch.work_id=c.work_id and ch.source_effect_id=c.id) cons on true
            where s.work_id=contract.work_id and s.contract_id=contract.id and c.delta_cents>0),
          'payables',(select count(*) from public.professional_measurements m
            join public.installments i on i.work_id=m.work_id and i.obligation_id=m.obligation_id
            where m.work_id=contract.work_id and m.contract_id=contract.id and m.status in ('approved','cancelled')),
          'settledCents',pay.settled::numeric::text,
          'openCents',pay.open::numeric::text
        ) as value
        from (
          select coalesce(sum(x.settled),0)::numeric as settled,
                 coalesce(sum(x.remaining) filter (where x.remaining>0),0)::numeric as open
          from (
            select coalesce(alloc.amount_cents,0) as settled,
              i.original_amount_cents+coalesce(adj.amount_cents,0)-coalesce(alloc.amount_cents,0) as remaining
            from public.professional_measurements m
            join public.installments i on i.work_id=m.work_id and i.obligation_id=m.obligation_id
            left join lateral (select sum(amount_delta_cents)::numeric as amount_cents from public.installment_adjustments a
              where a.work_id=i.work_id and a.installment_id=i.id) adj on true
            left join lateral (select sum(amount_cents)::numeric as amount_cents from public.payment_allocations a
              where a.work_id=i.work_id and a.installment_id=i.id) alloc on true
            where m.work_id=contract.work_id and m.contract_id=contract.id and m.status='approved'
          ) x
        ) pay
      ) totals on true
      where contract.work_id=p_work_id
      order by cp.name,contract.updated_at desc,contract.id limit 500
      ) limited_contracts
    ),'[]'::jsonb),
    'measurements',coalesce((
      select jsonb_agg(row_value order by created_at desc,measurement_id)
      from (
        select jsonb_build_object('id',measurement.id::text,'contractId',measurement.contract_id::text,
        'professionalName',cp.name,'status',measurement.status,'revision',measurement.revision,
        'measuredOn',measurement.measured_on::text,'dueOn',measurement.due_on::text,
        'amountCents',measurement.amount_cents::text,'approvalEventId',measurement.approval_event_id::text,
        'cancellationEventId',measurement.cancellation_event_id::text,
        'operationId',measurement.operation_id::text,'obligationId',measurement.obligation_id::text,
        'approvedBy',measurement.approved_by::text,'approvedAt',measurement.approved_at::text,
        'cancelledBy',measurement.cancelled_by::text,'cancelledAt',measurement.cancelled_at::text,
        'cancellationReason',measurement.cancellation_reason,'revisionHistory',revisions.history,
        'lines',measurement_lines.items) as row_value,measurement.created_at as created_at,measurement.id as measurement_id,
        row_number() over (partition by measurement.contract_id order by measurement.created_at desc,measurement.id) as rn
      from public.professional_measurements measurement
      join public.professional_contracts contract on contract.work_id=measurement.work_id and contract.id=measurement.contract_id
      join public.counterparties cp on cp.work_id=contract.work_id and cp.id=contract.counterparty_id
      left join lateral (
         select jsonb_agg(jsonb_build_object('contractLineId',line.id::text,'scopeName',line.scope_name,
          'pricingMode',line.pricing_mode,'unit',line.unit,'quantity',ml.quantity::text,
          'unitPrice',line.unit_price::text,'amountCents',round(ml.quantity*line.unit_price*100)::bigint::text)
           order by line.scope_name,line.id) as items
        from public.professional_measurement_lines ml
        join public.professional_contract_lines line on line.work_id=ml.work_id and line.id=ml.contract_line_id
        where ml.work_id=measurement.work_id and ml.measurement_id=measurement.id
      ) measurement_lines on true
      left join lateral (
        select jsonb_agg(jsonb_build_object('revision',history.revision,'actorId',history.actor_id::text,
          'snapshot',history.snapshot,'createdAt',history.created_at::text) order by history.revision) as history
        from public.professional_measurement_revisions history
        where history.work_id=measurement.work_id and history.measurement_id=measurement.id
      ) revisions on true
      where measurement.work_id=p_work_id
      ) limited_measurements
      where rn<=p_limit_per_contract
    ),'[]'::jsonb),
    'advances',coalesce((
      select jsonb_agg(row_value order by occurred_on desc,advance_id)
      from (
        select jsonb_build_object('id',advance.id::text,'contractId',advance.contract_id::text,
        'professionalName',cp.name,'occurredOn',advance.occurred_on::text,'amountCents',advance.amount_cents::text,
        'reason',advance.reason,'financeEventId',advance.finance_event_id::text,'creditEffectId',advance.credit_effect_id::text,
        'availableCents',(credit.delta_cents+coalesce(consumed.amount_cents,0))::text,
        'reversedCents',coalesce(reversals.amount_cents,0)::text,
        'netAmountCents',(advance.amount_cents-coalesce(reversals.amount_cents,0))::text) as row_value,
        advance.occurred_on as occurred_on,advance.id as advance_id,
        row_number() over (partition by advance.contract_id order by advance.occurred_on desc,advance.id) as rn
      from public.professional_advances advance
      join public.professional_contracts contract on contract.work_id=advance.work_id and contract.id=advance.contract_id
      join public.counterparties cp on cp.work_id=contract.work_id and cp.id=contract.counterparty_id
      join public.supplier_credit_effects credit on credit.work_id=advance.work_id and credit.id=advance.credit_effect_id
      left join lateral (select sum(child.delta_cents)::numeric as amount_cents from public.supplier_credit_effects child
        where child.work_id=credit.work_id and child.source_effect_id=credit.id) consumed on true
      left join lateral (select sum(-reversal.delta_cents)::numeric as amount_cents from public.supplier_credit_effects reversal
        where reversal.work_id=credit.work_id and reversal.source_effect_id=credit.id and reversal.effect_type='reverse') reversals on true
      where advance.work_id=p_work_id
      ) limited_advances
      where rn<=p_limit_per_contract
    ),'[]'::jsonb),
    'credits',coalesce((
      select jsonb_agg(row_value order by created_at,credit_effect_id)
      from (
        select jsonb_build_object('contractId',source.contract_id::text,'creditEffectId',credit.id::text,
        'sourceType',source.source_type,'amountCents',credit.delta_cents::text,
        'availableCents',(credit.delta_cents+coalesce(consumed.amount_cents,0))::text) as row_value,
        source.created_at as created_at,source.credit_effect_id as credit_effect_id,
        row_number() over (partition by source.contract_id
          order by ((credit.delta_cents+coalesce(consumed.amount_cents,0))>0) desc,source.created_at,source.credit_effect_id) as rn
      from public.professional_contract_credits source
      join public.supplier_credit_effects credit on credit.work_id=source.work_id and credit.id=source.credit_effect_id
      left join lateral (select sum(child.delta_cents)::numeric as amount_cents from public.supplier_credit_effects child
        where child.work_id=credit.work_id and child.source_effect_id=credit.id) consumed on true
      where source.work_id=p_work_id and credit.delta_cents > 0
      ) limited_credits
      where rn<=p_limit_per_contract
    ),'[]'::jsonb),
    'payables',coalesce((
      select jsonb_agg(row_value order by due_on,installment_id)
      from (
        select jsonb_build_object('contractId',measurement.contract_id::text,'measurementId',measurement.id::text,
        'professionalName',cp.name,'installmentId',installment.id::text,'dueOn',coalesce(latest_due.new_due_on,installment.due_on)::text,
        'originalCents',installment.original_amount_cents::text,'adjustedCents',coalesce(adj.amount_cents,0)::text,
        'settledCents',coalesce(alloc.amount_cents,0)::text,
        'remainingCents',(installment.original_amount_cents+coalesce(adj.amount_cents,0)-coalesce(alloc.amount_cents,0))::text) as row_value,
        coalesce(latest_due.new_due_on,installment.due_on) as due_on,installment.id as installment_id,
        row_number() over (partition by measurement.contract_id
          order by ((installment.original_amount_cents+coalesce(adj.amount_cents,0)-coalesce(alloc.amount_cents,0))<=0),
            coalesce(latest_due.new_due_on,installment.due_on),installment.id) as rn
      from public.professional_measurements measurement
      join public.professional_contracts contract on contract.work_id=measurement.work_id and contract.id=measurement.contract_id
      join public.counterparties cp on cp.work_id=contract.work_id and cp.id=contract.counterparty_id
      join public.installments installment on installment.work_id=measurement.work_id
        and installment.obligation_id=measurement.obligation_id
      left join lateral (select sum(amount_delta_cents)::numeric as amount_cents from public.installment_adjustments a
        where a.work_id=installment.work_id and a.installment_id=installment.id) adj on true
      left join lateral (select sum(amount_cents)::numeric as amount_cents from public.payment_allocations a
        where a.work_id=installment.work_id and a.installment_id=installment.id) alloc on true
      left join lateral (select new_due_on from public.installment_adjustments a
        where a.work_id=installment.work_id and a.installment_id=installment.id and a.new_due_on is not null
        order by a.created_at desc,a.id desc limit 1) latest_due on true
      where measurement.work_id=p_work_id and measurement.status in ('approved','cancelled')
      ) limited_payables
      where rn<=p_limit_per_contract
    ),'[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

alter function public.professional_overview(uuid, integer) owner to postgres;
revoke all on function public.professional_overview(uuid, integer) from public, anon;
grant execute on function public.professional_overview(uuid, integer) to authenticated;
