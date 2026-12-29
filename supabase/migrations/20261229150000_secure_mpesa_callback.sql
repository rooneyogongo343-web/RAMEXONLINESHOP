-- Secure, idempotent M-Pesa callback reconciliation.
-- Only the service role may call this RPC; the callback amount and payer phone
-- are checked before an order can be marked paid.

create or replace function public.confirm_mpesa_callback(
  p_checkout_request_id text,
  p_result_code integer,
  p_receipt text default null,
  p_amount numeric default null,
  p_phone text default null,
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_tx public.payment_transactions%rowtype;
  v_order public.orders%rowtype;
  v_callback_phone text;
  v_saved_phone text;
begin
  if coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  ) <> 'service_role' then
    raise exception 'Service role required';
  end if;

  if coalesce(trim(p_checkout_request_id), '') = '' then
    raise exception 'Checkout request ID is required';
  end if;

  select * into v_tx
  from public.payment_transactions
  where provider = 'mpesa' and checkout_request_id = p_checkout_request_id
  for update;

  if not found then
    return jsonb_build_object('received', true, 'unmatched', true);
  end if;

  if v_tx.status <> 'pending' then
    return jsonb_build_object('received', true, 'duplicate', true, 'success', v_tx.status = 'success');
  end if;

  select * into v_order from public.orders where id = v_tx.order_id for update;
  if not found then raise exception 'Linked RAMEX order was not found'; end if;

  if v_order.payment_status = 'paid' then
    update public.payment_transactions
      set status = 'success',
          mpesa_receipt = coalesce(nullif(trim(p_receipt), ''), mpesa_receipt),
          provider_response = coalesce(p_payload, '{}'::jsonb),
          updated_at = now()
    where id = v_tx.id;
    return jsonb_build_object('received', true, 'duplicate', true, 'success', true);
  end if;

  if v_order.order_status = 'cancelled' or v_order.payment_status in ('failed','refunded') then
    return jsonb_build_object('received', true, 'ignored', true, 'reason', 'order_not_payable');
  end if;

  if p_result_code = 0 then
    if p_amount is null or round(p_amount, 2) <> round(v_tx.amount, 2) then
      return jsonb_build_object('received', true, 'success', false, 'review_required', true, 'reason', 'amount_mismatch');
    end if;

    if nullif(trim(p_phone), '') is not null then
      v_callback_phone := regexp_replace(p_phone, '[^0-9]', '', 'g');
      v_saved_phone := regexp_replace(coalesce(v_tx.phone, ''), '[^0-9]', '', 'g');
      if left(v_callback_phone, 1) = '0' then
        v_callback_phone := '254' || substr(v_callback_phone, 2);
      end if;
      if v_callback_phone <> v_saved_phone then
        return jsonb_build_object('received', true, 'success', false, 'review_required', true, 'reason', 'phone_mismatch');
      end if;
    end if;

    update public.payment_transactions
      set status = 'success',
          mpesa_receipt = nullif(trim(p_receipt), ''),
          provider_response = coalesce(p_payload, '{}'::jsonb),
          updated_at = now()
    where id = v_tx.id and status = 'pending';

    update public.orders
      set payment_status = 'paid', order_status = 'placed',
          mpesa_receipt = nullif(trim(p_receipt), ''), updated_at = now()
    where id = v_order.id and payment_status <> 'paid' and order_status <> 'cancelled';

    return jsonb_build_object('received', true, 'success', true, 'receipt', p_receipt, 'order_id', v_order.id);
  end if;

  update public.payment_transactions
    set status = 'failed', provider_response = coalesce(p_payload, '{}'::jsonb), updated_at = now()
  where id = v_tx.id and status = 'pending';

  update public.orders
    set payment_status = 'failed', updated_at = now()
  where id = v_order.id and payment_status <> 'paid' and order_status <> 'cancelled';

  return jsonb_build_object('received', true, 'success', false, 'order_id', v_order.id);
end;
$function$;

revoke all on function public.confirm_mpesa_callback(text,integer,text,numeric,text,jsonb) from public, anon, authenticated;
grant execute on function public.confirm_mpesa_callback(text,integer,text,numeric,text,jsonb) to service_role;
