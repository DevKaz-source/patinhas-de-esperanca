-- RLS still gates which rows are published. Anonymous callers now receive
-- only the columns used by the public application or its policy predicates.
revoke select on public.campaigns, public.campaign_media, public.campaign_updates,
  public.expenses, public.expense_documents, public.site_settings from public, anon;
grant select (id,slug,name,animal_name,hero_title,summary,story,treatment_status,
  guardian_name,guardian_bio,contact_email,goal_cents,status,costs,social_links,
  thank_you_message,funds_usage,surplus_policy,processor_fee_note,privacy_contact,
  privacy_retention,og_title,og_description,show_donor_count) on public.campaigns to anon;
grant select (id,campaign_id,kind,purpose,caption,alt,sort_order,is_cover,is_public,authorized,redacted)
  on public.campaign_media to anon;
grant select (id,campaign_id,title,body,media_id,published_at) on public.campaign_updates to anon;
grant select (id,campaign_id,title,category,amount_cents,paid_at,is_public) on public.expenses to anon;
grant select (expense_id,media_id) on public.expense_documents to anon;
grant select (key,value) on public.site_settings to anon;

-- Resolve a storage path only on the backend. The lookup and publication
-- checks run in one snapshot, and the function cannot be called with user JWTs.
create function public.published_media_download(p_id uuid)
returns table (storage_path text, kind text, purpose text)
language sql stable security invoker set search_path = '' as $$
  select m.storage_path, m.kind, m.purpose
  from public.campaign_media m
  join public.campaigns c on c.id=m.campaign_id
  where m.id=p_id
    and m.is_public and m.authorized
    and (m.purpose='gallery' or m.redacted)
    and c.status in ('active','paused','closed');
$$;
revoke all on function public.published_media_download(uuid) from public,anon,authenticated;
grant execute on function public.published_media_download(uuid) to service_role;
