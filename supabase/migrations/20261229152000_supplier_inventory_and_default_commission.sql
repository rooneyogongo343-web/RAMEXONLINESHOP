-- Let approved sellers maintain their own listing content and inventory.
-- The product guard trigger still prevents sellers from changing status or featured flags.
drop policy if exists supplier_products_update_own on public.products;
create policy supplier_products_update_own
on public.products
for update to authenticated
using (
  exists (
    select 1 from public.supplier_profiles s
    where s.id = products.supplier_id
      and s.user_id = (select auth.uid())
      and s.status = 'approved'
  )
)
with check (
  exists (
    select 1 from public.supplier_profiles s
    where s.id = products.supplier_id
      and s.user_id = (select auth.uid())
      and s.status = 'approved'
  )
);

-- Keep seller applications aligned with the agreed 7% default and the RLS policy.
create or replace function private.lock_supplier_application_fields()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.status := 'pending';
  new.commission_rate := 7.00;
  return new;
end;
$function$;
