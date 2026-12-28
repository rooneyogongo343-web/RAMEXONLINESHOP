-- RAMEX category-based commission schedule and automated seller accounting.
-- Standard rate: 7%. Groceries and books/stationery start at 5%.
-- Commission is snapshotted when each order item is created and earned only
-- when the order is both delivered and paid.

create table if not exists public.category_commission_rates (
  category_id uuid primary key references public.categories(id) on delete cascade,
  commission_percent numeric(5,2) not null default 7.00 check (commission_percent >= 0 and commission_percent <= 100),
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

alter table public.category_commission_rates enable row level security;
drop policy if exists category_commission_rates_public_read on public.category_commission_rates;
create policy category_commission_rates_public_read
  on public.category_commission_rates for select to anon, authenticated
  using (is_active = true);
drop policy if exists category_commission_rates_admin_manage on public.category_commission_rates;
create policy category_commission_rates_admin_manage
  on public.category_commission_rates for all to authenticated
  using (private.is_admin()) with check (private.is_admin());

insert into public.category_commission_rates (category_id, commission_percent, is_active)
select c.id,
       case when c.slug in ('groceries-essentials','books-stationery') then 5.00 else 7.00 end,
       true
from public.categories c
where c.is_active = true
on conflict (category_id) do nothing;

alter table public.supplier_profiles alter column commission_rate set default 7.00;
drop policy if exists supplier_profile_apply on public.supplier_profiles;
create policy supplier_profile_apply
  on public.supplier_profiles for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and commission_rate = 7.00
  );

create table if not exists public.commission_ledger (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null unique references public.order_items(id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete restrict,
  supplier_id uuid not null references public.supplier_profiles(id) on delete restrict,
  category_id uuid references public.categories(id) on delete set null,
  gross_amount numeric(12,2) not null check (gross_amount >= 0),
  commission_percent numeric(5,2) not null check (commission_percent >= 0 and commission_percent <= 100),
  commission_amount numeric(12,2) not null check (commission_amount >= 0),
  seller_net_amount numeric(12,2) not null check (seller_net_amount >= 0),
  status text not null default 'pending' check (status in ('pending','earned','reversed')),
  earned_at timestamptz,
  reversed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.commission_ledger enable row level security;

drop policy if exists commission_ledger_admin_read on public.commission_ledger;
create policy commission_ledger_admin_read on public.commission_ledger
  for select to authenticated using (private.is_admin());
drop policy if exists commission_ledger_supplier_read on public.commission_ledger;
create policy commission_ledger_supplier_read on public.commission_ledger
  for select to authenticated using (exists (
    select 1 from public.supplier_profiles sp
    where sp.id = commission_ledger.supplier_id and sp.user_id = (select auth.uid())
  ));

grant select on public.category_commission_rates to anon, authenticated;
grant select on public.commission_ledger to authenticated;

create or replace function public.capture_order_item_commission()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_category_id uuid;
  v_rate numeric(5,2);
  v_gross numeric(12,2);
begin
  select p.category_id into v_category_id from public.products p where p.id = new.product_id;
  select coalesce((
    select r.commission_percent from public.category_commission_rates r
    where r.category_id = v_category_id and r.is_active = true
  ), 7.00) into v_rate;
  v_gross := round(new.line_total::numeric, 2);

  insert into public.commission_ledger (
    order_item_id, order_id, supplier_id, category_id,
    gross_amount, commission_percent, commission_amount, seller_net_amount
  ) values (
    new.id, new.order_id, new.supplier_id, v_category_id,
    v_gross, v_rate, round(v_gross * v_rate / 100, 2),
    round(v_gross - (v_gross * v_rate / 100), 2)
  );
  return new;
end;
$$;

drop trigger if exists order_item_capture_commission on public.order_items;
create trigger order_item_capture_commission
  after insert on public.order_items
  for each row execute function public.capture_order_item_commission();

create or replace function public.sync_order_commission_accounting()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.order_status = 'delivered' and new.payment_status = 'paid' then
    update public.commission_ledger
       set status = 'earned', earned_at = coalesce(earned_at, now())
     where order_id = new.id and status = 'pending';

    insert into public.supplier_payouts (
      supplier_id, order_id, gross_amount, commission_amount, net_amount, status
    )
    select cl.supplier_id, new.id, round(sum(cl.gross_amount), 2),
           round(sum(cl.commission_amount), 2), round(sum(cl.seller_net_amount), 2),
           'pending'
      from public.commission_ledger cl
     where cl.order_id = new.id and cl.status = 'earned'
     group by cl.supplier_id
    on conflict (supplier_id, order_id) where order_id is not null do nothing;

  elsif new.order_status in ('cancelled','refunded') or new.payment_status = 'refunded' then
    update public.commission_ledger
       set status = 'reversed', reversed_at = coalesce(reversed_at, now())
     where order_id = new.id and status in ('pending','earned');
    update public.supplier_payouts set status = 'rejected'
     where order_id = new.id and status in ('pending','approved');
  end if;
  return new;
end;
$$;

create unique index if not exists supplier_payouts_supplier_order_unique
  on public.supplier_payouts (supplier_id, order_id) where order_id is not null;

drop trigger if exists orders_sync_commission_accounting on public.orders;
create trigger orders_sync_commission_accounting
  after update of order_status, payment_status on public.orders
  for each row
  when (old.order_status is distinct from new.order_status
     or old.payment_status is distinct from new.payment_status)
  execute function public.sync_order_commission_accounting();

revoke all on function public.capture_order_item_commission() from public, anon, authenticated;
revoke all on function public.sync_order_commission_accounting() from public, anon, authenticated;
