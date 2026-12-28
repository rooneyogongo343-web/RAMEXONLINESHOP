-- RAMEX Online Shop initial schema
-- Run this migration in the Supabase SQL Editor after creating your project.
-- Never expose the Supabase service_role key in the browser.

create extension if not exists pgcrypto;

create type public.account_role as enum ('customer', 'seller', 'admin');
create type public.order_status as enum ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  role public.account_role not null default 'customer',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  description text,
  image_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.sellers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  store_name text not null,
  store_slug text not null unique,
  description text,
  phone text,
  approval_status text not null default 'pending' check (approval_status in ('pending','approved','rejected','suspended')),
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid references public.sellers(id) on delete set null,
  category_id uuid references public.categories(id) on delete set null,
  name text not null,
  slug text not null unique,
  description text,
  price_kes numeric(12,2) not null check (price_kes >= 0),
  compare_at_price_kes numeric(12,2) check (compare_at_price_kes is null or compare_at_price_kes >= price_kes),
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  image_urls text[] not null default '{}',
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  recipient_name text not null,
  phone text not null,
  county text not null,
  town text not null,
  address_line text not null,
  delivery_notes text,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  customer_id uuid not null references public.profiles(id),
  address_id uuid references public.addresses(id) on delete set null,
  status public.order_status not null default 'pending',
  subtotal_kes numeric(12,2) not null check (subtotal_kes >= 0),
  delivery_fee_kes numeric(12,2) not null default 0 check (delivery_fee_kes >= 0),
  total_kes numeric(12,2) not null check (total_kes >= 0),
  payment_method text,
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','pending','paid','failed','refunded')),
  payment_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  unit_price_kes numeric(12,2) not null check (unit_price_kes >= 0),
  quantity integer not null check (quantity > 0),
  line_total_kes numeric(12,2) not null check (line_total_kes >= 0)
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  unique(product_id, customer_id)
);

create index products_category_idx on public.products(category_id);
create index products_published_idx on public.products(is_published);
create index orders_customer_idx on public.orders(customer_id);
create index order_items_order_idx on public.order_items(order_id);

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.sellers enable row level security;
alter table public.products enable row level security;
alter table public.addresses enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.reviews enable row level security;

create policy "Profiles can read own profile" on public.profiles for select to authenticated using (auth.uid() = id);
create policy "Profiles can update own profile" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
create policy "Anyone can read active categories" on public.categories for select using (is_active = true);
create policy "Anyone can read published products" on public.products for select using (is_published = true);
create policy "Sellers can read own seller record" on public.sellers for select to authenticated using (profile_id = auth.uid());
create policy "Customers can manage own addresses" on public.addresses for all to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());
create policy "Customers can read own orders" on public.orders for select to authenticated using (customer_id = auth.uid());
create policy "Customers can read own order items" on public.order_items for select to authenticated using (
  exists (select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid())
);
create policy "Anyone can read reviews" on public.reviews for select using (true);
create policy "Customers can create own reviews" on public.reviews for insert to authenticated with check (customer_id = auth.uid());

-- Profile creation trigger for new signups.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Seed the initial storefront categories.
insert into public.categories (name, slug) values
  ('Electronics','electronics'),('Fashion','fashion'),('Home & Living','home-living'),
  ('Beauty','beauty'),('Sports','sports'),('Baby & Kids','baby-kids'),
  ('Books','books'),('Accessories','accessories')
on conflict (slug) do nothing;