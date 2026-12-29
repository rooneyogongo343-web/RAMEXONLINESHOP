alter table public.supplier_profiles
  add column if not exists physical_shop_address text,
  add column if not exists agreement_version text,
  add column if not exists agreement_text text,
  add column if not exists agreement_signer_name text,
  add column if not exists agreement_accepted_at timestamptz;

drop policy if exists supplier_profile_apply on public.supplier_profiles;
create policy supplier_profile_apply
on public.supplier_profiles
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and status = 'pending'
  and commission_rate = 7.00
  and physical_shop_address is not null
  and length(trim(physical_shop_address)) > 0
  and agreement_version is not null
  and length(trim(agreement_version)) > 0
  and agreement_text is not null
  and length(trim(agreement_text)) > 0
  and agreement_signer_name is not null
  and length(trim(agreement_signer_name)) > 0
  and agreement_accepted_at is not null
);
