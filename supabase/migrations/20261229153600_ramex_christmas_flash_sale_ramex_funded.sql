create table if not exists public.ramex_campaigns (
 id text primary key,title text not null,discount_percent numeric(5,2) not null check(discount_percent between 0 and 100),
 funded_by text not null default 'ramex' check(funded_by='ramex'),is_active boolean not null default false,
 starts_at timestamptz not null default now(),ends_at timestamptz,created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),check(ends_at is null or ends_at>starts_at)
);
alter table public.ramex_campaigns enable row level security;
drop policy if exists "Public can read active RAMEX campaigns" on public.ramex_campaigns;
create policy "Public can read active RAMEX campaigns" on public.ramex_campaigns for select to anon,authenticated using(is_active=true and starts_at<=now() and (ends_at is null or ends_at>now()));
revoke all on public.ramex_campaigns from anon,authenticated;
grant select on public.ramex_campaigns to anon,authenticated;
insert into public.ramex_campaigns(id,title,discount_percent,funded_by,is_active,starts_at,ends_at)
values('christmas_flash_sale','RAMEX Christmas Flash Sale',10,'ramex',true,now(),null)
on conflict(id) do update set title=excluded.title,discount_percent=excluded.discount_percent,funded_by='ramex',is_active=true,starts_at=excluded.starts_at,ends_at=null,updated_at=now();

CREATE OR REPLACE FUNCTION public.place_order(p_recipient_name text, p_phone text, p_county text, p_town text, p_delivery_address text, p_items jsonb, p_fulfilment_method text, p_pickup_station_id uuid, p_customer_note text DEFAULT NULL::text, p_payment_method text DEFAULT 'cash_on_delivery'::text, p_discount_code text DEFAULT NULL::text, p_voucher_code text DEFAULT NULL::text)
 RETURNS TABLE(order_id uuid, order_number text, total_amount numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_order_id uuid;
  v_order_number text;
  v_subtotal numeric(12,2):=0;
  v_discount numeric(12,2):=0;
  v_code_discount numeric(12,2):=0;
  v_flash_percent numeric(5,2):=0;
  v_voucher_amount numeric(12,2):=0;
  v_delivery_fee numeric(12,2):=0;
  v_delivery_zone_id uuid;
  v_total numeric(12,2):=0;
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
  v_station public.pickup_stations%rowtype;
  v_fulfilment_method text;
begin
  if auth.uid() is null then raise exception 'Please sign in before placing an order'; end if;
  if p_payment_method not in ('cash_on_delivery','flutterwave_card','mpesa') then
    raise exception 'Unsupported payment method. Choose M-Pesa or Cash on Delivery.';
  end if;
  v_fulfilment_method:=coalesce(nullif(lower(trim(p_fulfilment_method)),''),'delivery');
  if v_fulfilment_method not in ('delivery','pickup') then raise exception 'Unsupported fulfilment method'; end if;
  if coalesce(trim(p_recipient_name),'')='' or coalesce(trim(p_phone),'')='' then raise exception 'Enter your name and phone number'; end if;
  if v_fulfilment_method='pickup' then
    if p_pickup_station_id is null then raise exception 'Choose an active pickup station'; end if;
    select * into v_station from public.pickup_stations where id=p_pickup_station_id and is_active=true for share;
    if not found then raise exception 'This pickup station is unavailable'; end if;
    v_delivery_zone_id:=null; v_delivery_fee:=0;
  else
    if p_pickup_station_id is not null then raise exception 'A pickup station cannot be attached to a delivery order'; end if;
    if coalesce(trim(p_county),'')='' or coalesce(trim(p_town),'')='' or coalesce(trim(p_delivery_address),'')='' then raise exception 'Complete all delivery details'; end if;
    select id,fee into v_delivery_zone_id,v_delivery_fee from public.delivery_zones
    where is_active=true and lower(trim(county))=lower(trim(p_county)) and lower(trim(town))=lower(trim(p_town)) for share;
    if not found then raise exception 'Delivery is not yet configured for this town. Please contact RAMEX support or choose a supported town.'; end if;
  end if;

  if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then
    raise exception 'Your cart is empty';
  end if;
  if exists(select 1 from jsonb_array_elements(p_items) x group by x->>'product_id' having count(*)>1) then
    raise exception 'Your cart contains a duplicate product';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if coalesce(v_item->>'product_id','') !~* '^[0-9a-f-]{36}$' then
      raise exception 'A product in your cart has an invalid identifier';
    end if;
    v_product_id:=(v_item->>'product_id')::uuid;
    if coalesce(v_item->>'quantity','') !~ '^[0-9]+$' then raise exception 'Invalid product quantity'; end if;
    v_quantity:=(v_item->>'quantity')::integer;
    if v_quantity<1 or v_quantity>20 then raise exception 'Each product quantity must be between 1 and 20'; end if;
    select * into v_product from public.products where id=v_product_id and status='approved' for update;
    if not found then raise exception 'A product in your cart is no longer available'; end if;
    if v_product.stock_quantity<v_quantity then raise exception 'Insufficient stock for %',v_product.name; end if;
    v_subtotal:=v_subtotal+(v_product.price*v_quantity);
  end loop;

  select c.discount_percent into v_flash_percent from public.ramex_campaigns c where c.id='christmas_flash_sale' and c.is_active=true and c.starts_at<=now() and (c.ends_at is null or c.ends_at>now());
  v_flash_percent:=coalesce(v_flash_percent,0);
  if v_flash_percent<0 or v_flash_percent>100 then raise exception 'Invalid RAMEX flash sale setting'; end if;
  v_discount:=round(v_subtotal*v_flash_percent/100,2);
  if coalesce(trim(p_discount_code),'')<>'' then
    select id,code,discount_type,discount_value,minimum_order,max_uses,uses_count
      into v_discount_id,v_discount_code,v_discount_type,v_discount_value,v_minimum_order,v_max_uses,v_uses_count
    from public.discount_codes
    where upper(code)=upper(trim(p_discount_code)) and is_active=true
      and starts_at<=now() and (expires_at is null or expires_at>now())
    for update;
    if not found then raise exception 'That promocode is invalid, inactive or expired'; end if;
    if v_max_uses is not null and v_uses_count>=v_max_uses then raise exception 'That promocode has reached its usage limit'; end if;
    if v_subtotal<v_minimum_order then raise exception 'Your order does not meet the minimum spend for this promocode'; end if;
    if v_discount_type in ('percentage','percent') then
      if v_discount_value<=0 or v_discount_value>100 then raise exception 'This promocode has an invalid discount setting'; end if;
      v_code_discount:=round(greatest(0,v_subtotal-v_discount)*v_discount_value/100,2);
    elsif v_discount_type in ('fixed','fixed_amount') then
      if v_discount_value<=0 then raise exception 'This promocode has an invalid discount setting'; end if;
      v_code_discount:=least(greatest(0,v_subtotal-v_discount),v_discount_value);
    else raise exception 'This promocode uses an unsupported discount type'; end if;
    v_discount:=least(v_discount+v_code_discount,v_subtotal);
  end if;

  if coalesce(trim(p_voucher_code),'')<>'' then
    select id,balance,status into v_voucher_id,v_voucher_balance,v_voucher_status
    from public.gift_vouchers
    where code=upper(trim(p_voucher_code)) and starts_at<=now()
      and (expires_at is null or expires_at>now())
    for update;
    if not found then raise exception 'That voucher is invalid or expired'; end if;
    if v_voucher_status<>'active' or v_voucher_balance<=0 then raise exception 'That voucher has no remaining balance'; end if;
    v_voucher_amount:=least(v_voucher_balance,greatest(0,v_subtotal-v_discount));
  end if;

  v_total:=greatest(0,v_subtotal-v_discount-v_voucher_amount)+v_delivery_fee;
  v_payment_status:=case when v_total=0 then 'paid' else 'pending' end;
  v_order_status:=case when v_total=0 or p_payment_method='cash_on_delivery' then 'placed' else 'pending_payment' end;

  insert into public.orders(
    customer_id,recipient_name,phone,county,town,delivery_address,delivery_zone_id,fulfilment_method,pickup_station_id,
    subtotal,delivery_fee,total_amount,payment_method,payment_status,order_status,customer_note,
    discount_code_id,discount_code,discount_amount,voucher_id,voucher_code,voucher_amount
  ) values(
    auth.uid(),trim(p_recipient_name),trim(p_phone),case when v_fulfilment_method='pickup' then v_station.county else trim(p_county) end,case when v_fulfilment_method='pickup' then v_station.town else trim(p_town) end,case when v_fulfilment_method='pickup' then v_station.address else trim(p_delivery_address) end,v_delivery_zone_id,v_fulfilment_method,case when v_fulfilment_method='pickup' then v_station.id else null end,
    v_subtotal,v_delivery_fee,v_total,
    case when v_total=0 and v_voucher_id is not null then 'voucher' when v_total=0 then 'promocode' else p_payment_method end,
    v_payment_status,v_order_status,nullif(trim(coalesce(p_customer_note,'')),''),
    v_discount_id,v_discount_code,v_discount,v_voucher_id,
    case when v_voucher_id is null then null else upper(trim(p_voucher_code)) end,v_voucher_amount
  ) returning id,orders.order_number into v_order_id,v_order_number;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_product_id:=(v_item->>'product_id')::uuid;
    v_quantity:=(v_item->>'quantity')::integer;
    select * into v_product from public.products where id=v_product_id;
    update public.products set stock_quantity=stock_quantity-v_quantity,updated_at=now() where id=v_product_id;
    insert into public.order_items(order_id,product_id,supplier_id,product_name,product_sku,unit_price,quantity,line_total)
    values(v_order_id,v_product.id,v_product.supplier_id,v_product.name,v_product.sku,v_product.price,v_quantity,v_product.price*v_quantity);
  end loop;

  if v_discount_id is not null then
    update public.discount_codes set uses_count=uses_count+1 where id=v_discount_id;
    insert into public.discount_code_redemptions(discount_code_id,order_id,customer_id,amount)
    values(v_discount_id,v_order_id,auth.uid(),v_code_discount);
  end if;
  if v_voucher_id is not null then
    update public.gift_vouchers set balance=balance-v_voucher_amount,
      status=case when balance-v_voucher_amount<=0 then 'redeemed' else 'active' end,updated_at=now()
    where id=v_voucher_id;
    insert into public.gift_voucher_redemptions(voucher_id,order_id,customer_id,amount)
    values(v_voucher_id,v_order_id,auth.uid(),v_voucher_amount);
  end if;

  return query select v_order_id,v_order_number,v_total;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.preview_checkout_discounts(p_subtotal numeric, p_discount_code text DEFAULT NULL::text, p_voucher_code text DEFAULT NULL::text)
 RETURNS TABLE(discount_amount numeric, voucher_amount numeric, payable_amount numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_discount numeric(12,2):=0;
  v_code_discount numeric(12,2):=0;
  v_flash_percent numeric(5,2):=0;
  v_voucher numeric(12,2):=0;
  v_type text;
  v_value numeric(12,2);
  v_minimum numeric(12,2);
  v_max integer;
  v_uses integer;
  v_balance numeric(12,2);
  v_status text;
begin
  if auth.uid() is null then raise exception 'Sign in to apply promotions and vouchers'; end if;
  if p_subtotal is null or p_subtotal<0 then raise exception 'Invalid order subtotal'; end if;

  select c.discount_percent into v_flash_percent from public.ramex_campaigns c where c.id='christmas_flash_sale' and c.is_active=true and c.starts_at<=now() and (c.ends_at is null or c.ends_at>now());
  v_flash_percent:=coalesce(v_flash_percent,0);
  if v_flash_percent<0 or v_flash_percent>100 then raise exception 'Invalid RAMEX flash sale setting'; end if;
  v_discount:=round(p_subtotal*v_flash_percent/100,2);
  if coalesce(trim(p_discount_code),'')<>'' then
    select discount_type,discount_value,minimum_order,max_uses,uses_count
      into v_type,v_value,v_minimum,v_max,v_uses
    from public.discount_codes
    where upper(code)=upper(trim(p_discount_code)) and is_active=true
      and starts_at<=now() and (expires_at is null or expires_at>now());
    if not found then raise exception 'That promocode is invalid, inactive or expired'; end if;
    if v_max is not null and v_uses>=v_max then raise exception 'That promocode has reached its usage limit'; end if;
    if p_subtotal<coalesce(v_minimum,0) then raise exception 'Your order does not meet the minimum spend for this promocode'; end if;
    if v_type in ('percentage','percent') then
      if v_value<=0 or v_value>100 then raise exception 'Invalid promocode discount'; end if;
      v_code_discount:=round(greatest(0,p_subtotal-v_discount)*v_value/100,2);
    elsif v_type in ('fixed','fixed_amount') then
      if v_value<=0 then raise exception 'Invalid promocode discount'; end if;
      v_code_discount:=least(greatest(0,p_subtotal-v_discount),v_value);
    else
      raise exception 'Unsupported promocode type';
    end if;
    v_discount:=least(v_discount+v_code_discount,p_subtotal);
  end if;

  if coalesce(trim(p_voucher_code),'')<>'' then
    select balance,status into v_balance,v_status from public.gift_vouchers
    where code=upper(trim(p_voucher_code)) and starts_at<=now()
      and (expires_at is null or expires_at>now());
    if not found then raise exception 'That voucher is invalid or expired'; end if;
    if v_status<>'active' or v_balance<=0 then raise exception 'That voucher has no remaining balance'; end if;
    v_voucher:=least(v_balance,greatest(0,p_subtotal-v_discount));
  end if;

  return query select v_discount,v_voucher,greatest(0,p_subtotal-v_discount-v_voucher);
end;
$function$
;
