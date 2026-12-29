-- Tighten privileges and link voucher redemptions to the order record.
do $$
begin
  if not exists (select 1 from pg_constraint where conname='orders_voucher_id_fkey' and conrelid='public.orders'::regclass) then
    alter table public.orders add constraint orders_voucher_id_fkey
      foreign key (voucher_id) references public.gift_vouchers(id) on delete set null;
  end if;
end $$;

revoke all on table public.gift_vouchers,public.discount_code_redemptions,public.gift_voucher_redemptions from anon;
grant select,insert,update,delete on table public.gift_vouchers to authenticated;
grant select on table public.discount_code_redemptions,public.gift_voucher_redemptions to authenticated;
revoke all on table public.discount_codes from anon;
grant select,insert,update,delete on table public.discount_codes to authenticated;

create or replace function public.cancel_unpaid_order(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_discount_id uuid;
  v_voucher_id uuid;
  v_voucher_amount numeric(12,2);
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;

  select discount_code_id,voucher_id,voucher_amount
    into v_discount_id,v_voucher_id,v_voucher_amount
  from public.orders
  where id=p_order_id and customer_id=auth.uid()
    and payment_status in ('pending','failed')
    and order_status in ('pending_payment','placed')
  for update;
  if not found then raise exception 'This order cannot be cancelled from your account'; end if;

  update public.orders
    set order_status='cancelled',updated_at=now()
  where id=p_order_id and customer_id=auth.uid();

  if v_discount_id is not null then
    delete from public.discount_code_redemptions where order_id=p_order_id;
    update public.discount_codes set uses_count=greatest(0,uses_count-1) where id=v_discount_id;
  end if;

  if v_voucher_id is not null and coalesce(v_voucher_amount,0)>0 then
    delete from public.gift_voucher_redemptions where order_id=p_order_id;
    update public.gift_vouchers
      set balance=least(initial_value,balance+v_voucher_amount),
          status=case when expires_at is not null and expires_at<=now() then 'expired' else 'active' end,
          updated_at=now()
    where id=v_voucher_id;
  end if;

  return true;
end;
$function$;

revoke all on function public.cancel_unpaid_order(uuid) from public,anon;
grant execute on function public.cancel_unpaid_order(uuid) to authenticated;
