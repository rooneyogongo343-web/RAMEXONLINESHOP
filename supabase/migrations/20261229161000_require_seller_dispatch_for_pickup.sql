-- Only accept parcels at a pickup station after the seller marks every item dispatched.
do $$
declare v_def text; v_old text;
begin
  v_def:=pg_get_functiondef('public.record_pickup_event(uuid,text,text,text)'::regprocedure);
  v_old:=E'  if v_order.order_status=''delivered'' then raise exception ''This order has already been marked delivered''; end if;\n  if p_event_type=''received'' and v_order.payment_status<>''paid'' and v_order.payment_method<>''cash_on_delivery'' then';
  if position(v_old in v_def)=0 then
    if position('The seller must mark all parcels as dispatched' in v_def)=0 then raise exception 'Pickup dispatch guard insertion point missing'; end if;
  else
    v_def:=replace(v_def,v_old,E'  if v_order.order_status=''delivered'' then raise exception ''This order has already been marked delivered''; end if;\n  if p_event_type=''received'' and exists (select 1 from public.order_items where order_id=p_order_id and coalesce(fulfillment_status,''pending'') not in (''shipped'',''delivered'')) then raise exception ''The seller must mark all parcels as dispatched before the pickup station receives them''; end if;\n  if p_event_type=''received'' and v_order.payment_status<>''paid'' and v_order.payment_method<>''cash_on_delivery'' then');
  end if;
  execute v_def;
end $$;
