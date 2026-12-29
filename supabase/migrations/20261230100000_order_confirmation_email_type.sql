alter table public.order_email_notifications
  drop constraint if exists order_email_notifications_email_type_check;

alter table public.order_email_notifications
  add constraint order_email_notifications_email_type_check
  check (email_type = any (array['placed','confirmed','processing','shipped','delivered','cancelled']::text[]));
