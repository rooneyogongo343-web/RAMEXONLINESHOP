-- Enforce one customer return request per order and require a delivered, paid order.
create unique index if not exists return_requests_one_per_order_idx
  on public.return_requests(order_id);

create or replace function private.validate_customer_return_request()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if not exists (
    select 1 from public.orders o
    where o.id = new.order_id
      and o.customer_id = new.customer_id
      and o.order_status = 'delivered'
      and o.payment_status = 'paid'
  ) then
    raise exception 'A return can only be requested for an order that has been delivered and paid';
  end if;
  new.status := 'submitted';
  new.updated_at := now();
  return new;
end;
$function$;

drop trigger if exists validate_customer_return_request on public.return_requests;
create trigger validate_customer_return_request
before insert on public.return_requests
for each row execute function private.validate_customer_return_request();
