-- Private pickup station, staff invitation and parcel event workflow.
create table if not exists public.pickup_stations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  county text not null,
  town text not null,
  address text not null,
  phone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pickup_stations_name_unique unique(name)
);
create table if not exists public.pickup_staff (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  station_id uuid not null references public.pickup_stations(id) on delete restrict,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.pickup_staff_invites (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references public.pickup_stations(id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null default (now() + interval '7 days'),
  redeemed_by uuid references auth.users(id) on delete set null,
  redeemed_at timestamptz,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.pickup_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  station_id uuid not null references public.pickup_stations(id) on delete restrict,
  event_type text not null check (event_type in ('received','ready','collected','exception')),
  notes text,
  recorded_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);
alter table public.orders
  add column if not exists fulfilment_method text not null default 'delivery',
  add column if not exists pickup_station_id uuid references public.pickup_stations(id) on delete set null;
do $$
begin
  if not exists (select 1 from pg_constraint where conname='orders_fulfilment_method_check' and conrelid='public.orders'::regclass) then
    alter table public.orders add constraint orders_fulfilment_method_check check (fulfilment_method in ('delivery','pickup'));
  end if;
end $$;
create index if not exists pickup_staff_station_active_idx on public.pickup_staff(station_id,is_active);
create index if not exists pickup_events_order_created_idx on public.pickup_events(order_id,created_at desc);
create index if not exists orders_pickup_station_idx on public.orders(pickup_station_id,created_at desc) where fulfilment_method='pickup';
alter table public.pickup_stations enable row level security;
alter table public.pickup_staff enable row level security;
alter table public.pickup_staff_invites enable row level security;
alter table public.pickup_events enable row level security;
drop policy if exists pickup_stations_public_read on public.pickup_stations;
create policy pickup_stations_public_read on public.pickup_stations for select to anon,authenticated using (is_active=true);
drop policy if exists pickup_stations_admin_manage on public.pickup_stations;
create policy pickup_stations_admin_manage on public.pickup_stations for all to authenticated using (private.is_admin()) with check (private.is_admin());
drop policy if exists pickup_staff_read_own_or_admin on public.pickup_staff;
create policy pickup_staff_read_own_or_admin on public.pickup_staff for select to authenticated using (user_id=(select auth.uid()) or private.is_admin());
drop policy if exists pickup_staff_admin_manage on public.pickup_staff;
create policy pickup_staff_admin_manage on public.pickup_staff for all to authenticated using (private.is_admin()) with check (private.is_admin());
drop policy if exists pickup_invites_admin_manage on public.pickup_staff_invites;
create policy pickup_invites_admin_manage on public.pickup_staff_invites for all to authenticated using (private.is_admin()) with check (private.is_admin());
drop policy if exists pickup_events_customer_or_staff_read on public.pickup_events;
create policy pickup_events_customer_or_staff_read on public.pickup_events for select to authenticated using (
  private.is_admin()
  or exists (select 1 from public.orders o where o.id=pickup_events.order_id and o.customer_id=(select auth.uid()))
  or exists (select 1 from public.pickup_staff ps where ps.station_id=pickup_events.station_id and ps.user_id=(select auth.uid()) and ps.is_active=true)
);
drop policy if exists pickup_events_admin_manage on public.pickup_events;
create policy pickup_events_admin_manage on public.pickup_events for all to authenticated using (private.is_admin()) with check (private.is_admin());
drop policy if exists orders_pickup_staff_read on public.orders;
create policy orders_pickup_staff_read on public.orders for select to authenticated using (
  fulfilment_method='pickup' and exists (select 1 from public.pickup_staff ps where ps.station_id=orders.pickup_station_id and ps.user_id=(select auth.uid()) and ps.is_active=true)
);
drop policy if exists order_items_pickup_staff_read on public.order_items;
create policy order_items_pickup_staff_read on public.order_items for select to authenticated using (
  exists (select 1 from public.orders o join public.pickup_staff ps on ps.station_id=o.pickup_station_id
    where o.id=order_items.order_id and o.fulfilment_method='pickup' and ps.user_id=(select auth.uid()) and ps.is_active=true)
);
create or replace function public.claim_pickup_staff_invite(p_code text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_station public.pickup_stations%rowtype; v_invite public.pickup_staff_invites%rowtype; v_hash text;
begin
  if (select auth.uid()) is null then raise exception 'Sign in before claiming a pickup staff invitation'; end if;
  if coalesce(trim(p_code),'')='' then raise exception 'Enter your pickup staff invitation code'; end if;
  v_hash:=encode(extensions.digest(convert_to(upper(trim(p_code)),'UTF8'),'sha256'),'hex');
  select * into v_invite from public.pickup_staff_invites where code_hash=v_hash and is_active=true and redeemed_at is null and expires_at>now() for update;
  if not found then raise exception 'This invitation code is invalid, expired or already used'; end if;
  select * into v_station from public.pickup_stations where id=v_invite.station_id and is_active=true;
  if not found then raise exception 'This pickup station is no longer active'; end if;
  insert into public.pickup_staff(user_id,station_id,is_active) values((select auth.uid()),v_station.id,true)
  on conflict(user_id) do update set station_id=excluded.station_id,is_active=true;
  update public.pickup_staff_invites set is_active=false,redeemed_by=(select auth.uid()),redeemed_at=now() where id=v_invite.id;
  return jsonb_build_object('station_id',v_station.id,'station_name',v_station.name,'county',v_station.county,'town',v_station.town);
end;
$function$;
create or replace function public.record_pickup_event(p_order_id uuid,p_event_type text,p_notes text default null)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_staff public.pickup_staff%rowtype; v_order public.orders%rowtype; v_event_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'Sign in required'; end if;
  if p_event_type not in ('received','ready','collected','exception') then raise exception 'Unsupported pickup event'; end if;
  select * into v_staff from public.pickup_staff where user_id=(select auth.uid()) and is_active=true;
  if not found then raise exception 'Your account is not registered as active pickup staff'; end if;
  select * into v_order from public.orders where id=p_order_id and fulfilment_method='pickup' and pickup_station_id=v_staff.station_id for update;
  if not found then raise exception 'This order is not assigned to your pickup station'; end if;
  if v_order.order_status in ('cancelled','refunded') then raise exception 'Cancelled or refunded orders cannot be collected'; end if;
  if p_event_type='ready' and not exists (select 1 from public.pickup_events where order_id=p_order_id and station_id=v_staff.station_id and event_type='received') then raise exception 'Record parcel received before marking it ready'; end if;
  if p_event_type='collected' then
    if not exists (select 1 from public.pickup_events where order_id=p_order_id and station_id=v_staff.station_id and event_type='ready') then raise exception 'Mark the parcel ready before collection'; end if;
    if v_order.payment_method<>'cash_on_delivery' and v_order.payment_status<>'paid' then raise exception 'This order must be paid before it can be collected'; end if;
  end if;
  if exists (select 1 from public.pickup_events where order_id=p_order_id and station_id=v_staff.station_id and event_type=p_event_type) and p_event_type<>'exception' then return jsonb_build_object('success',true,'duplicate',true); end if;
  insert into public.pickup_events(order_id,station_id,event_type,notes,recorded_by) values(p_order_id,v_staff.station_id,p_event_type,nullif(trim(coalesce(p_notes,'')),''),(select auth.uid())) returning id into v_event_id;
  if p_event_type='collected' then
    update public.orders set order_status='delivered',payment_status=case when payment_method='cash_on_delivery' then 'paid' else payment_status end,updated_at=now() where id=p_order_id;
  end if;
  return jsonb_build_object('success',true,'event_id',v_event_id,'event_type',p_event_type);
end;
$function$;
revoke all on function public.claim_pickup_staff_invite(text) from public,anon;
grant execute on function public.claim_pickup_staff_invite(text) to authenticated;
revoke all on function public.record_pickup_event(uuid,text,text) from public,anon;
grant execute on function public.record_pickup_event(uuid,text,text) to authenticated;
