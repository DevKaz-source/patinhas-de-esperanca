-- Only this explicitly public key can be read without administrative access.
grant select on public.site_settings to anon;
create policy public_site_copy on public.site_settings for select to anon,authenticated
using (key='public_copy' and exists(select 1 from public.campaigns where status in ('active','paused','closed')));
insert into public.site_settings(key,value) values('public_copy','{}') on conflict(key) do nothing;
