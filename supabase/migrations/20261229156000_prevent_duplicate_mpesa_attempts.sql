-- Prevent two active M-Pesa requests for the same order.
create unique index if not exists payment_transactions_one_pending_mpesa_per_order_idx
on public.payment_transactions(order_id)
where provider='mpesa' and status in ('initiated','pending');
