-- Avoid per-row auth.uid() evaluation in customer policies and remove
-- the redundant supplier_profiles(user_id) index (the UNIQUE constraint remains).
drop policy if exists wishlist_read_own on public.customer_wishlist;
create policy wishlist_read_own
on public.customer_wishlist
for select to authenticated
using (customer_id=(select auth.uid()));

drop policy if exists wishlist_insert_own on public.customer_wishlist;
create policy wishlist_insert_own
on public.customer_wishlist
for insert to authenticated
with check (customer_id=(select auth.uid()));

drop policy if exists wishlist_delete_own on public.customer_wishlist;
create policy wishlist_delete_own
on public.customer_wishlist
for delete to authenticated
using (customer_id=(select auth.uid()));

drop policy if exists reviews_insert_own on public.product_reviews;
create policy reviews_insert_own
on public.product_reviews
for insert to authenticated
with check (
  customer_id=(select auth.uid())
  and exists (
    select 1
    from public.order_items oi
    join public.orders o on o.id=oi.order_id
    where oi.product_id=product_reviews.product_id
      and o.customer_id=(select auth.uid())
      and o.order_status='delivered'
      and (product_reviews.order_id is null or product_reviews.order_id=o.id)
  )
);

drop index if exists public.supplier_profiles_one_per_user;
