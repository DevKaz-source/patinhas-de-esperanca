create table public.refund_operations (
  id uuid primary key default gen_random_uuid(), donation_id uuid not null references public.donations(id),
  provider_payment_id text not null, idempotency_key uuid not null unique,
  amount_cents bigint not null check (amount_cents > 0), actor_id uuid references auth.users(id) on delete set null,
  provider_refund_id text, status text not null default 'requested' check(status in ('requested','approved','pending','rejected','failed','completed')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index refund_donation on public.refund_operations(donation_id,created_at desc);
alter table public.refund_operations enable row level security;
revoke all on public.refund_operations from anon,authenticated;
grant select on public.refund_operations to authenticated;
grant all on public.refund_operations to service_role;
create policy owner_refund_read on public.refund_operations for select to authenticated using ((select private.is_admin('owner')));
create trigger touch_updated_at before update on public.refund_operations for each row execute function private.touch_updated_at();

create function public.admin_dashboard(p_campaign_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare output jsonb;
begin
  if not private.is_admin() then raise exception 'Forbidden' using errcode='42501'; end if;
  select jsonb_build_object(
    'pending_count',(select count(*) from public.donations where campaign_id=p_campaign_id and status in ('created','pending','in_process','authorized','in_mediation')),
    'refunded_cents',(select coalesce(sum(case when p.status='refunded' then p.amount_cents else p.refunded_cents end),0) from public.payment_transactions p join public.donations d on d.id=p.donation_id where d.campaign_id=p_campaign_id),
    'daily',(select coalesce(jsonb_agg(jsonb_build_object('date',daily.day,'amount_cents',daily.amount_cents) order by daily.day),'[]'::jsonb) from (
      select day::date as day,coalesce(sum(case when p.status='approved' then greatest(p.amount_cents-p.refunded_cents,0) else 0 end),0) as amount_cents
      from generate_series((now() at time zone 'America/Cuiaba')::date-29,(now() at time zone 'America/Cuiaba')::date,interval '1 day') day
      left join public.payment_transactions p on (p.approved_at at time zone 'America/Cuiaba')::date=day::date and p.donation_id in (select id from public.donations where campaign_id=p_campaign_id)
      group by day::date
    ) daily)
  ) into output;
  return output;
end;
$$;
revoke all on function public.admin_dashboard(uuid) from public,anon,authenticated;
grant execute on function public.admin_dashboard(uuid) to authenticated;

create function public.save_expense_with_documents(p_expense jsonb,p_media_ids uuid[]) returns uuid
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
    or exists(select 1 from unnest(p_media_ids) x where not exists(select 1 from public.campaign_media where id=x and campaign_id=campaign_uuid))
    then raise exception 'Documentos inválidos para esta despesa.' using errcode='23514'; end if;
  was_public := coalesce((p_expense->>'is_public')::boolean,false);
  if was_public and (
    nullif(p_expense->>'paid_at','') is null or media_count=0
    or exists(select 1 from public.campaign_media where id=any(p_media_ids) and (not authorized or not is_public or (kind='document' and not redacted)))
  ) then raise exception 'Despesas públicas precisam de data de pagamento e comprovantes públicos autorizados e revisados.' using errcode='23514'; end if;
  insert into public.expenses(id,campaign_id,title,category,amount_cents,paid_at,is_public)
  values(expense_uuid,campaign_uuid,p_expense->>'title',coalesce(p_expense->>'category',''),(p_expense->>'amount_cents')::bigint,nullif(p_expense->>'paid_at','')::date,was_public)
  on conflict(id) do update set title=excluded.title,category=excluded.category,amount_cents=excluded.amount_cents,paid_at=excluded.paid_at,is_public=excluded.is_public;
  delete from public.expense_documents where expense_id=expense_uuid;
  insert into public.expense_documents(expense_id,media_id) select expense_uuid,x from unnest(p_media_ids) x;
  return expense_uuid;
end;
$$;
revoke all on function public.save_expense_with_documents(jsonb,uuid[]) from public,anon,authenticated;
grant execute on function public.save_expense_with_documents(jsonb,uuid[]) to authenticated;

revoke all on private.rate_limits from public,anon,authenticated;
alter table private.rate_limits enable row level security;

-- Deferred checks allow atomic replacement of attachments/covers, while a direct
-- authenticated Data API edit cannot publish an undocumented expense.
create function private.validate_published_expenses() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from public.expenses e where e.is_public and (
    e.paid_at is null or not exists(select 1 from public.expense_documents ed join public.campaign_media m on m.id=ed.media_id where ed.expense_id=e.id and m.is_public and m.authorized and (m.kind='image' or m.redacted))
    or exists(select 1 from public.expense_documents ed join public.campaign_media m on m.id=ed.media_id where ed.expense_id=e.id and (not m.is_public or not m.authorized or (m.kind='document' and not m.redacted)))
  )) then raise exception 'Despesas públicas precisam de pagamento e comprovantes autorizados.' using errcode='23514'; end if;
  return null;
end;
$$;
create constraint trigger verified_public_expense after insert or update on public.expenses deferrable initially deferred for each row execute function private.validate_published_expenses();
create constraint trigger verified_expense_documents after insert or update or delete on public.expense_documents deferrable initially deferred for each row execute function private.validate_published_expenses();
create constraint trigger verified_expense_media after update or delete on public.campaign_media deferrable initially deferred for each row execute function private.validate_published_expenses();

create function private.validate_active_cover() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from public.campaigns c where c.status='active' and not exists(select 1 from public.campaign_media m where m.campaign_id=c.id and m.kind='image' and m.is_cover and m.is_public and m.authorized)) then
    raise exception 'Troque a capa ou pause a campanha antes de remover sua imagem principal.' using errcode='23514';
  end if;
  return null;
end;
$$;
create constraint trigger preserve_active_cover after update or delete on public.campaign_media deferrable initially deferred for each row execute function private.validate_active_cover();
revoke all on all functions in schema private from public;
grant execute on function private.is_admin(text) to authenticated;
