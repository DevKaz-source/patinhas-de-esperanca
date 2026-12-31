-- Preserve unknown sends from older releases. New claims do not imply a POST.
alter table public.donations add column checkout_submission_started_at timestamptz;
update public.donations set checkout_submission_started_at=creation_claimed_at
where method='card' and checkout_url is null and creation_claimed_at is not null;
alter table public.donations add column checkout_claim_token uuid;

create function public.claim_checkout_creation(p_donation_id uuid,p_claim_token uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare prior_submission timestamptz;
begin
  update public.donations set creation_claimed_at=now(), creation_error=false, checkout_claim_token=p_claim_token
  where id=p_donation_id and method='card' and checkout_url is null and expires_at>now()
    and (creation_claimed_at is null or creation_claimed_at < now()-interval '90 seconds')
  returning checkout_submission_started_at into prior_submission;
  if not found then return null; end if;
  return jsonb_build_object('recovering',prior_submission is not null);
end;
$$;

create function public.begin_checkout_submission(p_donation_id uuid,p_claim_token uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.donations set checkout_submission_started_at=now()
  where id=p_donation_id and method='card' and checkout_url is null and expires_at>now()
    and checkout_submission_started_at is null and checkout_claim_token=p_claim_token
    and creation_claimed_at > now()-interval '90 seconds';
  return found;
end;
$$;
revoke all on function public.claim_checkout_creation(uuid,uuid),public.begin_checkout_submission(uuid,uuid) from public,anon,authenticated;
grant execute on function public.claim_checkout_creation(uuid,uuid),public.begin_checkout_submission(uuid,uuid) to service_role;
