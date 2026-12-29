do $$
declare
  v_definition text;
  v_old text := 'if jsonb_typeof(p_items) <> ''array'' or jsonb_array_length(p_items) = 0 then';
  v_new text := 'if p_items is null or jsonb_typeof(p_items) <> ''array'' or jsonb_array_length(p_items) = 0 then';
begin
  select pg_get_functiondef('public.place_order(text,text,text,text,text,jsonb,text,text,text,text)'::regprocedure)
    into v_definition;
  if position(v_old in v_definition)>0 then
    v_definition := replace(v_definition,v_old,v_new);
  elsif position(v_new in v_definition)=0
    and position('if p_items is null or jsonb_typeof(p_items)<>'||'''array''' in v_definition)=0 then
    raise exception 'Expected cart validation clause was not found; migration stopped safely';
  end if;
  if position('case when v_total=0 and v_voucher_id is not null then ''voucher'' when v_total=0 then ''promocode'' else p_payment_method end' in v_definition)=0 then
    v_definition := replace(v_definition,
      'case when v_total=0 then ''voucher'' else p_payment_method end',
      'case when v_total=0 and v_voucher_id is not null then ''voucher'' when v_total=0 then ''promocode'' else p_payment_method end');
  end if;
  execute v_definition;
end $$;
