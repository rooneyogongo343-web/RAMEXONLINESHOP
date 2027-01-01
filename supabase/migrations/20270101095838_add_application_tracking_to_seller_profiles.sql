alter table public.supplier_profiles
  add column if not exists application_number text,
  add column if not exists application_source text not null default 'online',
  add column if not exists review_notes text,
  add column if not exists reviewed_by uuid references auth.users(id) on delete set null,
  add column if not exists reviewed_at timestamptz;

alter table public.supplier_profiles
  alter column application_number set default (
    'RMS-' || to_char(now(), 'YYYY') || '-' ||
    lpad(nextval('public.seller_application_number_seq')::text, 6, '0')
  );

update public.supplier_profiles
set application_number =
  'RMS-' || to_char(created_at, 'YYYY') || '-' ||
  lpad(nextval('public.seller_application_number_seq')::text, 6, '0')
where application_number is null;

alter table public.supplier_profiles
  alter column application_number set not null;

alter table public.supplier_profiles
  add constraint supplier_profiles_application_source_check
  check (application_source in ('online', 'physical'));

create unique index if not exists supplier_profiles_application_number_uidx
  on public.supplier_profiles(application_number);

revoke execute on function public.admin_add_seller_by_email(text,text,text,text,text,text,text) from public, anon;
grant execute on function public.admin_add_seller_by_email(text,text,text,text,text,text,text) to authenticated;
