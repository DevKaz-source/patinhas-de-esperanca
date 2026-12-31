create table public.payment_webhook_queue (
  provider_payment_id text not null,
  live_mode boolean not null,
  receipt_id uuid not null,
  received_at timestamptz not null default now(),
  next_attempt_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts between 0 and 20),
  primary key (provider_payment_id,live_mode)
);
create index payment_webhook_due on public.payment_webhook_queue(live_mode,next_attempt_at);
alter table public.payment_webhook_queue enable row level security;
revoke all on public.payment_webhook_queue from public,anon,authenticated;
grant select,insert,update,delete on public.payment_webhook_queue to service_role;
