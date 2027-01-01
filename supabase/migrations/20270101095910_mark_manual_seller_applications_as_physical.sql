create or replace function public.admin_add_seller_by_email(
  p_email text,
  p_business_name text,
  p_contact_name text,
  p_phone text,
  p_county text,
  p_physical_shop_address text,
  p_description text default null
)
returns public.supplier_profiles
language plpgsql
security definer
set search_path = public, private, auth
as $function$
declare
  v_user_id uuid;
  v_seller public.supplier_profiles;
begin
  if not private.is_admin() then
    raise exception 'Administrator permission required';
  end if;
  if nullif(trim(p_email), '') is null or nullif(trim(p_business_name), '') is null then
    raise exception 'Seller email and business name are required';
  end if;
  select id into v_user_id from auth.users
  where lower(email) = lower(trim(p_email)) limit 1;
  if v_user_id is null then
    raise exception 'No RAMEX account exists for this email. Ask the seller to create a customer account first, then add them here.';
  end if;
  if exists (select 1 from public.supplier_profiles where user_id = v_user_id) then
    raise exception 'This account already has a seller profile.';
  end if;
  insert into public.supplier_profiles (
    user_id, business_name, contact_name, phone, email, county,
    physical_shop_address, dispatch_address, description, status, commission_rate, application_source
  ) values (
    v_user_id, trim(p_business_name), nullif(trim(p_contact_name), ''),
    nullif(trim(p_phone), ''), lower(trim(p_email)), nullif(trim(p_county), ''),
    nullif(trim(p_physical_shop_address), ''), nullif(trim(p_physical_shop_address), ''),
    nullif(trim(p_description), ''), 'pending', 5, 'physical'
  ) returning * into v_seller;
  return v_seller;
end;
$function$;

revoke execute on function public.admin_add_seller_by_email(text,text,text,text,text,text,text) from public, anon;
grant execute on function public.admin_add_seller_by_email(text,text,text,text,text,text,text) to authenticated;
