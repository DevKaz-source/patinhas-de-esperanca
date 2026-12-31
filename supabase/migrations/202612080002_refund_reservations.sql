alter table public.refund_operations
  add column reflected_at timestamptz,
  add column submission_started_at timestamptz,
  add column last_submission_at timestamptz;
-- Historical rows without an ID may have been sent; do not assume that they are new.
update public.refund_operations set submission_started_at=created_at,last_submission_at=created_at
where provider_refund_id is null and status in ('requested','pending','in_process','approved','completed');
create index refund_unsettled_by_payment
  on public.refund_operations(provider_payment_id) where reflected_at is null
    and status not in ('rejected','failed');

create function public.reserve_refund(
  p_donation_id uuid,p_payment_id text,p_idempotency_key uuid,p_amount_cents bigint,p_actor_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare tx public.payment_transactions%rowtype; operation public.refund_operations%rowtype; held numeric;
begin
  -- Same payment lock order as apply_provider_payment; different keys still share the balance.
  perform pg_advisory_xact_lock(hashtextextended(p_payment_id,0));
  select * into operation from public.refund_operations where idempotency_key=p_idempotency_key;
  if found then
    if operation.donation_id<>p_donation_id or operation.provider_payment_id<>p_payment_id or operation.amount_cents<>p_amount_cents then
      return jsonb_build_object('result','conflict');
    end if;
    return jsonb_build_object('result','existing','operation',to_jsonb(operation));
  end if;
  select * into tx from public.payment_transactions
    where provider_payment_id=p_payment_id and donation_id=p_donation_id for update;
  if not found or tx.status<>'approved' or p_amount_cents<=0 or p_amount_cents is null then
    return jsonb_build_object('result','balance');
  end if;
  select coalesce(sum(amount_cents),0) into held from public.refund_operations
    where provider_payment_id=p_payment_id and reflected_at is null and status not in ('rejected','failed');
  if p_amount_cents > tx.amount_cents-tx.refunded_cents-held then
    return jsonb_build_object('result','balance');
  end if;
  insert into public.refund_operations(donation_id,provider_payment_id,idempotency_key,amount_cents,actor_id,status)
  values(p_donation_id,p_payment_id,p_idempotency_key,p_amount_cents,p_actor_id,'requested')
  on conflict(idempotency_key) do nothing returning * into operation;
  if not found then return jsonb_build_object('result','conflict'); end if;
  return jsonb_build_object('result','reserved','operation',to_jsonb(operation));
end;
$$;

create function public.claim_refund_submission(p_idempotency_key uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.refund_operations
    set submission_started_at=coalesce(submission_started_at,now()),last_submission_at=now()
  where idempotency_key=p_idempotency_key and provider_refund_id is null and status='requested'
    and (last_submission_at is null or last_submission_at<now()-interval '90 seconds')
    and (submission_started_at is null or submission_started_at>now()-interval '15 minutes');
  return found;
end;
$$;

create function public.record_refund_observation(p_idempotency_key uuid,p_refund_id text,p_status text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.refund_operations set provider_refund_id=p_refund_id,
    status=case
      when status in ('approved','completed','rejected','failed') then status
      else p_status end
  where idempotency_key=p_idempotency_key
    and (provider_refund_id is null or provider_refund_id=p_refund_id);
  return found;
end;
$$;

revoke all on function public.reserve_refund(uuid,text,uuid,bigint,uuid),public.claim_refund_submission(uuid),public.record_refund_observation(uuid,text,text) from public,anon,authenticated;
grant execute on function public.reserve_refund(uuid,text,uuid,bigint,uuid),public.claim_refund_submission(uuid),public.record_refund_observation(uuid,text,text) to service_role;

create function public.mark_refunds_reflected(
  p_payment_id text,p_observed_refunded_cents bigint,p_refunds jsonb
) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_payment_id,0));
  -- apply_provider_payment can ignore a stale snapshot. Never release a hold unless
  -- the persisted payment has caught up to the same authoritative aggregate.
  if p_observed_refunded_cents is null or not exists(
    select 1 from public.payment_transactions t
    where t.provider_payment_id=p_payment_id and t.refunded_cents>=p_observed_refunded_cents
  ) then return; end if;
  update public.refund_operations r set reflected_at=now()
  from jsonb_to_recordset(p_refunds) as verified(id text, amount_cents bigint)
  where r.provider_payment_id=p_payment_id and r.provider_refund_id=verified.id
    and r.amount_cents=verified.amount_cents and r.reflected_at is null;
end;
$$;
revoke all on function public.mark_refunds_reflected(text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.mark_refunds_reflected(text,bigint,jsonb) to service_role;

create unique index audit_multiple_approved_payments_once on public.audit_logs(entity_id)
where action='multiple_approved_payments' and entity_type='donations';
create function private.detect_multiple_approved_payments()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status='approved' and exists(
    select 1 from public.payment_transactions p
    where p.donation_id=new.donation_id and p.provider_payment_id<>new.provider_payment_id
      and (p.approved_at is not null or p.status in ('approved','refunded','charged_back'))
  ) then
    insert into public.audit_logs(action,entity_type,entity_id,details)
      values('multiple_approved_payments','donations',new.donation_id::text,'{}') on conflict do nothing;
  end if;
  return new;
end;
$$;
revoke all on function private.detect_multiple_approved_payments() from public,anon,authenticated;
create trigger detect_multiple_approved_payments after insert or update of status
on public.payment_transactions for each row execute function private.detect_multiple_approved_payments();
