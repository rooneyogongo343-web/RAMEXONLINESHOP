-- Seller-origin distance delivery pricing foundation.
alter table public.supplier_profiles
  add column if not exists dispatch_address text,
  add column if not exists dispatch_latitude numeric(10,7),
  add column if not exists dispatch_longitude numeric(10,7);

alter table public.supplier_profiles
  drop constraint if exists supplier_dispatch_latitude_range,
  add constraint supplier_dispatch_latitude_range check (dispatch_latitude is null or dispatch_latitude between -90 and 90),
  drop constraint if exists supplier_dispatch_longitude_range,
  add constraint supplier_dispatch_longitude_range check (dispatch_longitude is null or dispatch_longitude between -180 and 180);

create table if not exists public.delivery_pricing_settings (
  id boolean primary key default true check (id),
  base_fee numeric(10,2) not null default 100 check (base_fee >= 0),
  per_kilometre_fee numeric(10,2) not null default 20 check (per_kilometre_fee >= 0),
  minimum_fee numeric(10,2) not null default 100 check (minimum_fee >= 0),
  updated_at timestamptz not null default now()
);
insert into public.delivery_pricing_settings(id,base_fee,per_kilometre_fee,minimum_fee)
values(true,100,20,100) on conflict(id) do nothing;

alter table public.delivery_pricing_settings enable row level security;
drop policy if exists "Public can read delivery pricing" on public.delivery_pricing_settings;
create policy "Public can read delivery pricing" on public.delivery_pricing_settings
for select to anon, authenticated using (true);
drop policy if exists "Admins manage delivery pricing" on public.delivery_pricing_settings;
create policy "Admins manage delivery pricing" on public.delivery_pricing_settings
for all to authenticated
using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))
with check (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));

drop policy if exists "Sellers update own dispatch location" on public.supplier_profiles;
create policy "Sellers update own dispatch location" on public.supplier_profiles
for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
