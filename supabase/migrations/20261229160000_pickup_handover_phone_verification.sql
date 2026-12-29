-- Require pickup staff to verify the final four phone digits before handover.
do $$
declare v_def text; v_old text;
begin
  if to_regprocedure('public.record_pickup_event(uuid,text,text,text)') is null then
    v_def:=pg_get_functiondef('public.record_pickup_event(uuid,text,text)'::regprocedure);
    v_old:='p_order_id uuid, p_event_type text, p_notes text DEFAULT NULL::text';
    if position(v_old in v_def)=0 then raise exception 'Pickup event signature anchor missing'; end if;
    v_def:=replace(v_def,v_old,'p_order_id uuid, p_event_type text, p_phone_last4 text, p_notes text DEFAULT NULL::text');

    v_old:=E'    if v_order.payment_method<>''cash_on_delivery'' and v_order.payment_status<>''paid'' then\n      raise exception ''This order must be paid before it can be collected'';\n    end if;\n  end if;';
    if position(v_old in v_def)>0 then
      v_def:=replace(v_def,v_old,E'    if v_order.payment_method<>''cash_on_delivery'' and v_order.payment_status<>''paid'' then\n      raise exception ''This order must be paid before it can be collected'';\n    end if;\n    if coalesce(trim(p_phone_last4),'''') !~ ''^[0-9]{4}$'' then raise exception ''Enter the last four digits of the customer phone number''; end if;\n    if right(regexp_replace(coalesce(v_order.phone,''''),''[^0-9]'','''',''g''),4)<>trim(p_phone_last4) then raise exception ''The phone verification digits do not match this order''; end if;\n  end if;');
    else
      v_old:='if v_order.payment_method<>''cash_on_delivery'' and v_order.payment_status<>''paid'' then raise exception ''This order must be paid before it can be collected''; end if;';
      if position(v_old in v_def)=0 then raise exception 'Pickup collection validation anchor missing'; end if;
      v_def:=replace(v_def,v_old,v_old||E'\n    if coalesce(trim(p_phone_last4),'''') !~ ''^[0-9]{4}$'' then raise exception ''Enter the last four digits of the customer phone number''; end if;\n    if right(regexp_replace(coalesce(v_order.phone,''''),''[^0-9]'','''',''g''),4)<>trim(p_phone_last4) then raise exception ''The phone verification digits do not match this order''; end if;');
    end if;
    execute v_def;
  end if;
end $$;
revoke all on function public.record_pickup_event(uuid,text,text) from public,anon,authenticated;
revoke all on function public.record_pickup_event(uuid,text,text,text) from public,anon;
grant execute on function public.record_pickup_event(uuid,text,text,text) to authenticated;
