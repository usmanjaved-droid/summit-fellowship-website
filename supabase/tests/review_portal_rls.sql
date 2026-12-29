-- Review portal: access-rule verification (not a migration).
--
-- What it does: seeds fake auth users, reviewers, applications, assignments and scores, then
-- impersonates each user (set local role + request.jwt.claims, which auth.uid() reads) and records
-- one row per rule in a temp table. The final SELECT returns every check as (check_name, passed).
--
-- Run on staging; on production only with the owner's go-ahead (it rolls back, but seeds rows inside
-- the transaction). Everything runs inside one transaction that ends in ROLLBACK, so nothing is kept.
-- The ids below are fixed fake UUIDs that never exist outright.
-- Covers the migrations 20261229000000_review_portal.sql, 20261229000100_review_hardening.sql,
-- 20261229000200_review_admin.sql, 20261229000300_review_tuning.sql, 20261230000000_review_admins_review.sql
-- and 20261230010000_review_roles.sql.
--
-- How to run: paste the whole file into the Supabase SQL editor, or send it as ONE call to the
-- Supabase MCP `execute_sql`. Verified empirically (2026-12-29): with `begin; ...; select ...;
-- rollback;` in one call, the MCP tool returns the rows of the last SELECT and the ROLLBACK still
-- runs (a table created inside such a call did not exist afterwards).
-- Every row must show passed = true. If the script stops with an error instead, a setup step or
-- an unexpected permission failed; the error names it.
--
-- Cast:
--   user A  (reviewer, not admin)  user ...0a  reviewer ...1a  assigned app1
--   user B  (reviewer, not admin)  user ...0b  reviewer ...1b  assigned app2
--   user AD (reviewer + admin)     user ...0d  reviewer ...1d  nothing assigned
--   user C  (signed in, NOT listed as a reviewer)  user ...0c
--   reviewer E (no login, no work)                  reviewer ...1e  (removed by the admin)
--   app1, app2: 2027 latest rows; app3: 2027 latest but in review_excluded;
--   app4: 2027 but not latest; app5: 2026 latest.

begin;

create temp table checks (seq serial, check_name text not null, passed boolean not null) on commit drop;
grant select, insert on checks to authenticated, anon;
grant usage on sequence checks_seq_seq to authenticated, anon;

-- ---------- Seed (as the migration owner) ----------
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-00000000000a', 'rls-test-a@example.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-00000000000b', 'rls-test-b@example.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-00000000000c', 'rls-test-c@example.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-00000000000d', 'rls-test-admin@example.com', 'authenticated', 'authenticated');

insert into public.review_reviewers (id, user_id, name, email, is_admin) values
  ('00000000-0000-4000-8000-00000000001a', '00000000-0000-4000-8000-00000000000a', 'Test A', 'rls-test-a@example.com', false),
  ('00000000-0000-4000-8000-00000000001b', '00000000-0000-4000-8000-00000000000b', 'Test B', 'rls-test-b@example.com', false),
  ('00000000-0000-4000-8000-00000000001d', '00000000-0000-4000-8000-00000000000d', 'Test Admin', 'rls-test-admin@example.com', true),
  ('00000000-0000-4000-8000-00000000001e', null, 'Test E', 'rls-test-e@example.com', false);

insert into public.applications
  (id, cohort_year, applicant_name, applicant_email, org_name, screener, answers, schema_version, is_latest)
values
  ('00000000-0000-4000-8000-0000000000a1', 2027, 'Fake One', 'rls-app1@example.com', 'RLS Org One',
   '{"S1":"yes"}', '{"B1":"Fake One","B3":"rls-app1@example.com","B4":"+920000000001","B5":"Founder"}', 'test', true),
  ('00000000-0000-4000-8000-0000000000a2', 2027, 'Fake Two', 'rls-app2@example.com', 'RLS Org Two',
   '{"S1":"yes"}', '{"B1":"Fake Two","B3":"rls-app2@example.com","B4":"+920000000002","B5":"CEO"}', 'test', true),
  ('00000000-0000-4000-8000-0000000000a3', 2027, 'Fake Three', 'rls-app3@example.com', 'RLS Org Excluded',
   '{"S1":"yes"}', '{"B1":"Fake Three"}', 'test', true),
  ('00000000-0000-4000-8000-0000000000a4', 2027, 'Fake Four', 'rls-app4@example.com', 'RLS Org Old Row',
   '{"S1":"yes"}', '{"B1":"Fake Four"}', 'test', false),
  ('00000000-0000-4000-8000-0000000000a5', 2026, 'Fake Five', 'rls-app5@example.com', 'RLS Org 2026',
   '{"S1":"yes"}', '{"B1":"Fake Five"}', 'test', true);

insert into public.review_excluded (application_id) values ('00000000-0000-4000-8000-0000000000a3');

insert into public.review_assignments (application_id, reviewer_id) values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-00000000001a'),
  ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-00000000001b');

update public.review_settings set locked = false where id = 1;

-- Structural check (as owner): the view has no applicant_email column.
insert into checks (check_name, passed)
select 'view has no applicant_email column',
  not exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'review_applications'
                 and column_name = 'applicant_email');

-- ---------- Reviewer A ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);

insert into checks (check_name, passed)
select 'review_me() gives A''s reviewer id',
  public.review_me() = '00000000-0000-4000-8000-00000000001a' and not public.review_is_admin();

insert into checks (check_name, passed)
select 'reviewer sees both 2027 apps in review_applications',
  (select count(*) from public.review_applications
    where id in ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2')) = 2;

insert into checks (check_name, passed)
select 'view hides excluded, non-latest and other-year rows',
  (select count(*) from public.review_applications
    where id in ('00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-0000000000a4',
                 '00000000-0000-4000-8000-0000000000a5')) = 0;

insert into checks (check_name, passed)
select 'view strips answers B3 and B4, keeps the rest',
  not exists (select 1 from public.review_applications
               where id in ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2')
                 and (answers ? 'B3' or answers ? 'B4'))
  and (select count(*) from public.review_applications
        where id in ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2')
          and answers ? 'B5' and answers ? 'B1') = 2;

insert into checks (check_name, passed)
select 'reviewer sees all reviewers and assignments, and the settings row',
  (select count(*) from public.review_reviewers where email like 'rls-test-%') = 4
  and (select count(*) from public.review_assignments
        where application_id in ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000a2')) = 2
  and (select count(*) from public.review_settings) = 1;

do $$
begin
  perform 1 from public.applications limit 1;
  insert into checks (check_name, passed) values ('reviewer cannot read public.applications', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('reviewer cannot read public.applications', true);
end $$;

do $$
begin
  perform 1 from public.review_excluded limit 1;
  insert into checks (check_name, passed) values ('reviewer cannot read review_excluded', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('reviewer cannot read review_excluded', true);
end $$;

do $$
begin
  insert into public.review_scores (application_id, reviewer_id, problem)
  values ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-00000000001a', 3);
  insert into checks (check_name, passed) values ('A cannot insert a score for B''s application', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('A cannot insert a score for B''s application', true);
end $$;

do $$
begin
  insert into public.review_scores (application_id, reviewer_id, problem)
  values ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-00000000001b', 3);
  insert into checks (check_name, passed) values ('A cannot insert a score in B''s name', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('A cannot insert a score in B''s name', true);
end $$;

do $$
begin
  insert into public.review_reviewers (name, email) values ('Intruder', 'rls-test-x@example.com');
  insert into checks (check_name, passed) values ('non-admin cannot add reviewers', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('non-admin cannot add reviewers', true);
end $$;

do $$
begin
  insert into public.review_assignments (application_id, reviewer_id)
  values ('00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-00000000001a');
  insert into checks (check_name, passed) values ('non-admin cannot create assignments', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('non-admin cannot create assignments', true);
end $$;

do $$
declare n int;
begin
  update public.review_assignments set reviewer_id = '00000000-0000-4000-8000-00000000001a'
   where application_id = '00000000-0000-4000-8000-0000000000a2';
  get diagnostics n = row_count;
  insert into checks (check_name, passed) values ('non-admin cannot move assignments', n = 0);
end $$;

do $$
declare n int;
begin
  update public.review_settings set locked = true where id = 1;
  get diagnostics n = row_count;
  insert into checks (check_name, passed) values ('non-admin cannot lock the round', n = 0);
end $$;

do $$
declare n int;
begin
  update public.review_reviewers set is_admin = true where id = '00000000-0000-4000-8000-00000000001a';
  get diagnostics n = row_count;
  insert into checks (check_name, passed) values ('non-admin cannot update review_reviewers (make self admin)', n = 0);
end $$;

do $$
declare n int;
begin
  delete from public.review_reviewers where id = '00000000-0000-4000-8000-00000000001e';
  get diagnostics n = row_count;
  insert into checks (check_name, passed) values ('non-admin cannot remove reviewers', n = 0);
end $$;

do $$
declare n int;
begin
  delete from public.review_assignments where application_id = '00000000-0000-4000-8000-0000000000a1';
  get diagnostics n = row_count;
  insert into checks (check_name, passed) values ('non-admin cannot delete assignments', n = 0);
end $$;

do $$
begin
  insert into public.review_scores (application_id, reviewer_id, problem, submitted_at)
  values ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-00000000001a', 4, '2000-01-01');
  insert into checks (check_name, passed) values ('reviewer cannot supply submitted_at on insert', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('reviewer cannot supply submitted_at on insert', true);
end $$;

insert into public.review_scores (application_id, reviewer_id, problem, comments)
values ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-00000000001a', 4, 'draft note');

insert into checks (check_name, passed)
select 'A can save a draft on their own application and read it back',
  exists (select 1 from public.review_scores
           where application_id = '00000000-0000-4000-8000-0000000000a1' and status = 'draft');

do $$
begin
  update public.review_scores set application_id = '00000000-0000-4000-8000-0000000000a2'
   where application_id = '00000000-0000-4000-8000-0000000000a1';
  insert into checks (check_name, passed) values ('A cannot move their score onto B''s application', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('A cannot move their score onto B''s application', true);
end $$;

do $$
begin
  update public.review_scores set reviewer_id = '00000000-0000-4000-8000-00000000001b'
   where application_id = '00000000-0000-4000-8000-0000000000a1';
  insert into checks (check_name, passed) values ('A cannot change reviewer_id on their own score', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('A cannot change reviewer_id on their own score', true);
end $$;

do $$
begin
  update public.review_scores set submitted_at = '2000-01-01', updated_at = '2000-01-01'
   where application_id = '00000000-0000-4000-8000-0000000000a1';
  insert into checks (check_name, passed) values ('A cannot write the timestamps directly', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('A cannot write the timestamps directly', true);
end $$;

insert into checks (check_name, passed)
select 'draft has updated_at stamped and no submitted_at',
  exists (select 1 from public.review_scores
           where application_id = '00000000-0000-4000-8000-0000000000a1'
             and updated_at = now() and submitted_at is null);

do $$
begin
  update public.review_scores set problem = 6
   where application_id = '00000000-0000-4000-8000-0000000000a1';
  insert into checks (check_name, passed) values ('scores outside 1-5 are rejected', false);
exception when check_violation then
  insert into checks (check_name, passed) values ('scores outside 1-5 are rejected', true);
end $$;

do $$
begin
  update public.review_scores set status = 'submitted'
   where application_id = '00000000-0000-4000-8000-0000000000a1';
  insert into checks (check_name, passed) values ('cannot submit without all five scores and a recommendation', false);
exception when check_violation then
  insert into checks (check_name, passed) values ('cannot submit without all five scores and a recommendation', true);
end $$;

do $$
declare n int;
begin
  delete from public.review_scores where application_id = '00000000-0000-4000-8000-0000000000a1';
  get diagnostics n = row_count;
  insert into checks (check_name, passed) values ('non-admin cannot delete scores', n = 0);
end $$;

reset role;

-- ---------- Reviewer B: A's draft is invisible ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);

insert into checks (check_name, passed)
select 'A''s draft is invisible to B',
  not exists (select 1 from public.review_scores where application_id = '00000000-0000-4000-8000-0000000000a1');

do $$
declare n int;
begin
  update public.review_scores set comments = 'tampered'
   where application_id = '00000000-0000-4000-8000-0000000000a1';
  get diagnostics n = row_count;
  insert into checks (check_name, passed) values ('B cannot edit A''s score', n = 0);
end $$;

reset role;

-- ---------- Admin: sees drafts ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);

insert into checks (check_name, passed)
select 'admin sees A''s draft',
  public.review_is_admin()
  and exists (select 1 from public.review_scores where application_id = '00000000-0000-4000-8000-0000000000a1');

-- Remove reviewer (lib/review/admin.ts removeReviewer deletes the row with the admin session).
do $$
begin
  delete from public.review_reviewers where id = '00000000-0000-4000-8000-00000000001b';
  insert into checks (check_name, passed) values ('admin cannot remove a reviewer who has an assignment (foreign key)', false);
exception when foreign_key_violation then
  insert into checks (check_name, passed) values ('admin cannot remove a reviewer who has an assignment (foreign key)', true);
end $$;

do $$
declare n int;
begin
  delete from public.review_reviewers where id = '00000000-0000-4000-8000-00000000001e';
  get diagnostics n = row_count;
  insert into checks (check_name, passed) values ('admin can remove a reviewer with no work', n = 1);
end $$;

reset role;

-- ---------- A submits ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);

update public.review_scores
   set problem = 4, solution = 4, evidence = 3, scalability = 4, scalestrategy = 3,
       recommendation = 'Yes', status = 'submitted'
 where application_id = '00000000-0000-4000-8000-0000000000a1';

insert into checks (check_name, passed)
select 'submitting stamps submitted_at',
  exists (select 1 from public.review_scores
           where application_id = '00000000-0000-4000-8000-0000000000a1'
             and status = 'submitted' and submitted_at = now());

do $$
begin
  update public.review_scores set status = 'draft'
   where application_id = '00000000-0000-4000-8000-0000000000a1';
  insert into checks (check_name, passed) values ('a reviewer cannot turn a submitted review back into a draft', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('a reviewer cannot turn a submitted review back into a draft', true);
end $$;

do $$
declare n int;
begin
  update public.review_scores set comments = 'edited after submitting'
   where application_id = '00000000-0000-4000-8000-0000000000a1';
  get diagnostics n = row_count;
  insert into checks (check_name, passed) values ('a reviewer can still edit a submitted review (it stays submitted)',
    n = 1 and exists (select 1 from public.review_scores
                       where application_id = '00000000-0000-4000-8000-0000000000a1' and status = 'submitted'));
end $$;

reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);

insert into checks (check_name, passed)
select 'A''s review is visible to B once submitted',
  exists (select 1 from public.review_scores
           where application_id = '00000000-0000-4000-8000-0000000000a1' and status = 'submitted');

reset role;

-- ---------- Non-reviewer C: sees nothing ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);

insert into checks (check_name, passed)
select 'signed-in non-reviewer sees nothing',
  public.review_me() is null
  and (select count(*) from public.review_applications) = 0
  and (select count(*) from public.review_reviewers) = 0
  and (select count(*) from public.review_assignments) = 0
  and (select count(*) from public.review_scores) = 0
  and (select count(*) from public.review_settings) = 0;

do $$
begin
  insert into public.review_scores (application_id, reviewer_id, problem)
  values ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-00000000001b', 3);
  insert into checks (check_name, passed) values ('non-reviewer cannot write scores', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('non-reviewer cannot write scores', true);
end $$;

reset role;

-- ---------- Admin locks the round ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);

do $$
declare n int;
begin
  update public.review_settings set locked = true where id = 1;
  get diagnostics n = row_count;
  insert into checks (check_name, passed) values ('admin can lock the round', n = 1);
end $$;

reset role;

-- ---------- No writes while locked ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);

do $$
declare n int;
begin
  update public.review_scores set comments = 'edited while locked'
   where application_id = '00000000-0000-4000-8000-0000000000a1';
  get diagnostics n = row_count;
  insert into checks (check_name, passed) values ('locked: A cannot edit their review', n = 0);
end $$;

reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);

do $$
begin
  insert into public.review_scores (application_id, reviewer_id, problem)
  values ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-00000000001b', 3);
  insert into checks (check_name, passed) values ('locked: B cannot start a review', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('locked: B cannot start a review', true);
end $$;

reset role;

-- ---------- Admin unlocks; B can write again; admin can delete ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
update public.review_settings set locked = false where id = 1;
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);

insert into public.review_scores (application_id, reviewer_id, problem)
values ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-00000000001b', 2);

insert into checks (check_name, passed)
select 'unlocked: B can save a draft on their own application',
  exists (select 1 from public.review_scores where application_id = '00000000-0000-4000-8000-0000000000a2');

reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);

do $$
declare n int;
begin
  delete from public.review_scores where application_id = '00000000-0000-4000-8000-0000000000a2';
  get diagnostics n = row_count;
  insert into checks (check_name, passed) values ('admin can delete a review (reassignment)', n = 1);
end $$;

reset role;

-- ---------- review_move_application (20261229000200_review_admin.sql) ----------
-- B saves a draft on app2 again; A (not admin) tries to move app2 and is refused; the admin moves
-- it to A, which clears B's draft in the same call.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
insert into public.review_scores (application_id, reviewer_id, problem)
values ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-00000000001b', 4);
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);

do $$
begin
  perform public.review_move_application('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-00000000001a');
  insert into checks (check_name, passed) values ('a non-admin reviewer cannot move an application', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('a non-admin reviewer cannot move an application', true);
end $$;

reset role;

insert into checks (check_name, passed)
select 'refused move left the assignment and the draft alone',
  exists (select 1 from public.review_assignments
           where application_id = '00000000-0000-4000-8000-0000000000a2'
             and reviewer_id = '00000000-0000-4000-8000-00000000001b')
  and exists (select 1 from public.review_scores where application_id = '00000000-0000-4000-8000-0000000000a2');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);

insert into checks (check_name, passed)
select 'moving to the current reviewer changes nothing',
  public.review_move_application('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-00000000001b') = false;

-- Admins review too (20261230000000_review_admins_review.sql): moving to an admin works. The move is
-- undone straight away (the raised exception rolls back this block) so later checks see app2 unchanged.
do $$
declare
  v_moved boolean;
begin
  begin
    v_moved := public.review_move_application('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-00000000001d');
    raise exception 'undo' using errcode = 'P0001', detail = v_moved::text;
  exception when raise_exception then
    get stacked diagnostics v_moved = pg_exception_detail;
  end;
  insert into checks (check_name, passed) values ('can move an application to an admin (admins review too)', coalesce(v_moved, false));
exception when others then
  insert into checks (check_name, passed) values ('can move an application to an admin (admins review too)', false);
end $$;

do $$
begin
  perform public.review_move_application('00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-00000000001a');
  insert into checks (check_name, passed) values ('cannot move an excluded application', false);
exception when no_data_found then
  insert into checks (check_name, passed) values ('cannot move an excluded application', true);
end $$;

insert into checks (check_name, passed)
select 'admin move returns true',
  public.review_move_application('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-00000000001a');

reset role;

insert into checks (check_name, passed)
select 'admin move reassigns and clears the old review',
  exists (select 1 from public.review_assignments
           where application_id = '00000000-0000-4000-8000-0000000000a2'
             and reviewer_id = '00000000-0000-4000-8000-00000000001a')
  and not exists (select 1 from public.review_scores where application_id = '00000000-0000-4000-8000-0000000000a2');

-- Move/save race (20261229000300_review_tuning.sql). The concurrency itself needs two sessions; these
-- check the pieces: the move locks the assignment row, and a new review must match the current
-- assignment even for writers that bypass row-level security.
insert into checks (check_name, passed)
select 'review_move_application locks the assignment row (for update)',
  (select p.prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'review_move_application') ilike '%for update%';

do $$
begin
  insert into public.review_scores (application_id, reviewer_id, problem)
  values ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-00000000001b', 3);
  insert into checks (check_name, passed) values ('the old reviewer cannot start a review after a move (trigger, even as owner)', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('the old reviewer cannot start a review after a move (trigger, even as owner)', true);
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);

do $$
begin
  insert into public.review_scores (application_id, reviewer_id, problem)
  values ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-00000000001b', 3);
  insert into checks (check_name, passed) values ('B cannot save on an application moved away from them', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('B cannot save on an application moved away from them', true);
end $$;

reset role;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

do $$
begin
  perform public.review_move_application('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-00000000001b');
  insert into checks (check_name, passed) values ('anon cannot call review_move_application()', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('anon cannot call review_move_application()', true);
end $$;

reset role;

-- ---------- anon (publishable key, no session) ----------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

do $$
declare n int;
begin
  select count(*) into n from public.review_applications;
  insert into checks (check_name, passed) values ('anon gets zero rows from review_applications', n = 0);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('anon gets zero rows from review_applications', true);
end $$;

do $$
declare
  t text;
  denied int := 0;
begin
  foreach t in array array['review_reviewers', 'review_assignments', 'review_scores',
                           'review_settings', 'review_excluded'] loop
    begin
      execute format('select 1 from public.%I limit 1', t);
    exception when insufficient_privilege then
      denied := denied + 1;
    end;
  end loop;
  insert into checks (check_name, passed) values ('anon is denied every review table', denied = 5);
end $$;

do $$
begin
  perform public.review_me();
  insert into checks (check_name, passed) values ('anon cannot call review_me()', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('anon cannot call review_me()', true);
end $$;

reset role;

-- ---------- Trigger overrides timestamps even for privileged writers (as owner) ----------
-- Paths that bypass the column grants (admin RPCs, secret key) still cannot set the timestamps.

update public.review_scores set submitted_at = '2000-01-01', updated_at = '2000-01-01'
 where application_id = '00000000-0000-4000-8000-0000000000a1';

insert into checks (check_name, passed)
select 'a supplied submitted_at/updated_at is overwritten by the trigger',
  exists (select 1 from public.review_scores
           where application_id = '00000000-0000-4000-8000-0000000000a1'
             and status = 'submitted' and submitted_at = now() and updated_at = now());

update public.review_scores set status = 'draft'
 where application_id = '00000000-0000-4000-8000-0000000000a1';

insert into checks (check_name, passed)
select 'back to draft clears submitted_at',
  exists (select 1 from public.review_scores
           where application_id = '00000000-0000-4000-8000-0000000000a1'
             and status = 'draft' and submitted_at is null);

-- (Owner-level writes like the one above are not API callers, so 'stays submitted' does not apply.)

insert into public.review_scores (application_id, reviewer_id, status, problem, solution, evidence,
                                  scalability, scalestrategy, recommendation, submitted_at)
values ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-00000000001a', 'submitted',
        3, 3, 3, 3, 3, 'Maybe', '2000-01-01');

insert into checks (check_name, passed)
select 'insert as submitted stamps submitted_at, ignoring the supplied value',
  exists (select 1 from public.review_scores
           where application_id = '00000000-0000-4000-8000-0000000000a2' and submitted_at = now());

-- ---------- Reviewing on/off and permanent admins (20261230010000_review_roles.sql) ----------
-- State here: A has app1 (draft) and app2 (submitted); B has nothing; the admin AD has nothing.
-- Seed (as owner): a second admin AD2, reviewer F (no login) with app6 assigned and not started.
insert into public.review_reviewers (id, user_id, name, email, is_admin) values
  ('00000000-0000-4000-8000-00000000002d', null, 'Test Admin Two', 'rls-test-admin2@example.com', true),
  ('00000000-0000-4000-8000-00000000001f', null, 'Test F', 'rls-test-f@example.com', false);
insert into public.applications
  (id, cohort_year, applicant_name, applicant_email, org_name, screener, answers, schema_version, is_latest)
values
  ('00000000-0000-4000-8000-0000000000a6', 2027, 'Fake Six', 'rls-app6@example.com', 'RLS Org Six',
   '{"S1":"yes"}', '{"B1":"Fake Six"}', 'test', true);
insert into public.review_assignments (application_id, reviewer_id) values
  ('00000000-0000-4000-8000-0000000000a6', '00000000-0000-4000-8000-00000000001f');

-- Non-admin A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);

do $$
declare n int;
begin
  update public.review_reviewers set is_admin = true where id = '00000000-0000-4000-8000-00000000001f';
  get diagnostics n = row_count;
  insert into checks (check_name, passed) values ('a non-admin cannot make a reviewer an admin', n = 0);
end $$;

do $$
begin
  perform public.review_set_reviewing('00000000-0000-4000-8000-00000000001f', false);
  insert into checks (check_name, passed) values ('a non-admin cannot call review_set_reviewing()', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('a non-admin cannot call review_set_reviewing()', true);
end $$;

reset role;

-- Admin AD
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);

do $$
begin
  delete from public.review_reviewers where id = '00000000-0000-4000-8000-00000000002d';
  insert into checks (check_name, passed) values ('an admin cannot remove another admin', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('an admin cannot remove another admin', true);
end $$;

do $$
begin
  delete from public.review_reviewers where id = '00000000-0000-4000-8000-00000000001d';
  insert into checks (check_name, passed) values ('an admin cannot remove themself', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('an admin cannot remove themself', true);
end $$;

do $$
begin
  update public.review_reviewers set is_admin = false where id = '00000000-0000-4000-8000-00000000002d';
  insert into checks (check_name, passed) values ('an admin cannot take away admin rights', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('an admin cannot take away admin rights', true);
end $$;

do $$
begin
  update public.review_reviewers set email = 'changed@example.com' where id = '00000000-0000-4000-8000-00000000001b';
  insert into checks (check_name, passed) values ('an admin cannot change a reviewer''s email or login', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('an admin cannot change a reviewer''s email or login', true);
end $$;

do $$
begin
  update public.review_reviewers set reviews = false where id = '00000000-0000-4000-8000-00000000001f';
  insert into checks (check_name, passed) values ('reviews changes only through review_set_reviewing()', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('reviews changes only through review_set_reviewing()', true);
end $$;

do $$
declare n int;
begin
  update public.review_reviewers set is_admin = true where id = '00000000-0000-4000-8000-00000000001b';
  get diagnostics n = row_count;
  insert into checks (check_name, passed) values ('an admin can make a reviewer an admin', n = 1);
end $$;

do $$
declare v_msg text;
begin
  perform public.review_set_reviewing('00000000-0000-4000-8000-00000000001a', false);
  insert into checks (check_name, passed) values ('reviewing off is refused while a review is started (with the count)', false);
exception when raise_exception then
  get stacked diagnostics v_msg = message_text;
  insert into checks (check_name, passed) values ('reviewing off is refused while a review is started (with the count)', v_msg like '2 application%');
end $$;

insert into checks (check_name, passed)
select 'a refused reviewing off changed nothing',
  (select reviews from public.review_reviewers where id = '00000000-0000-4000-8000-00000000001a')
  and (select count(*) from public.review_assignments where reviewer_id = '00000000-0000-4000-8000-00000000001a') = 2;

insert into checks (check_name, passed)
select 'reviewing off unassigns not-started applications and returns how many',
  public.review_set_reviewing('00000000-0000-4000-8000-00000000001f', false) = 1;

insert into checks (check_name, passed)
select 'reviewing off leaves the person off with no assignments',
  not (select reviews from public.review_reviewers where id = '00000000-0000-4000-8000-00000000001f')
  and not exists (select 1 from public.review_assignments where application_id = '00000000-0000-4000-8000-0000000000a6');

do $$
begin
  insert into public.review_assignments (application_id, reviewer_id)
  values ('00000000-0000-4000-8000-0000000000a6', '00000000-0000-4000-8000-00000000001f');
  insert into checks (check_name, passed) values ('no assignment to someone with reviewing off', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('no assignment to someone with reviewing off', true);
end $$;

do $$
begin
  perform public.review_move_application('00000000-0000-4000-8000-0000000000a6', '00000000-0000-4000-8000-00000000001f');
  insert into checks (check_name, passed) values ('no move to someone with reviewing off', false);
exception when no_data_found then
  insert into checks (check_name, passed) values ('no move to someone with reviewing off', true);
end $$;

insert into checks (check_name, passed)
select 'reviewing back on, then the application can be assigned again',
  public.review_set_reviewing('00000000-0000-4000-8000-00000000001f', true) = 0
  and public.review_move_application('00000000-0000-4000-8000-0000000000a6', '00000000-0000-4000-8000-00000000001f');

reset role;

-- Owner-level sessions are not limited by the admin protection (the SQL editor can still fix rows).
update public.review_reviewers set is_admin = false where id = '00000000-0000-4000-8000-00000000002d';
insert into checks (check_name, passed)
select 'the owner (SQL editor) can still change admin rights',
  not (select is_admin from public.review_reviewers where id = '00000000-0000-4000-8000-00000000002d');

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

do $$
begin
  perform public.review_set_reviewing('00000000-0000-4000-8000-00000000001f', false);
  insert into checks (check_name, passed) values ('anon cannot call review_set_reviewing()', false);
exception when insufficient_privilege then
  insert into checks (check_name, passed) values ('anon cannot call review_set_reviewing()', true);
end $$;

reset role;

select check_name, passed from checks order by seq;

rollback;
