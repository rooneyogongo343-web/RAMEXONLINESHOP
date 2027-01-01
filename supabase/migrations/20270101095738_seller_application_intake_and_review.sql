create sequence if not exists public.seller_application_number_seq;

create table if not exists public.seller_applications (
  id uuid primary key default gen_random_uuid(),
  application_number text not null unique default (
    'RMS-' || to_char(now(), 'YYYY') || '-' ||
    lpad(nextval('public.seller_application_number_seq')::text, 6, '0')
  ),
  application_source text not null check (application_source in ('online', 'physical')),
  applicant_user_id uuid references auth.users(id) on delete set null,
  seller_type text not null default 'business' check (seller_type in ('individual', 'business')),
  legal_name text not null,
  business_name text not null,
  phone text not null,
  email text not null,
  county text not null,
  physical_shop_address text not null,
  product_categories text[] not null default '{}',
  business_description text,
  seller_experience text,
  fulfilment_plan text,
  preparation_time text,
  status text not null default 'pending_review'
    check (status in ('pending_review', 'documents_required', 'under_verification', 'approved', 'rejected', 'suspended')),
  review_notes text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  linked_supplier_id uuid references public.supplier_profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint seller_application_email_nonblank check (length(trim(email)) > 3),
  constraint seller_application_phone_nonblank check (length(trim(phone)) >= 7)
);

create index if not exists seller_applications_status_created_idx
  on public.seller_applications(status, created_at desc);
create index if not exists seller_applications_email_idx
  on public.seller_applications(lower(email));

alter table public.seller_applications enable row level security;

create policy seller_applications_admin_select
  on public.seller_applications for select to authenticated
  using (private.is_admin());

create policy seller_applications_applicant_select
  on public.seller_applications for select to authenticated
  using (applicant_user_id = (select auth.uid()));

create policy seller_applications_online_insert
  on public.seller_applications for insert to authenticated
  with check (
    application_source = 'online'
    and applicant_user_id = (select auth.uid())
    and status = 'pending_review'
    and reviewed_by is null
    and reviewed_at is null
    and linked_supplier_id is null
  );

create policy seller_applications_physical_insert
  on public.seller_applications for insert to authenticated
  with check (
    private.is_admin()
    and application_source = 'physical'
    and applicant_user_id is null
    and status = 'pending_review'
    and reviewed_by is null
    and reviewed_at is null
    and linked_supplier_id is null
  );

create policy seller_applications_admin_update
  on public.seller_applications for update to authenticated
  using (private.is_admin())
  with check (private.is_admin());

grant select, insert, update on public.seller_applications to authenticated;
grant usage, select on sequence public.seller_application_number_seq to authenticated;
