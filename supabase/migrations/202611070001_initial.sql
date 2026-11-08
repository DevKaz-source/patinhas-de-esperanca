-- Patinhas de Esperança. Amounts are integer BRL cents; never floating point.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique default 'patinhas-de-esperanca' check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null default 'Patinhas de Esperança' check (length(name) between 1 and 160),
  animal_name text,
  hero_title text not null default 'Uma pequena ajuda pode fazer uma grande diferença na vida dele.',
  summary text not null default '', story text not null default '', treatment_status text not null default '',
  guardian_name text not null default '', guardian_bio text not null default '', contact_email text not null default '',
  goal_cents bigint not null default 0 check (goal_cents between 0 and 100000000000),
  status text not null default 'draft' check (status in ('draft','active','paused','closed')),
  costs jsonb not null default '[]'::jsonb check (jsonb_typeof(costs) = 'array'),
  social_links jsonb not null default '{}'::jsonb check (jsonb_typeof(social_links) = 'object'),
  thank_you_message text not null default 'Obrigada por fazer parte desta corrente de cuidado.',
  funds_usage text not null default '', surplus_policy text not null default '', processor_fee_note text not null default '',
  privacy_contact text not null default '', privacy_retention text not null default '',
  og_title text not null default '', og_description text not null default '',
  show_donor_count boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','editor')), active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.campaign_media (
  id uuid primary key default gen_random_uuid(), campaign_id uuid not null references public.campaigns(id) on delete cascade,
  storage_path text not null unique check (storage_path !~ '(^/|\.\.)'),
  kind text not null check (kind in ('image','document')),
  caption text not null default '', alt text not null default '', sort_order integer not null default 0,
  is_cover boolean not null default false, is_public boolean not null default false,
  authorized boolean not null default false, redacted boolean not null default false,
  created_at timestamptz not null default now(),
  check (not is_cover or kind = 'image'),
  check (not is_public or (authorized and (kind = 'image' or redacted)))
);
create unique index one_cover_per_campaign on public.campaign_media(campaign_id) where is_cover;
create index campaign_media_order on public.campaign_media(campaign_id, sort_order, created_at);

create table public.donations (
  id uuid primary key default gen_random_uuid(), campaign_id uuid not null references public.campaigns(id),
  amount_cents bigint not null check (amount_cents between 100 and 10000000),
  donor_email text check (length(donor_email) <= 254), donor_name text check (length(donor_name) <= 160),
  is_anonymous boolean not null default true, public_name_consent boolean not null default false, public_amount_consent boolean not null default false,
  status text not null default 'created' check (status in ('created','pending','in_process','in_mediation','authorized','approved','rejected','cancelled','refunded','charged_back','expired','partially_refunded')),
  method text not null check (method in ('pix','card')),
  access_token_hash text not null check (access_token_hash ~ '^[a-f0-9]{64}$'),
  idempotency_key uuid not null unique, request_fingerprint text not null,
  provider_preference_id text unique, checkout_url text, pix_code text, pix_qr_base64 text, expires_at timestamptz,
  creation_claimed_at timestamptz, creation_error boolean not null default false, last_reconciled_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (not is_anonymous or not public_name_consent)
);
create index donations_campaign_created on public.donations(campaign_id, created_at desc);
create index donations_reconcile on public.donations(status, last_reconciled_at);

create table public.payment_transactions (
  id uuid primary key default gen_random_uuid(), donation_id uuid not null references public.donations(id),
  provider_payment_id text not null unique,
  status text not null check (status in ('pending','in_process','in_mediation','authorized','approved','rejected','cancelled','refunded','charged_back','expired')),
  amount_cents bigint not null check (amount_cents between 100 and 10000000),
  refunded_cents bigint not null default 0 check (refunded_cents >= 0 and refunded_cents <= amount_cents),
  fee_cents bigint not null default 0 check (fee_cents >= 0), net_cents bigint not null default 0 check (net_cents >= 0 and net_cents <= amount_cents),
  provider_updated_at timestamptz not null, approved_at timestamptz,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index payments_donation on public.payment_transactions(donation_id);
create index payments_approved on public.payment_transactions(approved_at) where status = 'approved';

create table public.campaign_updates (
  id uuid primary key default gen_random_uuid(), campaign_id uuid not null references public.campaigns(id) on delete cascade,
  title text not null check (length(title) between 1 and 200), body text not null,
  media_id uuid references public.campaign_media(id) on delete set null, published_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index updates_publication on public.campaign_updates(campaign_id, published_at desc);

create table public.expenses (
  id uuid primary key default gen_random_uuid(), campaign_id uuid not null references public.campaigns(id),
  title text not null check (length(title) between 1 and 200), category text not null default '',
  amount_cents bigint not null check (amount_cents between 1 and 100000000000), paid_at date,
  is_public boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index expenses_campaign_date on public.expenses(campaign_id, paid_at desc);
create table public.expense_documents (
  id uuid primary key default gen_random_uuid(), expense_id uuid not null references public.expenses(id) on delete cascade,
  media_id uuid not null references public.campaign_media(id) on delete cascade, unique(expense_id,media_id)
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(), actor_id uuid references auth.users(id) on delete set null,
  action text not null, entity_type text not null, entity_id text not null, details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_created on public.audit_logs(created_at desc);
create table public.site_settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
create table private.rate_limits (key text primary key, window_start timestamptz not null, hits integer not null);

create function private.is_admin(required_role text default 'editor') returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.admin_users where user_id = (select auth.uid()) and active and (required_role = 'editor' or role = 'owner'));
$$;
revoke all on function private.is_admin(text) from public;
grant execute on function private.is_admin(text) to authenticated;

create function private.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end;
$$;

create function private.audit_editorial_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare row_data jsonb; old_data jsonb;
begin
  row_data := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  old_data := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  -- Finance audit is append-only and never includes donor PII or secret tokens.
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
  values(auth.uid(),lower(tg_op),tg_table_name,coalesce(row_data->>'id',row_data->>'key',row_data->>'user_id'),
    case when tg_table_name in ('expenses','expense_documents') then jsonb_build_object('before',old_data,'after',row_data)
    else jsonb_build_object('changed_fields',(select coalesce(jsonb_agg(k),'[]'::jsonb) from jsonb_object_keys(row_data) k where old_data->k is distinct from row_data->k)) end);
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create function private.validate_publication() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'active' and (
    new.goal_cents <= 0 or nullif(btrim(new.animal_name),'') is null or nullif(btrim(new.summary),'') is null
    or nullif(btrim(new.story),'') is null or nullif(btrim(new.guardian_name),'') is null or nullif(btrim(new.contact_email),'') is null
    or nullif(btrim(new.funds_usage),'') is null or nullif(btrim(new.surplus_policy),'') is null
    or not exists(select 1 from public.campaign_media m where m.campaign_id = new.id and m.is_cover and m.is_public and m.authorized and m.kind = 'image')
  ) then raise exception 'Preencha os dados reais da campanha, a finalidade, a política de excedentes e publique uma foto de capa autorizada antes de ativar.' using errcode = '23514'; end if;
  return new;
end;
$$;
create trigger campaign_publication before insert or update on public.campaigns for each row execute function private.validate_publication();

create function private.validate_media_link() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'campaign_updates' and new.media_id is not null then
    if not exists(select 1 from public.campaign_media m where m.id = new.media_id and m.campaign_id = new.campaign_id and m.kind = 'image') then
      raise exception 'A imagem deve pertencer à mesma campanha.' using errcode = '23514';
    end if;
  elsif tg_table_name = 'expense_documents' then
    if not exists(select 1 from public.campaign_media m join public.expenses e on e.campaign_id = m.campaign_id where m.id = new.media_id and e.id = new.expense_id) then
      raise exception 'O comprovante deve pertencer à mesma campanha.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
create trigger update_media_link before insert or update on public.campaign_updates for each row execute function private.validate_media_link();
create trigger expense_media_link before insert or update on public.expense_documents for each row execute function private.validate_media_link();

do $$ declare tab text; begin
  foreach tab in array array['campaigns','donations','payment_transactions','campaign_updates','expenses','site_settings'] loop
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function private.touch_updated_at()',tab);
  end loop;
  foreach tab in array array['campaigns','campaign_media','campaign_updates','expenses','expense_documents','admin_users','site_settings'] loop
    execute format('create trigger audit_change after insert or update or delete on public.%I for each row execute function private.audit_editorial_change()',tab);
  end loop;
  foreach tab in array array['campaigns','campaign_media','donations','payment_transactions','campaign_updates','expenses','expense_documents','admin_users','audit_logs','site_settings'] loop
    execute format('alter table public.%I enable row level security',tab);
    execute format('revoke all on public.%I from anon, authenticated',tab);
    execute format('grant all on public.%I to service_role',tab);
  end loop;
end $$;

grant select on public.campaigns,public.campaign_media,public.campaign_updates,public.expenses,public.expense_documents to anon,authenticated;
grant insert,update,delete on public.campaigns,public.campaign_media,public.campaign_updates,public.expenses,public.expense_documents to authenticated;
grant select on public.admin_users,public.donations,public.payment_transactions,public.audit_logs to authenticated;
grant select,insert,update,delete on public.site_settings to authenticated;

create policy public_campaign on public.campaigns for select to anon,authenticated using (status in ('active','paused','closed'));
create policy public_media on public.campaign_media for select to anon,authenticated using (
  is_public and authorized and (kind = 'image' or redacted) and exists(select 1 from public.campaigns c where c.id = campaign_id and c.status in ('active','paused','closed'))
);
create policy public_updates on public.campaign_updates for select to anon,authenticated using (
  published_at is not null and published_at <= now() and exists(select 1 from public.campaigns c where c.id = campaign_id and c.status in ('active','paused','closed'))
);
create policy public_expenses on public.expenses for select to anon,authenticated using (
  is_public and exists(select 1 from public.campaigns c where c.id = campaign_id and c.status in ('active','paused','closed'))
);
create policy public_expense_documents on public.expense_documents for select to anon,authenticated using (
  exists(select 1 from public.expenses e where e.id = expense_id and e.is_public) and exists(select 1 from public.campaign_media m where m.id = media_id and m.is_public and m.authorized and (m.kind = 'image' or m.redacted))
);

do $$ declare tab text; begin
  foreach tab in array array['campaigns','campaign_media','campaign_updates','expenses','expense_documents'] loop
    execute format('create policy admin_editorial on public.%I for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))',tab);
  end loop;
end $$;
create policy own_admin on public.admin_users for select to authenticated using (user_id = (select auth.uid()));
create policy owner_donations on public.donations for select to authenticated using ((select private.is_admin('owner')));
create policy owner_payments on public.payment_transactions for select to authenticated using ((select private.is_admin('owner')));
create policy owner_audit on public.audit_logs for select to authenticated using ((select private.is_admin('owner')));
create policy owner_settings on public.site_settings for all to authenticated using ((select private.is_admin('owner'))) with check ((select private.is_admin('owner')));

-- No client (including an authenticated owner) can insert/update financial rows,
-- alter authorization, append or edit audit history, or read storage directly.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('campaign-media','campaign-media',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create function public.campaign_totals(campaign_uuid uuid)
returns table(raised_cents bigint,donation_count bigint,refunded_cents bigint,fee_cents bigint,net_cents bigint)
language sql stable security definer set search_path = '' as $$
  select
    coalesce(sum(case when p.status = 'approved' then greatest(p.amount_cents-p.refunded_cents,0) else 0 end),0)::bigint,
    count(distinct case when p.status = 'approved' and p.amount_cents > p.refunded_cents then d.id end),
    coalesce(sum(case when p.status = 'refunded' then p.amount_cents else p.refunded_cents end),0)::bigint,
    coalesce(sum(case when p.status = 'approved' then p.fee_cents else 0 end),0)::bigint,
    coalesce(sum(case when p.status = 'approved' then least(p.net_cents,greatest(p.amount_cents-p.refunded_cents,0)) else 0 end),0)::bigint
  from public.donations d join public.payment_transactions p on p.donation_id=d.id
  where d.campaign_id=campaign_uuid and exists(select 1 from public.campaigns c where c.id=campaign_uuid and (c.status in ('active','paused','closed') or private.is_admin()));
$$;
revoke all on function public.campaign_totals(uuid) from public,anon,authenticated;
grant execute on function public.campaign_totals(uuid) to anon,authenticated,service_role;

create function public.consume_rate_limit(p_key text,p_limit integer,p_window_seconds integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare used integer; bucket timestamptz;
begin
  if p_limit < 1 or p_window_seconds < 1 or p_window_seconds > 86400 or length(p_key) <> 64 then raise exception 'Invalid limit parameters'; end if;
  bucket := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into private.rate_limits(key,window_start,hits) values(p_key,bucket,1)
  on conflict(key) do update set window_start=excluded.window_start,hits=case when private.rate_limits.window_start=excluded.window_start then private.rate_limits.hits+1 else 1 end
  returning hits into used;
  -- Bounded opportunistic cleanup, with no IP or donor information retained.
  delete from private.rate_limits where key in (select key from private.rate_limits where window_start < now()-interval '2 days' limit 100);
  return used <= p_limit;
end;
$$;
revoke all on function public.consume_rate_limit(text,integer,integer) from public,anon,authenticated;
grant execute on function public.consume_rate_limit(text,integer,integer) to service_role;

create function public.claim_donation_creation(p_donation_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare claimed uuid;
begin
  update public.donations set creation_claimed_at=now(),creation_error=false
  where id=p_donation_id and checkout_url is null and pix_code is null
    and (creation_claimed_at is null or creation_claimed_at < now()-interval '90 seconds')
  returning id into claimed;
  return claimed is not null;
end;
$$;
revoke all on function public.claim_donation_creation(uuid) from public,anon,authenticated;
grant execute on function public.claim_donation_creation(uuid) to service_role;

create function public.apply_provider_payment(
  p_donation_id uuid,p_provider_payment_id text,p_status text,p_amount_cents bigint,p_refunded_cents bigint,
  p_fee_cents bigint,p_net_cents bigint,p_provider_updated_at timestamptz,p_approved_at timestamptz,p_metadata jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare donation public.donations%rowtype; previous public.payment_transactions%rowtype; next_status text;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_provider_payment_id,0));
  select * into donation from public.donations where id=p_donation_id for update;
  if not found then raise exception 'Donation does not exist' using errcode='23503'; end if;
  if p_amount_cents is distinct from donation.amount_cents or p_provider_updated_at is null then raise exception 'Invalid authoritative payment amount or timestamp' using errcode='23514'; end if;
  select * into previous from public.payment_transactions where provider_payment_id=p_provider_payment_id for update;
  if found then
    if previous.donation_id <> p_donation_id then raise exception 'Payment associated with another donation' using errcode='23514'; end if;
    if previous.provider_updated_at >= p_provider_updated_at then return jsonb_build_object('applied',false,'reason','duplicate_or_stale'); end if;
    if previous.status = 'charged_back' and p_status <> 'charged_back' then return jsonb_build_object('applied',false,'reason','chargeback_terminal'); end if;
    if p_refunded_cents < previous.refunded_cents then raise exception 'Refund amount cannot decrease' using errcode='23514'; end if;
  end if;
  insert into public.payment_transactions(donation_id,provider_payment_id,status,amount_cents,refunded_cents,fee_cents,net_cents,provider_updated_at,approved_at,metadata)
  values(p_donation_id,p_provider_payment_id,p_status,p_amount_cents,p_refunded_cents,p_fee_cents,p_net_cents,p_provider_updated_at,p_approved_at,coalesce(p_metadata,'{}'::jsonb))
  on conflict(provider_payment_id) do update set status=excluded.status,amount_cents=excluded.amount_cents,refunded_cents=excluded.refunded_cents,
    fee_cents=excluded.fee_cents,net_cents=excluded.net_cents,provider_updated_at=excluded.provider_updated_at,approved_at=excluded.approved_at,metadata=excluded.metadata;
  select case
    when bool_or(status='approved' and refunded_cents < amount_cents) then case when bool_or(refunded_cents>0) then 'partially_refunded' else 'approved' end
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
revoke all on function public.apply_provider_payment(uuid,text,text,bigint,bigint,bigint,bigint,timestamptz,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.apply_provider_payment(uuid,text,text,bigint,bigint,bigint,bigint,timestamptz,timestamptz,jsonb) to service_role;

create function public.set_campaign_cover(p_campaign_id uuid,p_media_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Forbidden' using errcode='42501'; end if;
  perform 1 from public.campaigns where id=p_campaign_id for update;
  if not exists(select 1 from public.campaign_media where id=p_media_id and campaign_id=p_campaign_id and kind='image' and authorized and is_public) then raise exception 'A capa precisa ser uma imagem pública autorizada.' using errcode='23514'; end if;
  update public.campaign_media set is_cover=false where campaign_id=p_campaign_id and is_cover;
  update public.campaign_media set is_cover=true where id=p_media_id;
end;
$$;
revoke all on function public.set_campaign_cover(uuid,uuid) from public,anon,authenticated;
grant execute on function public.set_campaign_cover(uuid,uuid) to authenticated;

create function public.reorder_campaign_media(p_campaign_id uuid,p_media_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare total integer;
begin
  if not private.is_admin() then raise exception 'Forbidden' using errcode='42501'; end if;
  perform 1 from public.campaigns where id=p_campaign_id for update;
  select count(*) into total from public.campaign_media where campaign_id=p_campaign_id;
  if coalesce(cardinality(p_media_ids),0) <> total or (select count(distinct x) from unnest(p_media_ids) x) <> total
    or exists(select 1 from unnest(p_media_ids) x where not exists(select 1 from public.campaign_media where id=x and campaign_id=p_campaign_id))
  then raise exception 'A lista de mídias mudou. Atualize a página.' using errcode='23514'; end if;
  update public.campaign_media m set sort_order=(o.ordinality-1)::integer from unnest(p_media_ids) with ordinality o(id,ordinality) where m.id=o.id;
end;
$$;
revoke all on function public.reorder_campaign_media(uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.reorder_campaign_media(uuid,uuid[]) to authenticated;

-- This is an empty unpublished configuration, not a demonstration campaign.
insert into public.campaigns(slug) values('patinhas-de-esperanca');

revoke all on all functions in schema private from public;
grant execute on function private.is_admin(text) to authenticated;
