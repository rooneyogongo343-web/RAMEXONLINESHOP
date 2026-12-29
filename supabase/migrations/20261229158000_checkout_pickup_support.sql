-- Extend the customer checkout RPC with pickup fulfilment while preserving
-- the original delivery-only overload for older clients during rollout.
do $$
declare
  v_def text;
  v_old text;
begin
  if to_regprocedure('public.place_order(text,text,text,text,text,jsonb,text,uuid,text,text,text,text)') is null then
    v_def:=pg_get_functiondef('public.place_order(text,text,text,text,text,jsonb,text,text,text,text)'::regprocedure);
    v_old:='p_items jsonb, p_customer_note text DEFAULT NULL::text';
    if position(v_old in v_def)=0 then raise exception 'Could not locate place_order parameter anchor'; end if;
    v_def:=replace(v_def,'p_items jsonb, p_customer_note text DEFAULT NULL::text','p_items jsonb, p_fulfilment_method text, p_pickup_station_id uuid, p_customer_note text DEFAULT NULL::text');

    if position('  v_voucher_status text;' in v_def)>0 then
      v_def:=replace(v_def,'  v_voucher_status text;','  v_voucher_status text;'||E'\n  v_station public.pickup_stations%rowtype;\n  v_fulfilment_method text;');
    elsif position('v_voucher_id uuid; v_voucher_balance numeric(12,2); v_voucher_status text;' in v_def)>0 then
      v_def:=replace(v_def,'v_voucher_id uuid; v_voucher_balance numeric(12,2); v_voucher_status text;','v_voucher_id uuid; v_voucher_balance numeric(12,2); v_voucher_status text; v_station public.pickup_stations%rowtype; v_fulfilment_method text;');
    else
      raise exception 'Could not locate place_order declaration anchor';
    end if;

    v_old:=E'  if coalesce(trim(p_recipient_name),'''')='''' or coalesce(trim(p_phone),'''')='''' or coalesce(trim(p_county),'''')='''' or coalesce(trim(p_town),'''')='''' or coalesce(trim(p_delivery_address),'''')='''' then raise exception ''Complete all delivery details''; end if;\n\n  select id,fee into v_delivery_zone_id,v_delivery_fee\n  from public.delivery_zones\n  where is_active=true and lower(trim(county))=lower(trim(p_county)) and lower(trim(town))=lower(trim(p_town))\n  for share;\n  if not found then raise exception ''Delivery is not yet configured for this town. Please contact RAMEX support or choose a supported town.''; end if;';
    if position(v_old in v_def)=0 then raise exception 'Could not locate delivery validation block'; end if;
    v_def:=replace(v_def,v_old,E'  v_fulfilment_method:=coalesce(nullif(lower(trim(p_fulfilment_method)),''''),''delivery'');\n  if v_fulfilment_method not in (''delivery'',''pickup'') then raise exception ''Unsupported fulfilment method''; end if;\n  if coalesce(trim(p_recipient_name),'''')='''' or coalesce(trim(p_phone),'''')='''' then raise exception ''Enter your name and phone number''; end if;\n  if v_fulfilment_method=''pickup'' then\n    if p_pickup_station_id is null then raise exception ''Choose an active pickup station''; end if;\n    select * into v_station from public.pickup_stations where id=p_pickup_station_id and is_active=true for share;\n    if not found then raise exception ''This pickup station is unavailable''; end if;\n    v_delivery_zone_id:=null; v_delivery_fee:=0;\n  else\n    if p_pickup_station_id is not null then raise exception ''A pickup station cannot be attached to a delivery order''; end if;\n    if coalesce(trim(p_county),'''')='''' or coalesce(trim(p_town),'''')='''' or coalesce(trim(p_delivery_address),'''')='''' then raise exception ''Complete all delivery details''; end if;\n    select id,fee into v_delivery_zone_id,v_delivery_fee from public.delivery_zones\n    where is_active=true and lower(trim(county))=lower(trim(p_county)) and lower(trim(town))=lower(trim(p_town)) for share;\n    if not found then raise exception ''Delivery is not yet configured for this town. Please contact RAMEX support or choose a supported town.''; end if;\n  end if;');

    v_old:='customer_id,recipient_name,phone,county,town,delivery_address,delivery_zone_id,';
    if position(v_old in v_def)=0 then raise exception 'Could not locate order insert columns'; end if;
    v_def:=replace(v_def,'customer_id,recipient_name,phone,county,town,delivery_address,delivery_zone_id,','customer_id,recipient_name,phone,county,town,delivery_address,delivery_zone_id,fulfilment_method,pickup_station_id,');

    v_old:='auth.uid(),trim(p_recipient_name),trim(p_phone),trim(p_county),trim(p_town),trim(p_delivery_address),v_delivery_zone_id,';
    if position(v_old in v_def)=0 then raise exception 'Could not locate order insert values'; end if;
    v_def:=replace(v_def,'auth.uid(),trim(p_recipient_name),trim(p_phone),trim(p_county),trim(p_town),trim(p_delivery_address),v_delivery_zone_id,','auth.uid(),trim(p_recipient_name),trim(p_phone),case when v_fulfilment_method=''pickup'' then v_station.county else trim(p_county) end,case when v_fulfilment_method=''pickup'' then v_station.town else trim(p_town) end,case when v_fulfilment_method=''pickup'' then v_station.address else trim(p_delivery_address) end,v_delivery_zone_id,v_fulfilment_method,case when v_fulfilment_method=''pickup'' then v_station.id else null end,');
    execute v_def;
  end if;
end $$;

revoke all on function public.place_order(text,text,text,text,text,jsonb,text,uuid,text,text,text,text) from public,anon;
grant execute on function public.place_order(text,text,text,text,text,jsonb,text,uuid,text,text,text,text) to authenticated;
