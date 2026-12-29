-- Friends of Pakistan Fellowship — application review portal (/review).
-- Apply to staging first (summit-fellowship-staging); production only after the owner approves.
--
-- Access model: reviewers sign in with Supabase Auth and the /review pages query Supabase with the
-- reviewer's own session, so the rules below (not page code) decide what each person can do.
--   * Only accounts linked to a row in review_reviewers (user_id = auth.uid()) get any access; any
--     other signed-in account and anon see nothing.
--   * Reviewers read applications only through the view review_applications, which drops the
--     applicant_email column and the answers B3 (email) and B4 (phone). They have no grant on
--     public.applications itself.
--   * Every reviewer can read all reviewers, all assignments and every SUBMITTED review; drafts are
--     visible only to their author and the admin.
--   * A reviewer can insert/update a review only on an application assigned to them, in their own
--     name, and only while the round is unlocked. Only the admin deletes reviews (reassignment),
--     manages reviewers and assignments, and locks the round.
--   * review_excluded (test rows kept out of the review) has no policies: managed in the dashboard.
-- Verification script: supabase/tests/review_portal_rls.sql (runs inside a rolled-back transaction).
--
-- Assignments and reviews point at the application row id. Applications for 2027 are closed, so no
-- resubmission can create a newer is_latest row for an assigned application.

-- ---------- Tables ----------

create table public.review_reviewers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  name text not null,
  email text not null unique,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.review_assignments (
  application_id uuid primary key references public.applications (id),
  reviewer_id uuid not null references public.review_reviewers (id),
  assigned_at timestamptz not null default now()
);

create index review_assignments_reviewer_idx on public.review_assignments (reviewer_id);

create table public.review_scores (
  application_id uuid primary key references public.applications (id),
  reviewer_id uuid not null references public.review_reviewers (id),
  problem smallint check (problem between 1 and 5),
  solution smallint check (solution between 1 and 5),
  evidence smallint check (evidence between 1 and 5),
  scalability smallint check (scalability between 1 and 5),
  scalestrategy smallint check (scalestrategy between 1 and 5),
  recommendation text check (recommendation in ('Strong Yes', 'Yes', 'Maybe', 'No')),
  comments text not null default '',
  status text not null default 'draft' check (status in ('draft', 'submitted')),
  updated_at timestamptz not null default now(),
  submitted_at timestamptz,
  -- A submitted review is complete: all five scores and a recommendation.
  constraint review_scores_submitted_complete check (
    status = 'draft'
    or (problem is not null and solution is not null and evidence is not null
        and scalability is not null and scalestrategy is not null and recommendation is not null)
  )
);

create index review_scores_reviewer_idx on public.review_scores (reviewer_id);

create table public.review_settings (
  id int primary key check (id = 1),
  locked boolean not null default false,
  deadline text not null default ''
);

insert into public.review_settings (id) values (1);

create table public.review_excluded (
  application_id uuid primary key
);

-- ---------- Identity helpers ----------
-- SECURITY DEFINER so policies can look up the caller's reviewer row without recursing through
-- review_reviewers' own policies.

create or replace function public.review_me()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select r.id from public.review_reviewers r where r.user_id = auth.uid();
$$;

create or replace function public.review_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select r.is_admin from public.review_reviewers r where r.user_id = auth.uid()), false);
$$;

revoke all on function public.review_me() from public, anon;
revoke all on function public.review_is_admin() from public, anon;
grant execute on function public.review_me() to authenticated;
grant execute on function public.review_is_admin() to authenticated;

-- ---------- Row-level security ----------

alter table public.review_reviewers enable row level security;
alter table public.review_assignments enable row level security;
alter table public.review_scores enable row level security;
alter table public.review_settings enable row level security;
alter table public.review_excluded enable row level security;

revoke all on public.review_reviewers, public.review_assignments, public.review_scores,
  public.review_settings, public.review_excluded from anon, authenticated;

grant select, insert, update, delete on public.review_reviewers to authenticated;
grant select, insert, update, delete on public.review_assignments to authenticated;
grant select, insert, update, delete on public.review_scores to authenticated;
grant select, update on public.review_settings to authenticated;
-- review_excluded: no grants to anon/authenticated (read only by the view, as its owner).

-- review_reviewers
create policy review_reviewers_select on public.review_reviewers
  for select to authenticated using ((select public.review_me()) is not null);
create policy review_reviewers_insert on public.review_reviewers
  for insert to authenticated with check ((select public.review_is_admin()));
create policy review_reviewers_update on public.review_reviewers
  for update to authenticated using ((select public.review_is_admin())) with check ((select public.review_is_admin()));
create policy review_reviewers_delete on public.review_reviewers
  for delete to authenticated using ((select public.review_is_admin()));

-- review_assignments
create policy review_assignments_select on public.review_assignments
  for select to authenticated using ((select public.review_me()) is not null);
create policy review_assignments_insert on public.review_assignments
  for insert to authenticated with check ((select public.review_is_admin()));
create policy review_assignments_update on public.review_assignments
  for update to authenticated using ((select public.review_is_admin())) with check ((select public.review_is_admin()));
create policy review_assignments_delete on public.review_assignments
  for delete to authenticated using ((select public.review_is_admin()));

-- review_scores: submitted reviews are readable by every reviewer; drafts by author and admin only.
create policy review_scores_select on public.review_scores
  for select to authenticated using (
    (select public.review_me()) is not null
    and (status = 'submitted' or reviewer_id = (select public.review_me()) or (select public.review_is_admin()))
  );

-- Write rule (insert and update): own name, own assignment, round unlocked. A missing settings row
-- makes "not locked" null, which denies the write.
create policy review_scores_insert on public.review_scores
  for insert to authenticated with check (
    reviewer_id = (select public.review_me())
    and exists (select 1 from public.review_assignments a
                 where a.application_id = review_scores.application_id
                   and a.reviewer_id = (select public.review_me()))
    and not (select s.locked from public.review_settings s where s.id = 1)
  );
create policy review_scores_update on public.review_scores
  for update to authenticated
  using (
    reviewer_id = (select public.review_me())
    and exists (select 1 from public.review_assignments a
                 where a.application_id = review_scores.application_id
                   and a.reviewer_id = (select public.review_me()))
    and not (select s.locked from public.review_settings s where s.id = 1)
  )
  with check (
    reviewer_id = (select public.review_me())
    and exists (select 1 from public.review_assignments a
                 where a.application_id = review_scores.application_id
                   and a.reviewer_id = (select public.review_me()))
    and not (select s.locked from public.review_settings s where s.id = 1)
  );
create policy review_scores_delete on public.review_scores
  for delete to authenticated using ((select public.review_is_admin()));

-- review_settings
create policy review_settings_select on public.review_settings
  for select to authenticated using ((select public.review_me()) is not null);
create policy review_settings_update on public.review_settings
  for update to authenticated using ((select public.review_is_admin())) with check ((select public.review_is_admin()));

-- ---------- Reviewer view of applications ----------
-- security_invoker = false (the default, stated on purpose): the view reads public.applications with
-- its owner's privileges, so reviewers need no grant on the table. It exposes rows only to callers
-- with a reviewer row (review_me() is not null), never selects applicant_email, and removes the
-- answers B3 (email) and B4 (phone). security_barrier stops caller-supplied predicates from being
-- evaluated before the view's own filter. Supabase's advisor flags this as a "security definer
-- view"; that is the intended design here.

create view public.review_applications
with (security_invoker = false, security_barrier = true)
as
select a.id,
       a.org_name,
       a.applicant_name,
       a.submitted_at,
       a.screener,
       a.answers - 'B3' - 'B4' as answers
  from public.applications a
 where a.cohort_year = 2027
   and a.is_latest
   and a.id not in (select e.application_id from public.review_excluded e)
   and public.review_me() is not null;

revoke all on public.review_applications from anon, authenticated;
grant select on public.review_applications to authenticated;
