-- Enable authenticated M-Pesa checkout while keeping orders unpaid until Safaricom confirms the STK callback.
create or replace function public.place_order(
  p_recipient_name text,
  p_phone text,
  p_county text,
  p_town text,
  p_delivery_address text,
  p_items jsonb,
  p_customer_note text default null,
  p_payment_method text default 'cash_on_delivery'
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
  v_item jsonb;
  v_product public.products%rowtype;
  v_quantity integer;
  v_product_id uuid;
  v_order_status text;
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
  if exists (
    select 1 from jsonb_array_elements(p_items) x
    group by x->>'product_id' having count(*) > 1
  ) then raise exception 'Your cart contains a duplicate product'; end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if coalesce(v_item->>'product_id','') !~* '^[0-9a-f-]{36}$' then
      raise exception 'A product in your cart has an invalid identifier';
    end if;
    v_product_id := (v_item->>'product_id')::uuid;
    if coalesce(v_item->>'quantity','') !~ '^[0-9]+$' then
      raise exception 'Invalid product quantity';
    end if;
    v_quantity := (v_item->>'quantity')::integer;
    if v_quantity < 1 or v_quantity > 20 then
      raise exception 'Each product quantity must be between 1 and 20';
    end if;
    select * into v_product from public.products
      where id=v_product_id and status='approved' for update;
    if not found then raise exception 'A product in your cart is no longer available'; end if;
    if v_product.stock_quantity < v_quantity then
      raise exception 'Insufficient stock for %',v_product.name;
    end if;
    update public.products set stock_quantity=stock_quantity-v_quantity,updated_at=now()
      where id=v_product.id;
    v_subtotal := v_subtotal + (v_product.price*v_quantity);
  end loop;

  v_order_status := case when p_payment_method in ('flutterwave_card','mpesa')
    then 'pending_payment' else 'placed' end;

  insert into public.orders(
    customer_id,recipient_name,phone,county,town,delivery_address,
    subtotal,delivery_fee,total_amount,payment_method,payment_status,
    order_status,customer_note
  )
  values(
    auth.uid(),trim(p_recipient_name),trim(p_phone),trim(p_county),trim(p_town),
    trim(p_delivery_address),v_subtotal,0,v_subtotal,p_payment_method,'pending',
    v_order_status,nullif(trim(coalesce(p_customer_note,'')),'')
  )
  returning id,orders.order_number into v_order_id,v_order_number;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_quantity := (v_item->>'quantity')::integer;
    select * into v_product from public.products where id=v_product_id;
    insert into public.order_items(
      order_id,product_id,supplier_id,product_name,product_sku,unit_price,quantity,line_total
    )
    values(
      v_order_id,v_product.id,v_product.supplier_id,v_product.name,v_product.sku,
      v_product.price,v_quantity,v_product.price*v_quantity
    );
  end loop;

  return query select v_order_id,v_order_number,v_subtotal;
end;
$function$;

revoke all on function public.place_order(text,text,text,text,text,jsonb,text,text) from public, anon;
grant execute on function public.place_order(text,text,text,text,text,jsonb,text,text) to authenticated;
