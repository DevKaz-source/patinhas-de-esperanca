#!/usr/bin/env bash
set -euo pipefail

# This script initializes an empty disposable database. Never accept a URI or remote host.
export PGHOST=127.0.0.1 PGUSER=postgres PGDATABASE=patinhas_ci PGCONNECT_TIMEOUT=5
: "${PGPORT:?Set the port of a disposable local PostgreSQL server}"
unset PGHOSTADDR PGSERVICE PGSERVICEFILE
psql_bin="${PSQL_BIN:-psql}"
run() { "$psql_bin" -X -v ON_ERROR_STOP=1 -At "$@"; }
cd "$(dirname "$0")/.."
[[ "$(run -c "select to_regclass('public.campaigns') is null and to_regnamespace('auth') is null")" == t ]] ||
  { echo "patinhas_ci must be empty" >&2; exit 1; }
run >/dev/null <<'SQL'
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role bypassrls; end if;
end; $$;
grant usage on schema public to anon,authenticated,service_role;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon,authenticated,service_role;
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
SQL
for sql in supabase/migrations/*.sql; do run -f "$sql" >/dev/null; done
run >/dev/null <<'SQL'
insert into public.campaigns(id,slug,animal_name,summary,story,guardian_name,contact_email,goal_cents)
values('11111111-1111-4111-8111-111111111111','fixture','Fixture','Fixture','Fixture','Fixture','fixture@example.invalid',5000);
insert into public.donations(id,campaign_id,amount_cents,method,access_token_hash,idempotency_key,request_fingerprint,live_mode)
values('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111',5000,'card',repeat('a',64),gen_random_uuid(),'fixture',false);
select public.apply_provider_payment('22222222-2222-4222-8222-222222222222','101','approved',5000,0,0,5000,now(),now(),'{"live_mode":false}');
SQL

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
reserve() {
  printf "select public.reserve_refund('22222222-2222-4222-8222-222222222222','101','%s',3000,null)->>'result';\n" "$1"
}
first=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa
second=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb
{
  printf 'begin;\nset role service_role;\n'
  reserve "$first"
  printf 'select pg_sleep(3);\ncommit;\n'
} | PGAPPNAME=patinhas_first run >"$tmp/first" &
holder=$!
sleeping=f
for _ in {1..80}; do
  sleeping="$(run -c "select exists(select 1 from pg_stat_activity where application_name='patinhas_first' and query like 'select pg_sleep%')")"
  [[ "$sleeping" == t ]] && break
  sleep .025
done
[[ "$sleeping" == t ]] || { wait "$holder"; echo "First connection never held reservation" >&2; exit 1; }
{ printf 'set role service_role;\n'; reserve "$second"; } | PGAPPNAME=patinhas_second run >"$tmp/second" &
challenger=$!
blocked=f
for _ in {1..40}; do
  blocked="$(run -c "select exists(select 1 from pg_stat_activity where application_name='patinhas_second' and wait_event_type='Lock')")"
  [[ "$blocked" == t ]] && break
  sleep .025
done
wait "$holder"
wait "$challenger"
[[ "$blocked" == t ]] || { echo "Second connection did not wait on the payment lock" >&2; exit 1; }
grep -qx reserved "$tmp/first"
grep -qx balance "$tmp/second"
reserve "$first" | run | grep -qx existing
[[ "$(run -c "select count(*) from public.refund_operations")" == 1 ]]
echo "PostgreSQL: simultaneous distinct keys serialized; one 3000 reservation and stable same-key replay."
