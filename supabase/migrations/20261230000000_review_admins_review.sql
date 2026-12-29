-- Friends of Pakistan Fellowship — review portal: admins review too (owner decision 2026-12-30).
-- Follows 20261229000300_review_tuning.sql. review_move_application may now move an application to any
-- reviewer, admins included (assignment in the app already includes admins). Otherwise unchanged.

create or replace function public.review_move_application(p_application_id uuid, p_reviewer_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_current uuid;
begin
  if not public.review_is_admin() then
    raise exception 'only the admin can move applications' using errcode = '42501';
  end if;
  if not exists (select 1 from public.review_reviewers r where r.id = p_reviewer_id) then
    raise exception 'no such reviewer' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.review_applications a where a.id = p_application_id) then
    raise exception 'no such application' using errcode = 'P0002';
  end if;

  select a.reviewer_id into v_current
    from public.review_assignments a
   where a.application_id = p_application_id
     for update;

  if v_current = p_reviewer_id then
    return false;
  end if;

  delete from public.review_scores s where s.application_id = p_application_id;
  insert into public.review_assignments (application_id, reviewer_id)
  values (p_application_id, p_reviewer_id)
  on conflict (application_id) do update
    set reviewer_id = excluded.reviewer_id, assigned_at = now();
  return true;
end;
$$;

revoke all on function public.review_move_application(uuid, uuid) from public, anon;
grant execute on function public.review_move_application(uuid, uuid) to authenticated;
