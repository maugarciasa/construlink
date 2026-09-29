-- A malformed timezone makes date-sensitive financial commands and summaries fail.
create or replace function public.validate_work_timezone()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_timezone_names as timezone_name
    where timezone_name.name = new.timezone
  ) then
    raise exception using errcode = '22023', message = 'work timezone is invalid';
  end if;

  return new;
end;
$$;

create trigger works_validate_timezone
before insert or update of timezone on public.works
for each row execute function public.validate_work_timezone();

revoke all on function public.validate_work_timezone() from public, anon, authenticated, service_role;
