-- Friends of Pakistan Fellowship — review portal tuning (follows 20261229000200_review_admin.sql).
-- Apply to staging first (summit-fellowship-staging); production only after the owner approves.
--
-- 1. Move/save race. review_move_application now locks the application's assignment row
--    (select ... for update) before it clears the review and reassigns. A reviewer's first save
--    (INSERT into review_scores) takes a share lock on the same assignment row in a trigger and
--    re-checks that it is still theirs, so the two serialise:
--      * save first: the move waits, then deletes the saved row;
--      * move first: the save waits, then sees the new reviewer and is refused (42501).
--    Lock order is the same in both (assignment row, then review_scores), so they cannot deadlock.
--    Updates need no extra lock: the move's delete takes the review row's lock, so an update either
--    lands before the delete (and is deleted) or finds no row.
--    Recovery, should a stale review ever be found on a moved application: move the application to
--    another reviewer and back again. Each move clears the review in the same transaction.
-- 2. A submitted review stays submitted: a trigger refuses any change from 'submitted' to another
--    status made through the API by anyone but the admin (the page already refuses it; this is
--    the database's own guarantee). Owner-level paths (SQL editor, migrations) are not affected.

-- ---------- 1. Move with a row lock ----------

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
  if not exists (select 1 from public.review_reviewers r where r.id = p_reviewer_id and not r.is_admin) then
    raise exception 'no such reviewer' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.review_applications a where a.id = p_application_id) then
    raise exception 'no such application' using errcode = 'P0002';
  end if;

  -- Lock the assignment row (if any) for the rest of the transaction: a reviewer's first save on
  -- this application waits here (see review_scores_check_assignment) until the move commits.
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

-- ---------- 1b. A new review must sit on its author's current assignment (with a share lock) ----------
-- SECURITY DEFINER: a reviewer may not lock review_assignments rows themselves (that needs UPDATE).

create or replace function public.review_scores_check_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1
     from public.review_assignments a
    where a.application_id = new.application_id
      and a.reviewer_id = new.reviewer_id
      for share;
  if not found then
    raise exception 'this application is not assigned to this reviewer' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.review_scores_check_assignment() from public, anon;
grant execute on function public.review_scores_check_assignment() to authenticated;

create trigger review_scores_check_assignment
  before insert on public.review_scores
  for each row execute function public.review_scores_check_assignment();

-- ---------- 2. A submitted review stays submitted ----------
-- Runs as the caller (not SECURITY DEFINER), so current_user tells API callers (anon,
-- authenticated) apart from owner-level sessions.

create or replace function public.review_scores_keep_submitted()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'submitted' and new.status <> 'submitted'
     and current_user in ('anon', 'authenticated')
     and not public.review_is_admin() then
    raise exception 'a submitted review stays submitted' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.review_scores_keep_submitted() from public, anon, authenticated;

create trigger review_scores_keep_submitted
  before update on public.review_scores
  for each row execute function public.review_scores_keep_submitted();
