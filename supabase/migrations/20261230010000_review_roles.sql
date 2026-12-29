-- Friends of Pakistan Fellowship — review portal: reviewing on/off, admins are permanent
-- (owner decision 2026-12-30). Follows 20261230000000_review_admins_review.sql.
-- Apply to staging first (summit-fellowship-staging); production only after the owner approves.
--
-- 1. review_reviewers.reviews: the "reviewing" switch. On (the default) means the person gets
--    applications from Assign and can be chosen in Move. Any admin can switch anyone, admins
--    included, but only through review_set_reviewing() (below), which also hands back their
--    not-started applications.
-- 2. Admin rights are permanent. Through the API (anon, authenticated) nobody can delete an admin's
--    row, take away is_admin, change anyone's user_id or email, or change `reviews` directly (that
--    goes through review_set_reviewing so the unassigning stays atomic). Admins can still make a
--    reviewer an admin (is_admin false -> true, row-level security already limits updates to admins).
--    Owner-level sessions (SQL editor, migrations, SECURITY DEFINER functions) are not affected.
-- 3. An assignment can only go to someone with reviewing on (trigger, for every writer), and
--    review_move_application refuses a target with reviewing off ('no such reviewer', P0002).

-- ---------- 1. The reviewing switch ----------

alter table public.review_reviewers add column reviews boolean not null default true;

-- ---------- 2. Admins are permanent (API callers only) ----------
-- Runs as the caller (not SECURITY DEFINER), so current_user tells API callers apart from
-- owner-level sessions, as in review_scores_keep_submitted.

create or replace function public.review_reviewers_protect()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.is_admin then
      raise exception 'an admin cannot be removed' using errcode = '42501';
    end if;
    return old;
  end if;

  if old.is_admin and not new.is_admin then
    raise exception 'admin rights cannot be taken away' using errcode = '42501';
  end if;
  if new.user_id is distinct from old.user_id or new.email is distinct from old.email then
    raise exception 'a reviewer''s login and email cannot be changed here' using errcode = '42501';
  end if;
  if new.reviews is distinct from old.reviews then
    raise exception 'use review_set_reviewing() to turn reviewing on or off' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.review_reviewers_protect() from public, anon, authenticated;

create trigger review_reviewers_protect
  before update or delete on public.review_reviewers
  for each row execute function public.review_reviewers_protect();

-- ---------- 3. Assignments only to people with reviewing on ----------
-- SECURITY DEFINER so it can take a share lock on the reviewer row: review_set_reviewing() updates
-- that row first, so an Assign running at the same time either lands before it (and is then
-- unassigned by it) or waits and is refused.

create or replace function public.review_assignments_check_reviewing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reviews boolean;
begin
  select r.reviews into v_reviews
    from public.review_reviewers r
   where r.id = new.reviewer_id
     for share;
  if v_reviews is distinct from true then
    raise exception 'this person is not on the reviewers list' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.review_assignments_check_reviewing() from public, anon;
grant execute on function public.review_assignments_check_reviewing() to authenticated;

create trigger review_assignments_check_reviewing
  before insert or update of reviewer_id on public.review_assignments
  for each row execute function public.review_assignments_check_reviewing();

-- ---------- Move: the target must have reviewing on ----------
-- As 20261230000000_review_admins_review.sql, plus `and r.reviews`.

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
  if not exists (select 1 from public.review_reviewers r where r.id = p_reviewer_id and r.reviews) then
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

-- ---------- review_set_reviewing ----------
-- Turns a person's reviewing on or off (admins only). Turning it off hands their applications back
-- to unassigned, but only when none of them has a review row (draft or submitted); otherwise it
-- refuses (P0001, the count in the message and in HINT) and changes nothing. Returns how many
-- applications went back to unassigned (0 when turning on).
-- Locks, in order: the reviewer row (blocks new assignments to them, see the trigger above), then
-- their assignment rows FOR UPDATE (a reviewer's first save waits on these, as with a move), then
-- counts review rows. Same order as review_move_application, so they cannot deadlock.

create or replace function public.review_set_reviewing(p_reviewer_id uuid, p_on boolean)
returns int
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_started int;
  v_removed int;
begin
  if not public.review_is_admin() then
    raise exception 'only an admin can change who reviews' using errcode = '42501';
  end if;
  if p_reviewer_id is null or p_on is null then
    raise exception 'missing reviewer or setting' using errcode = '22004';
  end if;

  perform 1 from public.review_reviewers r where r.id = p_reviewer_id for update;
  if not found then
    raise exception 'no such reviewer' using errcode = 'P0002';
  end if;

  if p_on then
    update public.review_reviewers r set reviews = true where r.id = p_reviewer_id;
    return 0;
  end if;

  perform 1 from public.review_assignments a where a.reviewer_id = p_reviewer_id for update;

  select count(*) into v_started
    from public.review_assignments a
    join public.review_scores s on s.application_id = a.application_id
   where a.reviewer_id = p_reviewer_id;
  if v_started > 0 then
    raise exception '% application(s) with a review started', v_started
      using errcode = 'P0001', hint = v_started::text;
  end if;

  update public.review_reviewers r set reviews = false where r.id = p_reviewer_id;
  delete from public.review_assignments a where a.reviewer_id = p_reviewer_id;
  get diagnostics v_removed = row_count;
  return v_removed;
end;
$$;

revoke all on function public.review_set_reviewing(uuid, boolean) from public, anon;
grant execute on function public.review_set_reviewing(uuid, boolean) to authenticated;
