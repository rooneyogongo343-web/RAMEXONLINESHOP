-- RAMEX seller payout approvals, payment references and audit history.
alter table public.supplier_payouts
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by uuid references auth.users(id),
  add column if not exists paid_by uuid references auth.users(id),
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.supplier_payout_events (
  id uuid primary key default gen_random_uuid(),
  payout_id uuid not null references public.supplier_payouts(id) on delete restrict,
  supplier_id uuid not null references public.supplier_profiles(id) on delete restrict,
  old_status text,
  new_status text not null,
  payout_reference text,
  changed_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.supplier_payout_events enable row level security;

drop policy if exists supplier_payout_events_admin_read on public.supplier_payout_events;
create policy supplier_payout_events_admin_read on public.supplier_payout_events
  for select to authenticated using (private.is_admin());
drop policy if exists supplier_payout_events_supplier_read on public.supplier_payout_events;
create policy supplier_payout_events_supplier_read on public.supplier_payout_events
  for select to authenticated using (exists (
    select 1 from public.supplier_profiles sp
    where sp.id = supplier_payout_events.supplier_id and sp.user_id = (select auth.uid())
  ));
grant select on public.supplier_payout_events to authenticated;

create or replace function public.audit_supplier_payout_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'paid' and coalesce(nullif(trim(new.payout_reference), ''), '') = '' then
    raise exception 'A payment reference is required before marking a seller payout as paid';
  end if;
  if new.status is distinct from old.status then
    if new.status = 'approved' and old.status <> 'pending' then
      raise exception 'Only pending payouts can be approved';
    end if;
    if new.status = 'paid' and old.status <> 'approved' then
      raise exception 'Only approved payouts can be marked as paid';
    end if;
    if new.status = 'rejected' and old.status not in ('pending','approved') then
      raise exception 'Only pending or approved payouts can be rejected';
    end if;
    if new.status = 'approved' then
      new.approved_at := now();
      new.approved_by := auth.uid();
    elsif new.status = 'paid' then
      new.paid_at := now();
      new.paid_by := auth.uid();
    end if;
    new.updated_at := now();
    insert into public.supplier_payout_events(
      payout_id,supplier_id,old_status,new_status,payout_reference,changed_by
    ) values (new.id,new.supplier_id,old.status,new.status,new.payout_reference,auth.uid());
  elsif new.payout_reference is distinct from old.payout_reference then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists supplier_payout_audit_trigger on public.supplier_payouts;
create trigger supplier_payout_audit_trigger
before update on public.supplier_payouts
for each row execute function public.audit_supplier_payout_change();
revoke all on function public.audit_supplier_payout_change() from public, anon, authenticated;
