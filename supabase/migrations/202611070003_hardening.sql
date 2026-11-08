-- Keep sandbox activity separate from live money and make publication rules
-- enforceable even when an authorized editor uses the Supabase Data API.
alter table public.donations add column live_mode boolean not null default false;
update public.donations d set live_mode=true where exists (
  select 1 from public.payment_transactions p where p.donation_id=d.id and p.metadata->>'live_mode'='true'
);
create index donations_environment_reconcile on public.donations(live_mode,last_reconciled_at);

alter table public.campaign_media add column purpose text not null default 'gallery' check(purpose in ('gallery','document'));
update public.campaign_media set purpose='document' where kind='document';
alter table public.campaign_media add constraint document_media_review check(not is_public or purpose<>'document' or redacted);
alter table public.campaign_media add constraint image_cover_only check(not is_cover or (kind='image' and purpose='gallery'));
alter table public.campaign_media add constraint pdf_document_only check(kind<>'document' or purpose='document');

alter table public.refund_operations drop constraint refund_operations_status_check;
alter table public.refund_operations add constraint refund_operations_status_check check(status in ('requested','approved','pending','in_process','rejected','failed','completed'));

create or replace function private.validate_publication() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status <> 'draft' and (
    new.goal_cents < 100 or nullif(btrim(new.animal_name),'') is null or nullif(btrim(new.summary),'') is null
    or nullif(btrim(new.story),'') is null or nullif(btrim(new.guardian_name),'') is null or nullif(btrim(new.contact_email),'') is null
    or nullif(btrim(new.funds_usage),'') is null or nullif(btrim(new.surplus_policy),'') is null
    or nullif(btrim(new.privacy_contact),'') is null or nullif(btrim(new.privacy_retention),'') is null
    or nullif(btrim(new.processor_fee_note),'') is null or jsonb_array_length(new.costs)=0
  ) then raise exception 'Preencha os dados reais, custos, taxas, privacidade e política de excedentes antes de publicar.' using errcode='23514'; end if;
  if new.status <> 'draft' and (
    exists(select 1 from jsonb_array_elements(new.costs) c where jsonb_typeof(c)<>'object'
      or nullif(btrim(c->>'label'),'') is null or jsonb_typeof(c->'amount_cents') is distinct from 'number'
      or (c->>'amount_cents')!~'^[0-9]+$')
    or not exists(select 1 from jsonb_array_elements(new.costs) c where (c->>'amount_cents')::numeric>0)
  ) then raise exception 'Informe um detalhamento válido dos custos reais em centavos.' using errcode='23514'; end if;
  if new.status='active' and not exists(select 1 from public.campaign_media m where m.campaign_id=new.id and m.is_cover and m.is_public and m.authorized and m.kind='image' and m.purpose='gallery') then
    raise exception 'Publique uma foto de capa autorizada antes de ativar.' using errcode='23514';
  end if;
  return new;
end;
$$;

drop policy public_media on public.campaign_media;
create policy public_media on public.campaign_media for select to anon,authenticated using (
  is_public and authorized and (purpose='gallery' or redacted)
  and exists(select 1 from public.campaigns c where c.id=campaign_id and c.status in ('active','paused','closed'))
);
drop policy public_expense_documents on public.expense_documents;
create policy public_expense_documents on public.expense_documents for select to anon,authenticated using (
  exists(select 1 from public.expenses e where e.id=expense_id and e.is_public)
  and exists(select 1 from public.campaign_media m where m.id=media_id and m.purpose='document' and m.is_public and m.authorized and m.redacted)
);

create or replace function public.campaign_totals(campaign_uuid uuid)
returns table(raised_cents bigint,donation_count bigint,refunded_cents bigint,fee_cents bigint,net_cents bigint)
language sql stable security definer set search_path = '' as $$
  select
    coalesce(sum(case when p.status='approved' then greatest(p.amount_cents-p.refunded_cents,0) else 0 end),0)::bigint,
    case when exists(select 1 from public.campaigns c where c.id=campaign_uuid and c.show_donor_count)
      or private.is_admin() or current_setting('role',true)='service_role'
      then count(distinct case when p.status='approved' and p.amount_cents>p.refunded_cents then d.id end) else 0 end,
    coalesce(sum(case when p.status='refunded' then p.amount_cents else p.refunded_cents end),0)::bigint,
    coalesce(sum(case when p.status='approved' then p.fee_cents else 0 end),0)::bigint,
    coalesce(sum(case when p.status='approved' then least(p.net_cents,greatest(p.amount_cents-p.refunded_cents,0)) else 0 end),0)::bigint
  from public.donations d join public.payment_transactions p on p.donation_id=d.id
  where d.campaign_id=campaign_uuid and d.live_mode and p.metadata->>'live_mode'='true'
    and exists(select 1 from public.campaigns c where c.id=campaign_uuid and (c.status in ('active','paused','closed') or private.is_admin()));
$$;

create function public.public_supporters(campaign_uuid uuid)
returns table(display_name text,amount_cents bigint)
language sql stable security definer set search_path = '' as $$
  select case when d.public_name_consent and not d.is_anonymous then d.donor_name else null end,
    case when d.public_amount_consent then sum(p.amount_cents-p.refunded_cents)::bigint else null end
  from public.donations d join public.payment_transactions p on p.donation_id=d.id
  where d.campaign_id=campaign_uuid and d.live_mode and p.metadata->>'live_mode'='true'
    and p.status='approved' and p.amount_cents>p.refunded_cents
    and ((d.public_name_consent and not d.is_anonymous and nullif(btrim(d.donor_name),'') is not null) or d.public_amount_consent)
    and exists(select 1 from public.campaigns c where c.id=campaign_uuid and c.status in ('active','paused','closed'))
  group by d.id order by d.created_at desc limit 50;
$$;
revoke all on function public.public_supporters(uuid) from public,anon,authenticated;
grant execute on function public.public_supporters(uuid) to anon,authenticated,service_role;

create or replace function public.admin_dashboard(p_campaign_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare output jsonb;
begin
  if not private.is_admin() then raise exception 'Forbidden' using errcode='42501'; end if;
  select jsonb_build_object(
    'pending_count',(select count(*) from public.donations where campaign_id=p_campaign_id and live_mode and status in ('created','pending','in_process','authorized','in_mediation')),
    'refunded_cents',(select coalesce(sum(case when p.status='refunded' then p.amount_cents else p.refunded_cents end),0) from public.payment_transactions p join public.donations d on d.id=p.donation_id where d.campaign_id=p_campaign_id and d.live_mode and p.metadata->>'live_mode'='true'),
    'daily',(select coalesce(jsonb_agg(jsonb_build_object('date',daily.day,'amount_cents',daily.amount_cents) order by daily.day),'[]'::jsonb) from (
      select day::date as day,coalesce(sum(case when p.status='approved' then greatest(p.amount_cents-p.refunded_cents,0) else 0 end),0) as amount_cents
      from generate_series((now() at time zone 'America/Cuiaba')::date-29,(now() at time zone 'America/Cuiaba')::date,interval '1 day') day
      left join public.payment_transactions p on (p.approved_at at time zone 'America/Cuiaba')::date=day::date and p.metadata->>'live_mode'='true' and p.donation_id in (select id from public.donations where campaign_id=p_campaign_id and live_mode)
      group by day::date
    ) daily)
  ) into output;
  return output;
end;
$$;

create or replace function public.save_expense_with_documents(p_expense jsonb,p_media_ids uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare expense_uuid uuid; campaign_uuid uuid; media_count integer; was_public boolean;
begin
  if not private.is_admin() then raise exception 'Forbidden' using errcode='42501'; end if;
  campaign_uuid := (p_expense->>'campaign_id')::uuid;
  expense_uuid := coalesce(nullif(p_expense->>'id','')::uuid,gen_random_uuid());
  perform 1 from public.campaigns where id=campaign_uuid for update;
  if not found then raise exception 'Campaign does not exist' using errcode='23503'; end if;
  if exists(select 1 from public.expenses where id=expense_uuid and campaign_id<>campaign_uuid) then raise exception 'Expense campaign mismatch' using errcode='23514'; end if;
  media_count := coalesce(cardinality(p_media_ids),0);
  if (select count(distinct x) from unnest(p_media_ids) x) <> media_count
    or exists(select 1 from unnest(p_media_ids) x where not exists(select 1 from public.campaign_media where id=x and campaign_id=campaign_uuid and purpose='document'))
    then raise exception 'Comprovantes inválidos para esta despesa.' using errcode='23514'; end if;
  was_public := coalesce((p_expense->>'is_public')::boolean,false);
  if was_public and (
    nullif(p_expense->>'paid_at','') is null or media_count=0
    or exists(select 1 from public.campaign_media where id=any(p_media_ids) and (not authorized or not is_public or not redacted))
  ) then raise exception 'Despesas públicas precisam de data de pagamento e comprovantes públicos autorizados e revisados.' using errcode='23514'; end if;
  insert into public.expenses(id,campaign_id,title,category,amount_cents,paid_at,is_public)
  values(expense_uuid,campaign_uuid,p_expense->>'title',coalesce(p_expense->>'category',''),(p_expense->>'amount_cents')::bigint,nullif(p_expense->>'paid_at','')::date,was_public)
  on conflict(id) do update set title=excluded.title,category=excluded.category,amount_cents=excluded.amount_cents,paid_at=excluded.paid_at,is_public=excluded.is_public;
  delete from public.expense_documents where expense_id=expense_uuid;
  insert into public.expense_documents(expense_id,media_id) select expense_uuid,x from unnest(p_media_ids) x;
  return expense_uuid;
end;
$$;

create or replace function private.validate_published_expenses() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from public.expenses e where e.is_public and (
    e.paid_at is null or not exists(select 1 from public.expense_documents ed join public.campaign_media m on m.id=ed.media_id where ed.expense_id=e.id and m.purpose='document' and m.is_public and m.authorized and m.redacted)
    or exists(select 1 from public.expense_documents ed join public.campaign_media m on m.id=ed.media_id where ed.expense_id=e.id and (m.purpose<>'document' or not m.is_public or not m.authorized or not m.redacted))
  )) then raise exception 'Despesas públicas precisam de pagamento e comprovantes autorizados e revisados.' using errcode='23514'; end if;
  return null;
end;
$$;

create or replace function public.apply_provider_payment(
  p_donation_id uuid,p_provider_payment_id text,p_status text,p_amount_cents bigint,p_refunded_cents bigint,
  p_fee_cents bigint,p_net_cents bigint,p_provider_updated_at timestamptz,p_approved_at timestamptz,p_metadata jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare donation public.donations%rowtype; previous public.payment_transactions%rowtype; next_status text; old_rank integer; new_rank integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_provider_payment_id,0));
  select * into donation from public.donations where id=p_donation_id for update;
  if not found then raise exception 'Donation does not exist' using errcode='23503'; end if;
  if p_amount_cents is distinct from donation.amount_cents or p_provider_updated_at is null then raise exception 'Invalid authoritative payment amount or timestamp' using errcode='23514'; end if;
  if p_metadata->>'live_mode' is distinct from donation.live_mode::text then raise exception 'Payment environment mismatch' using errcode='23514'; end if;
  select * into previous from public.payment_transactions where provider_payment_id=p_provider_payment_id for update;
  if found then
    if previous.donation_id <> p_donation_id then raise exception 'Payment associated with another donation' using errcode='23514'; end if;
    if previous.provider_updated_at > p_provider_updated_at then return jsonb_build_object('applied',false,'reason','duplicate_or_stale'); end if;
    if previous.status='charged_back' and p_status<>'charged_back' then return jsonb_build_object('applied',false,'reason','chargeback_terminal'); end if;
    -- Chargebacks always remove spendable revenue, even when the provider omits
    -- a previously reported partial-refund amount from the new resource.
    if p_status='charged_back' then p_refunded_cents := greatest(p_refunded_cents,previous.refunded_cents); end if;
    if p_refunded_cents < previous.refunded_cents then raise exception 'Refund amount cannot decrease' using errcode='23514'; end if;
    if previous.provider_updated_at=p_provider_updated_at then
      -- Providers may coalesce updates into one timestamp. Exact repeats are
      -- ignored; equal timestamps can advance approval/refunds but never roll
      -- back a safer final/withheld state into spendable revenue.
      old_rank := case previous.status when 'charged_back' then 4 when 'refunded' then 3 when 'in_mediation' then 2 when 'cancelled' then 2 when 'rejected' then 2 when 'expired' then 2 when 'approved' then 1 else 0 end;
      new_rank := case p_status when 'charged_back' then 4 when 'refunded' then 3 when 'in_mediation' then 2 when 'cancelled' then 2 when 'rejected' then 2 when 'expired' then 2 when 'approved' then 1 else 0 end;
      if new_rank<old_rank or (new_rank=old_rank and p_refunded_cents<=previous.refunded_cents) then
        return jsonb_build_object('applied',false,'reason','duplicate_or_stale');
      end if;
    end if;
  end if;
  insert into public.payment_transactions(donation_id,provider_payment_id,status,amount_cents,refunded_cents,fee_cents,net_cents,provider_updated_at,approved_at,metadata)
  values(p_donation_id,p_provider_payment_id,p_status,p_amount_cents,p_refunded_cents,p_fee_cents,p_net_cents,p_provider_updated_at,p_approved_at,coalesce(p_metadata,'{}'::jsonb))
  on conflict(provider_payment_id) do update set status=excluded.status,amount_cents=excluded.amount_cents,refunded_cents=excluded.refunded_cents,
    fee_cents=excluded.fee_cents,net_cents=excluded.net_cents,provider_updated_at=excluded.provider_updated_at,approved_at=excluded.approved_at,metadata=excluded.metadata;
  select case
    when bool_or(status='approved' and refunded_cents<amount_cents) then case when bool_or(refunded_cents>0) then 'partially_refunded' else 'approved' end
    when bool_or(status='charged_back') then 'charged_back'
    when bool_or(status='refunded' or refunded_cents=amount_cents) then 'refunded'
    when bool_or(status='in_mediation') then 'in_mediation'
    when bool_or(status in ('pending','in_process','authorized')) then 'pending'
    else p_status end into next_status
  from public.payment_transactions where donation_id=p_donation_id;
  update public.donations set status=next_status,last_reconciled_at=now() where id=p_donation_id;
  insert into public.audit_logs(action,entity_type,entity_id,details) values('provider_payment_sync','payment_transactions',p_provider_payment_id,
    jsonb_build_object('donation_id',p_donation_id,'previous_status',previous.status,'status',p_status,'amount_cents',p_amount_cents,'refunded_cents',p_refunded_cents,'provider_updated_at',p_provider_updated_at));
  return jsonb_build_object('applied',true,'status',next_status);
end;
$$;

create function public.expire_donation(p_donation_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare expired_id uuid;
begin
  perform 1 from public.donations where id=p_donation_id for update;
  update public.donations d set status='expired'
  where d.id=p_donation_id and d.status in ('created','pending') and d.expires_at<=now()
    and not exists(select 1 from public.payment_transactions p where p.donation_id=d.id and p.status in ('approved','authorized','in_process','in_mediation'))
  returning id into expired_id;
  if expired_id is not null then insert into public.audit_logs(action,entity_type,entity_id,details) values('payment_expired','donations',expired_id::text,'{}'); end if;
  return expired_id is not null;
end;
$$;
revoke all on function public.expire_donation(uuid) from public,anon,authenticated;
grant execute on function public.expire_donation(uuid) to service_role;
revoke all on all functions in schema private from public;
grant execute on function private.is_admin(text) to authenticated;
