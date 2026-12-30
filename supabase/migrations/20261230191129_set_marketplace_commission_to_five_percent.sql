-- Set RAMEX marketplace commission to a flat 5% for all product categories.
-- Historical commission_ledger rows retain their original rate snapshots.
alter table public.category_commission_rates
  alter column commission_percent set default 5.00;
update public.category_commission_rates
   set commission_percent = 5.00,
       is_active = true,
       updated_at = now();
alter table public.supplier_profiles
  alter column commission_rate set default 5.00;
update public.supplier_profiles
   set commission_rate = 5.00,
       updated_at = now();
drop policy if exists supplier_profile_apply on public.supplier_profiles;
create policy supplier_profile_apply
  on public.supplier_profiles for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and commission_rate = 5.00
  );
create or replace function private.lock_supplier_application_fields()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.status := 'pending';
  new.commission_rate := 5.00;
  return new;
end;
$function$;
create or replace function public.capture_order_item_commission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_category_id uuid;
  v_rate numeric(5,2);
  v_gross numeric(12,2);
  v_subtotal numeric(12,2);
  v_promo_total numeric(12,2);
  v_voucher_total numeric(12,2);
  v_promo_cost numeric(12,2);
  v_voucher_cost numeric(12,2);
  v_commission numeric(12,2);
begin
  select p.category_id into v_category_id
    from public.products p where p.id = new.product_id;

  select coalesce((
    select r.commission_percent
      from public.category_commission_rates r
     where r.category_id = v_category_id and r.is_active = true
  ), 5.00) into v_rate;

  select o.subtotal, coalesce(o.discount_amount,0), coalesce(o.voucher_amount,0)
    into v_subtotal, v_promo_total, v_voucher_total
    from public.orders o where o.id = new.order_id;

  v_gross := round(new.line_total::numeric,2);
  if coalesce(v_subtotal,0) > 0 then
    v_promo_cost := round(v_promo_total*v_gross/v_subtotal,2);
    v_voucher_cost := round(v_voucher_total*v_gross/v_subtotal,2);
  else
    v_promo_cost := 0;
    v_voucher_cost := 0;
  end if;

  v_commission := round(v_gross*v_rate/100,2);
  insert into public.commission_ledger(
    order_item_id, order_id, supplier_id, category_id, gross_amount,
    commission_percent, commission_amount, seller_net_amount,
    promotion_cost_amount, voucher_cost_amount, platform_net_amount
  ) values (
    new.id, new.order_id, new.supplier_id, v_category_id, v_gross,
    v_rate, v_commission, round(v_gross-v_commission,2),
    v_promo_cost, v_voucher_cost,
    round(v_commission-v_promo_cost-v_voucher_cost,2)
  );
  return new;
end;
$function$;
revoke all on function public.capture_order_item_commission() from public, anon, authenticated;
