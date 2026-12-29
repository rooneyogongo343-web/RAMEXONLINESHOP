create or replace function public.preview_checkout_discounts(
  p_subtotal numeric,
  p_discount_code text default null,
  p_voucher_code text default null
)
returns table(discount_amount numeric, voucher_amount numeric, payable_amount numeric)
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_discount numeric(12,2):=0;
  v_voucher numeric(12,2):=0;
  v_type text;
  v_value numeric(12,2);
  v_minimum numeric(12,2);
  v_max integer;
  v_uses integer;
  v_balance numeric(12,2);
  v_status text;
begin
  if auth.uid() is null then raise exception 'Sign in to apply promotions and vouchers'; end if;
  if p_subtotal is null or p_subtotal<0 then raise exception 'Invalid order subtotal'; end if;

  if coalesce(trim(p_discount_code),'')<>'' then
    select discount_type,discount_value,minimum_order,max_uses,uses_count
      into v_type,v_value,v_minimum,v_max,v_uses
    from public.discount_codes
    where upper(code)=upper(trim(p_discount_code)) and is_active=true
      and starts_at<=now() and (expires_at is null or expires_at>now());
    if not found then raise exception 'That promocode is invalid, inactive or expired'; end if;
    if v_max is not null and v_uses>=v_max then raise exception 'That promocode has reached its usage limit'; end if;
    if p_subtotal<coalesce(v_minimum,0) then raise exception 'Your order does not meet the minimum spend for this promocode'; end if;
    if v_type in ('percentage','percent') then
      if v_value<=0 or v_value>100 then raise exception 'Invalid promocode discount'; end if;
      v_discount:=round(p_subtotal*v_value/100,2);
    elsif v_type in ('fixed','fixed_amount') then
      if v_value<=0 then raise exception 'Invalid promocode discount'; end if;
      v_discount:=least(p_subtotal,v_value);
    else
      raise exception 'Unsupported promocode type';
    end if;
  end if;

  if coalesce(trim(p_voucher_code),'')<>'' then
    select balance,status into v_balance,v_status from public.gift_vouchers
    where code=upper(trim(p_voucher_code)) and starts_at<=now()
      and (expires_at is null or expires_at>now());
    if not found then raise exception 'That voucher is invalid or expired'; end if;
    if v_status<>'active' or v_balance<=0 then raise exception 'That voucher has no remaining balance'; end if;
    v_voucher:=least(v_balance,greatest(0,p_subtotal-v_discount));
  end if;

  return query select v_discount,v_voucher,greatest(0,p_subtotal-v_discount-v_voucher);
end;
$function$;
revoke all on function public.preview_checkout_discounts(numeric,text,text) from public,anon;
grant execute on function public.preview_checkout_discounts(numeric,text,text) to authenticated;