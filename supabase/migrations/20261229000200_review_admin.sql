-- Friends of Pakistan Fellowship — review portal: admin moves an application to another reviewer.
-- Follows 20261229000000_review_portal.sql and 20261229000100_review_hardening.sql.
-- Apply to staging first (summit-fellowship-staging); production only after the owner approves.
--
-- Moving an application clears its review (draft or submitted): the new reviewer starts fresh. The
-- move and the clearing happen in one transaction here, so an application can never end up with
-- the new reviewer and the old reviewer's scores. Called by the admin page's moveApplication action
-- with the admin's own session.
--   * Refused (42501) unless the caller is the admin (review_is_admin()).
--   * The target must be a reviewer who is not an admin (assignment only goes to reviewers), and the
--     application must be one under review (in review_applications: 2027, latest, not excluded).
--   * Moving to the reviewer it already has changes nothing and keeps the review.
-- Returns true when the application was moved, false when it already had that reviewer.

create or replace function public.review_move_application(p_application_id uuid, p_reviewer_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not public.review_is_admin() then
    raise exception 'only the admin can move applications' using errcode = '42501';
  end if;
  if not exists (select 1 from public.review_reviewers r where r.id = p_reviewer_id and not r.is_admin) then
    raise exception 'no such reviewer' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.review_applications a where a.id = p_application_id) then
    raise exception 'no such application' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.review_assignments a
              where a.application_id = p_application_id and a.reviewer_id = p_reviewer_id) then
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
