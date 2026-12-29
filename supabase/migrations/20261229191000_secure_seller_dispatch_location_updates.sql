-- Restrict seller location edits to dedicated, ownership-checked RPC.
drop policy if exists "Sellers update own dispatch location" on public.supplier_profiles;

create or replace function public.save_seller_dispatch_location(
  p_dispatch_address text,
  p_dispatch_latitude numeric,
  p_dispatch_longitude numeric
) returns public.supplier_profiles
language plpgsql
security definer
set search_path=''
as $$
declare v_row public.supplier_profiles;
begin
  if auth.uid() is null then raise exception 'Please sign in'; end if;
  if coalesce(trim(p_dispatch_address),'')='' then raise exception 'Enter your dispatch address'; end if;
  if p_dispatch_latitude is null or p_dispatch_latitude not between -90 and 90
    or p_dispatch_longitude is null or p_dispatch_longitude not between -180 and 180 then
    raise exception 'Enter valid map coordinates';
  end if;
  update public.supplier_profiles
  set dispatch_address=trim(p_dispatch_address),
      dispatch_latitude=p_dispatch_latitude,
      dispatch_longitude=p_dispatch_longitude,
      updated_at=now()
  where user_id=auth.uid()
  returning * into v_row;
  if not found then raise exception 'Seller account not found'; end if;
  return v_row;
end;
$$;
revoke all on function public.save_seller_dispatch_location(text,numeric,numeric) from public, anon;
grant execute on function public.save_seller_dispatch_location(text,numeric,numeric) to authenticated;
