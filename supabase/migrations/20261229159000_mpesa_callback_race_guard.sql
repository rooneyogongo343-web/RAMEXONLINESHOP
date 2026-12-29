-- Allow a fast Safaricom STK callback to reconcile while its transaction
-- reservation is still marked initiated. Prevent the API response from
-- overwriting a callback that has already changed the transaction status.
do $$
declare v_def text;
begin
  v_def:=pg_get_functiondef('public.confirm_mpesa_callback(text,integer,text,numeric,text,jsonb)'::regprocedure);
  if position('if v_tx.status <> ''pending'' then' in v_def)>0 then
    v_def:=replace(v_def,'if v_tx.status <> ''pending'' then','if v_tx.status not in (''pending'',''initiated'') then');
  elsif position('if v_tx.status not in (''pending'',''initiated'') then' in v_def)=0 then
    raise exception 'Unexpected callback status guard; review before applying';
  end if;
  execute v_def;
end $$;
