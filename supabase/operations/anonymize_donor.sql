-- Operação MANUAL. Após verificar identidade e obrigações de retenção, substitua
-- UUID_DA_DOACAO e UUID_DO_ADMIN. Não apaga o histórico financeiro.
begin;
do $$
declare target uuid := 'UUID_DA_DOACAO'::uuid; actor uuid := 'UUID_DO_ADMIN'::uuid;
begin
  if not exists(select 1 from public.admin_users where user_id=actor and role='owner' and active) then raise exception 'Owner inválido'; end if;
  update public.donations set donor_email=null,donor_name=null,is_anonymous=true,public_name_consent=false,public_amount_consent=false where id=target;
  if not found then raise exception 'Doação não encontrada'; end if;
  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details)
  values(actor,'donor_anonymized','donations',target::text,'{}');
end $$;
commit;
