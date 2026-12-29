-- Allow RAMEX administrators to moderate product approval and featured status.
-- Preserve the restriction for all non-admin authenticated users.
create or replace function private.prevent_supplier_moderation_changes()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if private.is_admin() then
    return new;
  end if;

  if (select auth.uid()) is not null
     and (new.status is distinct from old.status
          or new.is_featured is distinct from old.is_featured) then
    raise exception 'Only RAMEX administrators can change product approval or featured status';
  end if;

  return new;
end;
$function$;
