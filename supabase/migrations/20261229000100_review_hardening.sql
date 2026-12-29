-- Friends of Pakistan Fellowship — review portal hardening (follows 20261229000000_review_portal.sql).
-- Apply to staging first (summit-fellowship-staging); production only after the owner approves.
--
-- 1. Reviewers may write only the score fields of review_scores. application_id and reviewer_id are
--    fixed once a row exists, and the timestamps are set by the database, never by the client.
--    NOTE for page code: PostgREST upsert (insert ... on conflict do update set <every column sent>)
--    would try to UPDATE application_id/reviewer_id and is refused. Insert a new row, then update
--    only the score columns.
-- 2. A trigger stamps updated_at on every write, and submitted_at when a review becomes submitted
--    (cleared again when it goes back to draft).

-- ---------- Column-level write grants on review_scores ----------

revoke insert, update on public.review_scores from authenticated;

grant insert (application_id, reviewer_id, problem, solution, evidence, scalability, scalestrategy,
              recommendation, comments, status)
  on public.review_scores to authenticated;

grant update (problem, solution, evidence, scalability, scalestrategy, recommendation, comments, status)
  on public.review_scores to authenticated;

-- ---------- Timestamps set by the database ----------

create or replace function public.review_scores_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if new.status = 'submitted' then
    -- Keep the first submission time while a submitted review is edited; stamp it on the transition.
    if tg_op = 'UPDATE' and old.status = 'submitted' then
      new.submitted_at := old.submitted_at;
    else
      new.submitted_at := now();
    end if;
  else
    new.submitted_at := null;
  end if;
  return new;
end;
$$;

revoke all on function public.review_scores_stamp() from public, anon, authenticated;

create trigger review_scores_stamp
  before insert or update on public.review_scores
  for each row execute function public.review_scores_stamp();
