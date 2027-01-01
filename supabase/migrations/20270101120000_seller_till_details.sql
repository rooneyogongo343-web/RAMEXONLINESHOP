-- Seller payout destination details. This stores and verifies a destination only;
-- it does not initiate or automate M-Pesa disbursements.
alter table public.supplier_profiles
  add column if not exists till_number text,
  add column if not exists till_account_name text,
  add column if not exists till_verification_status text not null default 'not_provided';

alter table public.supplier_profiles
  drop constraint if exists supplier_profiles_till_verification_status_check;
alter table public.supplier_profiles
  add constraint supplier_profiles_till_verification_status_check
  check (till_verification_status in ('not_provided','pending_verification','verified','rejected'));

create or replace function public.save_seller_till_details(
  p_till_number text,
  p_till_account_name text
)
returns public.supplier_profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.supplier_profiles;
  v_number text := regexp_replace(coalesce(p_till_number, ''), '\\s+', '', 'g');
  v_name text := btrim(coalesce(p_till_account_name, ''));
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if v_number !~ '^[0-9]{5,12}$' then
    raise exception 'Enter a 5–12 digit Till or PayBill number';
  end if;
  if length(v_name) < 2 or length(v_name) > 120 then
    raise exception 'Enter the registered account name';
  end if;

  update public.supplier_profiles
     set till_number = v_number,
         till_account_name = v_name,
         till_verification_status = 'pending_verification',
         updated_at = now()
   where user_id = auth.uid()
   returning * into v_profile;

  if not found then
    raise exception 'No seller profile is linked to this account';
  end if;
  return v_profile;
end;
$$;

revoke all on function public.save_seller_till_details(text,text) from public, anon;
grant execute on function public.save_seller_till_details(text,text) to authenticated;
