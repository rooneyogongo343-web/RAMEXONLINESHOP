-- Index the new promotion/voucher foreign keys and combine the two read policies.
create index if not exists discount_code_redemptions_discount_code_idx
  on public.discount_code_redemptions(discount_code_id);
create index if not exists discount_code_redemptions_customer_idx
  on public.discount_code_redemptions(customer_id);
create index if not exists gift_voucher_redemptions_voucher_idx
  on public.gift_voucher_redemptions(voucher_id);
create index if not exists gift_voucher_redemptions_customer_idx
  on public.gift_voucher_redemptions(customer_id);
create index if not exists gift_vouchers_created_by_idx
  on public.gift_vouchers(created_by);
create index if not exists orders_discount_code_idx
  on public.orders(discount_code_id);
create index if not exists orders_voucher_idx
  on public.orders(voucher_id);

drop policy if exists voucher_redemptions_admin_read on public.gift_voucher_redemptions;
drop policy if exists voucher_redemptions_customer_read on public.gift_voucher_redemptions;
drop policy if exists voucher_redemptions_customer_or_admin_read on public.gift_voucher_redemptions;
create policy voucher_redemptions_customer_or_admin_read
  on public.gift_voucher_redemptions
  for select to authenticated
  using (private.is_admin() or customer_id=(select auth.uid()));
