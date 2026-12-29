-- RAMEX promotions and gift vouchers: atomic application at order creation.
alter table public.orders
  add column if not exists discount_code_id uuid references public.discount_codes(id) on delete set null,
  add column if not exists discount_code text,
  add column if not exists discount_amount numeric(12,2) not null default 0,
  add column if not exists voucher_id uuid,
  add column if not exists voucher_code text,
  add column if not exists voucher_amount numeric(12,2) not null default 0;

create table if not exists public.gift_vouchers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  initial_value numeric(12,2) not null check (initial_value > 0),
  balance numeric(12,2) not null check (balance >= 0 and balance <= initial_value),
  status text not null default 'active' check (status in ('active','redeemed','expired','cancelled')),
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gift_vouchers_code_upper check (code = upper(code))
);

create table if not exists public.discount_code_redemptions (
  id uuid primary key default gen_random_uuid(),
  discount_code_id uuid not null references public.discount_codes(id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete restrict,
  customer_id uuid not null references auth.users(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  unique (order_id)
);

create table if not exists public.gift_voucher_redemptions (
  id uuid primary key default gen_random_uuid(),
  voucher_id uuid not null references public.gift_vouchers(id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete restrict,
  customer_id uuid not null references auth.users(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  unique (order_id)
);

alter table public.gift_vouchers enable row level security;
alter table public.discount_code_redemptions enable row level security;
alter table public.gift_voucher_redemptions enable row level security;

drop policy if exists gift_vouchers_admin_manage on public.gift_vouchers;
create policy gift_vouchers_admin_manage on public.gift_vouchers
  for all to authenticated using (private.is_admin()) with check (private.is_admin());

drop policy if exists discount_redemptions_admin_read on public.discount_code_redemptions;
create policy discount_redemptions_admin_read on public.discount_code_redemptions
  for select to authenticated using (private.is_admin());

drop policy if exists voucher_redemptions_admin_read on public.gift_voucher_redemptions;
create policy voucher_redemptions_admin_read on public.gift_voucher_redemptions
  for select to authenticated using (private.is_admin());

drop policy if exists voucher_redemptions_customer_read on public.gift_voucher_redemptions;
create policy voucher_redemptions_customer_read on public.gift_voucher_redemptions
  for select to authenticated using (customer_id = (select auth.uid()));

drop function if exists public.place_order(text,text,text,text,text,jsonb,text,text);

create function public.place_order(
  p_recipient_name text,
  p_phone text,
  p_county text,
  p_town text,
  p_delivery_address text,
  p_items jsonb,
  p_customer_note text default null,
  p_payment_method text default 'cash_on_delivery',
  p_discount_code text default null,
  p_voucher_code text default null
)
returns table(order_id uuid, order_number text, total_amount numeric)
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_order_id uuid;
  v_order_number text;
  v_subtotal numeric(12,2) := 0;
  v_discount numeric(12,2) := 0;
  v_voucher_amount numeric(12,2) := 0;
  v_total numeric(12,2) := 0;
  v_item jsonb;
  v_product public.products%rowtype;
  v_quantity integer;
  v_product_id uuid;
  v_order_status text;
  v_payment_status text;
  v_discount_id uuid;
  v_discount_code text;
  v_discount_type text;
  v_discount_value numeric(12,2);
  v_minimum_order numeric(12,2);
  v_max_uses integer;
  v_uses_count integer;
  v_voucher_id uuid;
  v_voucher_balance numeric(12,2);
  v_voucher_status text;
begin
  if auth.uid() is null then raise exception 'Please sign in before placing an order'; end if;
  if p_payment_method not in ('cash_on_delivery','flutterwave_card','mpesa') then
    raise exception 'Unsupported payment method. Choose M-Pesa or Cash on Delivery.';
  end if;
  if coalesce(trim(p_recipient_name),'') = '' or coalesce(trim(p_phone),'') = '' or
     coalesce(trim(p_county),'') = '' or coalesce(trim(p_town),'') = '' or
     coalesce(trim(p_delivery_address),'') = '' then
    raise exception 'Complete all delivery details';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Your cart is empty';
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) x group by x->>'product_id' having count(*) > 1) then
    raise exception 'Your cart contains a duplicate product';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if coalesce(v_item->>'product_id','') !~* '^[0-9a-f-]{36}$' then
      raise exception 'A product in your cart has an invalid identifier';
    end if;
    v_product_id := (v_item->>'product_id')::uuid;
    if coalesce(v_item->>'quantity','') !~ '^[0-9]+$' then raise exception 'Invalid product quantity'; end if;
    v_quantity := (v_item->>'quantity')::integer;
    if v_quantity < 1 or v_quantity > 20 then raise exception 'Each product quantity must be between 1 and 20'; end if;
    select * into v_product from public.products where id=v_product_id and status='approved' for update;
    if not found then raise exception 'A product in your cart is no longer available'; end if;
    if v_product.stock_quantity < v_quantity then raise exception 'Insufficient stock for %',v_product.name; end if;
    v_subtotal := v_subtotal + (v_product.price*v_quantity);
  end loop;

  if coalesce(trim(p_discount_code),'') <> '' then
    select id,code,discount_type,discount_value,minimum_order,max_uses,uses_count
      into v_discount_id,v_discount_code,v_discount_type,v_discount_value,v_minimum_order,v_max_uses,v_uses_count
    from public.discount_codes
    where upper(code)=upper(trim(p_discount_code)) and is_active=true
      and starts_at<=now() and (expires_at is null or expires_at>now())
    for update;
    if not found then raise exception 'That promocode is invalid, inactive or expired'; end if;
    if v_max_uses is not null and v_uses_count>=v_max_uses then raise exception 'That promocode has reached its usage limit'; end if;
    if v_subtotal < v_minimum_order then raise exception 'Your order does not meet the minimum spend for this promocode'; end if;
    if v_discount_type in ('percentage','percent') then
      if v_discount_value<=0 or v_discount_value>100 then raise exception 'This promocode has an invalid discount setting'; end if;
      v_discount := round(v_subtotal*v_discount_value/100,2);
    elsif v_discount_type in ('fixed','fixed_amount') then
      if v_discount_value<=0 then raise exception 'This promocode has an invalid discount setting'; end if;
      v_discount := least(v_subtotal,v_discount_value);
    else
      raise exception 'This promocode uses an unsupported discount type';
    end if;
    v_discount := least(v_discount,v_subtotal);
  end if;

  if coalesce(trim(p_voucher_code),'') <> '' then
    select id,balance,status into v_voucher_id,v_voucher_balance,v_voucher_status
    from public.gift_vouchers
    where code=upper(trim(p_voucher_code)) and starts_at<=now()
      and (expires_at is null or expires_at>now())
    for update;
    if not found then raise exception 'That voucher is invalid or expired'; end if;
    if v_voucher_status<>'active' or v_voucher_balance<=0 then raise exception 'That voucher has no remaining balance'; end if;
    v_voucher_amount := least(v_voucher_balance,greatest(0,v_subtotal-v_discount));
  end if;

  v_total := greatest(0,v_subtotal-v_discount-v_voucher_amount);
  v_payment_status := case when v_total=0 then 'paid' else 'pending' end;
  v_order_status := case when v_total=0 or p_payment_method='cash_on_delivery' then 'placed' else 'pending_payment' end;

  insert into public.orders(
    customer_id,recipient_name,phone,county,town,delivery_address,
    subtotal,delivery_fee,total_amount,payment_method,payment_status,order_status,customer_note,
    discount_code_id,discount_code,discount_amount,voucher_id,voucher_code,voucher_amount
  )
  values(
    auth.uid(),trim(p_recipient_name),trim(p_phone),trim(p_county),trim(p_town),trim(p_delivery_address),
    v_subtotal,0,v_total,case when v_total=0 then 'voucher' else p_payment_method end,
    v_payment_status,v_order_status,nullif(trim(coalesce(p_customer_note,'')),''),
    v_discount_id,v_discount_code,v_discount,v_voucher_id,
    case when v_voucher_id is null then null else upper(trim(p_voucher_code)) end,v_voucher_amount
  )
  returning id,orders.order_number into v_order_id,v_order_number;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::integer;
    select * into v_product from public.products where id=v_product_id;
    update public.products set stock_quantity=stock_quantity-v_quantity,updated_at=now() where id=v_product_id;
    insert into public.order_items(order_id,product_id,supplier_id,product_name,product_sku,unit_price,quantity,line_total)
    values(v_order_id,v_product.id,v_product.supplier_id,v_product.name,v_product.sku,v_product.price,v_quantity,v_product.price*v_quantity);
  end loop;

  if v_discount_id is not null then
    update public.discount_codes set uses_count=uses_count+1 where id=v_discount_id;
    insert into public.discount_code_redemptions(discount_code_id,order_id,customer_id,amount)
      values(v_discount_id,v_order_id,auth.uid(),v_discount);
  end if;
  if v_voucher_id is not null then
    update public.gift_vouchers
      set balance=balance-v_voucher_amount,
          status=case when balance-v_voucher_amount<=0 then 'redeemed' else 'active' end,
          updated_at=now()
      where id=v_voucher_id;
    insert into public.gift_voucher_redemptions(voucher_id,order_id,customer_id,amount)
      values(v_voucher_id,v_order_id,auth.uid(),v_voucher_amount);
  end if;

  return query select v_order_id,v_order_number,v_total;
end;
$function$;

revoke all on function public.place_order(text,text,text,text,text,jsonb,text,text,text,text) from public, anon;
grant execute on function public.place_order(text,text,text,text,text,jsonb,text,text,text,text) to authenticated;
