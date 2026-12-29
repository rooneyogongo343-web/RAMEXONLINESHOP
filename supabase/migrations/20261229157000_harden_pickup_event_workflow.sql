-- Harden pickup staff actions: require an active station and prevent premature or duplicate handovers.
create or replace function public.record_pickup_event(
  p_order_id uuid,
  p_event_type text,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_staff public.pickup_staff%rowtype;
  v_order public.orders%rowtype;
  v_event_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'Sign in required'; end if;
  if p_event_type not in ('received','ready','collected','exception') then raise exception 'Unsupported pickup event'; end if;
  select ps.* into v_staff from public.pickup_staff ps
  join public.pickup_stations st on st.id=ps.station_id and st.is_active=true
  where ps.user_id=(select auth.uid()) and ps.is_active=true;
  if not found then raise exception 'Your account is not registered as active pickup staff'; end if;
  select * into v_order from public.orders
  where id=p_order_id and fulfilment_method='pickup' and pickup_station_id=v_staff.station_id
  for update;
  if not found then raise exception 'This order is not assigned to your active pickup station'; end if;
  if v_order.order_status in ('cancelled','refunded') then raise exception 'Cancelled or refunded orders cannot be collected'; end if;
  if exists (select 1 from public.pickup_events where order_id=p_order_id and station_id=v_staff.station_id and event_type=p_event_type)
     and p_event_type<>'exception' then return jsonb_build_object('success',true,'duplicate',true); end if;
  if v_order.order_status='delivered' then raise exception 'This order has already been marked delivered'; end if;
  if p_event_type='received' and v_order.payment_status<>'paid' and v_order.payment_method<>'cash_on_delivery' then
    raise exception 'M-Pesa payment must be confirmed before this parcel is received';
  end if;
  if p_event_type='ready' and not exists (
    select 1 from public.pickup_events where order_id=p_order_id and station_id=v_staff.station_id and event_type='received'
  ) then raise exception 'Record parcel received before marking it ready'; end if;
  if p_event_type='collected' then
    if not exists (select 1 from public.pickup_events where order_id=p_order_id and station_id=v_staff.station_id and event_type='ready') then raise exception 'Mark the parcel ready before collection'; end if;
    if v_order.payment_method<>'cash_on_delivery' and v_order.payment_status<>'paid' then raise exception 'This order must be paid before it can be collected'; end if;
  end if;
  insert into public.pickup_events(order_id,station_id,event_type,notes,recorded_by)
  values(p_order_id,v_staff.station_id,p_event_type,nullif(trim(coalesce(p_notes,'')),''),(select auth.uid()))
  returning id into v_event_id;
  if p_event_type='collected' then
    update public.orders set order_status='delivered',
      payment_status=case when payment_method='cash_on_delivery' then 'paid' else payment_status end,
      updated_at=now() where id=p_order_id;
  end if;
  return jsonb_build_object('success',true,'event_id',v_event_id,'event_type',p_event_type);
end;
$function$;
revoke all on function public.record_pickup_event(uuid,text,text) from public,anon;
grant execute on function public.record_pickup_event(uuid,text,text) to authenticated;
