# Review Portal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A login-protected `/review` section of the fellowship site where six external reviewers read all 2027 applications, score their assigned ones on last year's rubric, and the owner manages reviewers, assignment and results.

**Architecture:** Next.js App Router pages under `app/review/`, server-rendered with a Supabase Auth session (email + password) read from cookies. All access rules are enforced by Postgres row-level security in new `review_*` tables plus a `review_applications` view that hides applicant email/phone. Pure logic (scoring, assignment, CSV, answer display) lives in `lib/review/` and `lib/application/display.ts` with Vitest tests.

**Tech Stack:** Next.js 16.2.6, React 19.2.4, TypeScript strict, CSS Modules with Friends of Pakistan tokens, Supabase (Postgres + Auth) via `@supabase/supabase-js` and `@supabase/ssr`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-29-review-portal-design.md`

## Global Constraints

- No hex colours outside `app/fop-tokens.css`; only defined `var(--x)` tokens (`lib/no-legacy-styles.test.ts` enforces). Square corners, Friends of Pakistan primitives from `@/app/components/fop`.
- Secrets server-only: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (existing), `SUPABASE_SECRET_KEY` (new, admin actions only). Never `NEXT_PUBLIC_`.
- Reviewers never see applicant email (column `applicant_email`, answer `B3`) or phone (answer `B4`).
- Applications in scope: `cohort_year = 2027 and is_latest = true`, minus ids listed in `review_excluded`.
- Bands: total 21–25 `Strong Yes`, 15–20 `Yes`, 9–14 `Maybe`, 0–8 `No`. Outcome: Strong Yes/Yes → `Shortlist`, Maybe → `Discuss`, No → `Reject`.
- Dimensions, in order: `problem`, `solution`, `evidence`, `scalability`, `scalestrategy`; each integer 1–5.
- `/review` is never indexed (robots Disallow in every environment, `X-Robots-Tag: noindex`), never linked from public pages, and always dynamic (`export const dynamic = 'force-dynamic'` in `app/review/layout.tsx`).
- Read the bundled Next.js docs in `node_modules/next/dist/docs/` before writing proxy/middleware, cookies and server-action code (Next 16 names request middleware `proxy.ts`).
- Build and verify on staging (Supabase `wagaimviefobclwhaboa`) only. Do not touch production (`sfkmvxewojvstmincdzw`) before Task 11.
- Conventional commits on `staging`; do not merge to `master` before Task 11.

## Review Focus

1. A reviewer edits the URL to another reviewer's application and posts a score → the database rejects it; page shows "This application is assigned to <name>; scores are read-only."
2. A reviewer's session expires mid-scoring → Save returns a clear "You've been signed out; sign in again" and the typed comment is not silently lost (kept in the textarea).
3. An application with missing or old-shape answers (blank table, `untracked` number, absent key) → renders "—", never crashes the page.
4. Assign run twice, or after a late application arrives → already-assigned applications keep their reviewer; only new ones are spread, to the reviewers with the fewest.
5. Comments containing commas, quotes and line breaks → CSV opens correctly in Excel/Sheets (RFC 4180 quoting, UTF-8 BOM).

---

### Task 1: Shared answer display

**Files:**
- Create: `lib/application/display.ts`, `lib/application/display.test.ts`
- Modify: `app/apply/form/ApplicationForm.tsx` (remove local `display`, import the shared one)

**Interfaces:**
- Produces: `displayAnswer(q: Question, a: Answer | undefined): string` (same behaviour as today's `display` in `ApplicationForm.tsx:20-42`, moved verbatim).

- [ ] **Step 1: Write failing tests** in `display.test.ts`: `undefined` → `'—'`; `'  '` → `'—'`; `{value:'',untracked:true}` → `"We don't track this"`; `{choice:'Other',specify:'X'}` → `'Other — X'`; a table answer `[]` → `'—'`; a sentence question (use `C3` from `ALL_QUESTIONS`) with one blank missing renders `[…]` for it.
- [ ] **Step 2:** `npx vitest run lib/application/display.test.ts` → FAIL (module not found).
- [ ] **Step 3:** Move the function into `display.ts` as `displayAnswer`; update `ApplicationForm.tsx` to import it.
- [ ] **Step 4:** `npx vitest run` → all PASS; `npx tsc --noEmit` clean.
- [ ] **Step 5:** Commit `refactor: share application answer display`.

### Task 2: Scoring rules

**Files:**
- Create: `lib/review/scoring.ts`, `lib/review/scoring.test.ts`

**Interfaces:**
- Produces:
  - `type DimensionKey = 'problem'|'solution'|'evidence'|'scalability'|'scalestrategy'`
  - `type Recommendation = 'Strong Yes'|'Yes'|'Maybe'|'No'`; `type Outcome = 'Shortlist'|'Discuss'|'Reject'`
  - `DIMENSIONS: { key: DimensionKey; title: string; question: string; note?: string; guide: [string,string,string,string,string] }[]`
  - `totalScore(s: Partial<Record<DimensionKey, number|null>>): number`
  - `suggestedRecommendation(total: number): Recommendation | null` (null when total is 0)
  - `outcomeFor(r: Recommendation): Outcome`
  - `isSubmittable(s: Partial<Record<DimensionKey, number|null>>, r: Recommendation | null): boolean`

- [ ] **Step 1: Write failing tests:** `DIMENSIONS.map(d=>d.key)` equals the five keys in order; each `guide` has 5 entries; `totalScore({problem:5,solution:4})===9`; `suggestedRecommendation(21)==='Strong Yes'`, `(20)==='Yes'`, `(15)==='Yes'`, `(14)==='Maybe'`, `(9)==='Maybe'`, `(8)==='No'`, `(0)===null`; `outcomeFor('Strong Yes')==='Shortlist'`, `('Yes')==='Shortlist'`, `('Maybe')==='Discuss'`, `('No')==='Reject'`; `isSubmittable` false with 4 scores or with null recommendation, true with 5 scores + recommendation; a score of 0 or 6 counts as missing.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Titles, questions, the evidence note and all 25 guide lines are copied verbatim from last year's app: fetch with `gh api repos/usmanjaved-droid/mulago-review-app/contents/review-app.html --jq .download_url | xargs curl -s` and take the score blocks around lines 3260–3345 (titles: "Problem & Mission Clarity", "Solution Quality", "Evidence", "Model Scalability", "Scale Strategy").
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(review): scoring rules`.

### Task 3: Assignment

**Files:**
- Create: `lib/review/assign.ts`, `lib/review/assign.test.ts`

**Interfaces:**
- Produces: `assignEvenly(unassigned: string[], reviewerIds: string[], currentCounts: Record<string, number>, rng?: () => number): Record<string /*applicationId*/, string /*reviewerId*/>`. Shuffles `unassigned` (Fisher–Yates with `rng`, default `Math.random`), then gives each to the reviewer with the lowest running count (ties broken by order in a shuffled copy of `reviewerIds`).

- [ ] **Step 1: Write failing tests:** 122 apps, 6 reviewers, zero counts → every reviewer gets 20 or 21 and all 122 assigned; 1 app with counts `{a:21,b:20,c:21}` → goes to `b`; empty `reviewerIds` throws `'No reviewers'`; same seeded `rng` gives the same result twice; no application assigned twice.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(review): even random assignment`.

### Task 4: Results CSV

**Files:**
- Create: `lib/review/csv.ts`, `lib/review/csv.test.ts`

**Interfaces:**
- Produces: `type ResultRow = { org: string; sector: string; reviewer: string; status: 'Not started'|'Draft'|'Submitted'; scores: Partial<Record<DimensionKey, number|null>>; total: number; suggested: Recommendation|null; recommendation: Recommendation|null; outcome: Outcome|null; comments: string }` and `resultsToCsv(rows: ResultRow[]): string`.
- Columns, in order: `Organisation, Sector, Reviewer, Status, Problem, Solution, Evidence, Model scalability, Scale strategy, Total, Suggested, Recommendation, Outcome, Comments`.

- [ ] **Step 1: Write failing tests:** output starts with `'﻿'` then the header line; CRLF line endings; a comment `He said "hi", then\nleft` is emitted as `"He said ""hi"", then\nleft"`; null scores render as empty cells.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(review): results CSV`.

### Task 5: Database (staging)

**Files:**
- Create: `supabase/migrations/20261229000000_review_portal.sql`
- Create: `supabase/tests/review_portal_rls.sql` (verification script, not a migration)

**Interfaces (produced, used by Tasks 6–10):**
- `review_reviewers(id uuid pk default gen_random_uuid(), user_id uuid unique references auth.users on delete set null, name text not null, email text unique not null, is_admin boolean not null default false, created_at timestamptz default now())`
- `review_assignments(application_id uuid pk references applications(id), reviewer_id uuid not null references review_reviewers(id), assigned_at timestamptz default now())`
- `review_scores(application_id uuid pk references applications(id), reviewer_id uuid not null references review_reviewers(id), problem smallint check 1–5, solution …, evidence …, scalability …, scalestrategy … (all nullable), recommendation text check in ('Strong Yes','Yes','Maybe','No'), comments text not null default '', status text not null default 'draft' check in ('draft','submitted'), updated_at timestamptz default now(), submitted_at timestamptz)`
- `review_settings(id int pk check (id = 1), locked boolean not null default false, deadline text not null default '')` with one row inserted.
- `review_excluded(application_id uuid pk)`.
- Functions (`security definer`, `stable`, `set search_path = public`): `review_me() returns uuid` (reviewer id for `auth.uid()`), `review_is_admin() returns boolean`.
- View `review_applications` (owner-privileged, so it can read `applications`): columns `id, org_name, applicant_name, submitted_at, screener, answers - 'B3' - 'B4' as answers`; `where cohort_year = 2027 and is_latest and id not in (select application_id from review_excluded) and review_me() is not null`. Grant select to `authenticated` only.
- RLS policies (all tables `enable row level security`; revoke all from `anon`):
  - `review_reviewers`: select if `review_me() is not null`; insert/update/delete if `review_is_admin()`.
  - `review_assignments`: select if `review_me() is not null`; write if admin.
  - `review_scores`: select if `status='submitted' or reviewer_id = review_me() or review_is_admin()`; insert/update if `reviewer_id = review_me()` and `exists (assignment for this application with reviewer_id = review_me())` and `not (select locked from review_settings)`; delete if admin.
  - `review_settings`: select if reviewer; update if admin.

- [ ] **Step 1: Write the verification script** `review_portal_rls.sql` as a transaction that ends in `rollback`: seeds two auth users + two reviewers (one admin) + two fake applications + assignments, then for each check uses `set local role authenticated; set local request.jwt.claims = '{"sub":"<uid>"}'` and `select` statements returning one row `check_name, passed` per rule: reviewer sees both apps in `review_applications`; `answers ? 'B3'` is false; reviewer A cannot insert a score for B's application (expect `42501` caught via `do $$ … exception …$$`); A's draft is invisible to B, visible after `status='submitted'`; no writes when `locked`; `anon` gets zero rows from the view.
- [ ] **Step 2:** Run the script on staging (Supabase MCP `execute_sql`, project `wagaimviefobclwhaboa`) → fails (relations missing).
- [ ] **Step 3:** Write the migration; apply to **staging only** via `apply_migration`.
- [ ] **Step 4:** Re-run the script → every row `passed = true`. Run `get_advisors` (security) on staging → no new warnings for `review_*`.
- [ ] **Step 5:** Commit `feat(review): database tables and access rules`.

### Task 6: Login and session

**Files:**
- Modify: `package.json` (add `@supabase/supabase-js`, `@supabase/ssr`)
- Create: `lib/review/supabase.ts`, `proxy.ts` (or extend an existing one), `app/review/layout.tsx`, `app/review/login/page.tsx`, `app/review/login/actions.ts`, `app/review/review.module.css`
- Modify: `lib/env.ts` + its test (robots Disallow `/review` everywhere), `next.config.ts` (`X-Robots-Tag: noindex, nofollow` on `/review/:path*`)

**Interfaces:**
- Produces: `createReviewClient(): Promise<SupabaseClient>` (server, cookie-bound, publishable key); `createAdminClient(): SupabaseClient` (secret key, throws if `SUPABASE_SECRET_KEY` missing; server only); `getReviewer(): Promise<{ id: string; name: string; isAdmin: boolean } | null>` (null when not logged in or not in `review_reviewers`); server actions `signIn(formData)`, `signOut()`.
- Linking: on first successful sign-in, if the reviewer row's `user_id` is null and its email matches, set `user_id` (done by a security-definer SQL function `review_link_me()` added in this task's own small migration `20261229000100_review_link.sql`, applied to staging).

- [ ] **Step 1:** Add the `buildRobots` test case: production robots output disallows `/review`. Run → FAIL. Implement → PASS.
- [ ] **Step 2:** Implement client helpers, proxy (refresh session cookies for `/review/:path*` only), layout (redirects to `/review/login` when `getReviewer()` is null; shows "Signed in as <name> · Sign out"; `metadata.robots = { index: false, follow: false }`), login page (email, password, error "Email or password is incorrect", no sign-up link).
- [ ] **Step 3:** Create a test account on staging (Supabase dashboard or `createAdminClient().auth.admin.createUser` from a one-off script with the staging secret key in `.env.local`) and a matching `review_reviewers` row.
- [ ] **Step 4:** `npm run dev`; with Playwright: `/review` → redirected to login; wrong password → error; right password → lands on `/review`; Sign out → back to login; `curl -sI localhost:3000/review` shows `x-robots-tag: noindex`. `npm test`, `npx tsc --noEmit`, `npm run lint` clean.
- [ ] **Step 5:** Commit `feat(review): reviewer login`.

### Task 7: Applications list

**Files:**
- Create: `lib/review/data.ts`, `app/review/page.tsx`, `app/review/ApplicationsTable.tsx` (client, filters)

**Interfaces:**
- Produces (in `data.ts`, all using `createReviewClient()`): `listApplications(): Promise<ListItem[]>` where `ListItem = { id; org: string; sector: string; reviewerId: string|null; reviewerName: string|null; status: 'Not started'|'Draft'|'Submitted'; total: number|null; recommendation: Recommendation|null }` (sector from `answers.A8.choice`; org from `answers.A2` if non-empty else `org_name`); `getApplication(id): Promise<ApplicationView|null>`; `getReview(applicationId): Promise<ReviewRow|null>`; `getSettings(): Promise<{locked:boolean; deadline:string}>`.

- [ ] **Step 1:** Seed 8 fake applications on staging (realistic answers covering every question kind, one with blank/odd answers) and assign them across two test reviewers.
- [ ] **Step 2:** Build the page: heading "Applications", own progress "x of y submitted", deadline line if set, filter chips Mine / All / each reviewer / Shortlist / Discuss / Reject, default Mine; table columns Organisation, Sector, Reviewer, Status, Total, Recommendation; row links to `/review/<id>`. Others' drafts show status "Draft" but no total/recommendation.
- [ ] **Step 3:** Playwright on dev at 1440 and 375 widths: filters work; counts right; the odd-answers application listed.
- [ ] **Step 4:** Commit `feat(review): applications list`.

### Task 8: Application page and scoring

**Files:**
- Create: `app/review/[id]/page.tsx`, `app/review/[id]/ScorePanel.tsx` (client), `app/review/[id]/actions.ts`

**Interfaces:**
- Consumes: `DIMENSIONS`, `totalScore`, `suggestedRecommendation`, `isSubmittable` (Task 2); `displayAnswer` (Task 1); `getApplication`, `getReview`, `getSettings` (Task 7); `SECTIONS`, `SCREENER_QUESTIONS`.
- Produces: server actions `saveReview(input: { applicationId: string; scores: Partial<Record<DimensionKey, number|null>>; recommendation: Recommendation|null; comments: string; submit: boolean }): Promise<{ ok: true } | { ok: false; error: string }>`. Errors: not signed in → `"You've been signed out. Sign in again; your comments are still in the box."`; not assigned → `"This application is assigned to someone else."`; locked → `"Reviewing is locked."`; submit without all scores/recommendation → `"Score all five areas and choose a recommendation before submitting."`.

- [ ] **Step 1:** Page: header (organisation, applicant name and role, sector, assigned reviewer), screener answers as a compact yes/no list, then sections A–H with each question label and `displayAnswer` (B3/B4 absent). Previous / Next through the current list order (Mine by default).
- [ ] **Step 2:** ScorePanel (sticky on desktop ≥1024px, below content on mobile): five dimensions with 1–5 buttons, question, collapsible scoring guide, evidence note; running "x / 25"; "Suggested: <band>"; recommendation select (required to submit); comments textarea labelled "Comments — questions to probe, concerns, anything else"; buttons Save draft / Submit; after submit, "Submitted" state with Edit still available until locked. Read-only mode for others' applications (shows their submitted review, or "Not yet submitted").
- [ ] **Step 3:** Playwright on dev: score + save draft + reload keeps values; submit blocked with 4 scores (error text above); submit works; as the other reviewer the review is visible read-only and buttons absent; forging `saveReview` for an unassigned application returns the "assigned to someone else" error (call the action from the page console or a test route); expire session (clear cookies) then Save → signed-out message and comment text still present.
- [ ] **Step 4:** Commit `feat(review): application view and scoring`.

### Task 9: Admin

**Files:**
- Create: `app/review/admin/page.tsx`, `app/review/admin/actions.ts`, `app/review/admin/results.csv/route.ts`, `app/review/admin/AdminPanels.tsx` (client parts)

**Interfaces:**
- Consumes: `assignEvenly` (Task 3), `resultsToCsv`/`ResultRow` (Task 4), `outcomeFor`, `suggestedRecommendation` (Task 2), `createAdminClient`, `getReviewer` (Task 6).
- Produces server actions (each first checks `getReviewer()?.isAdmin`, else returns `{ ok:false, error:'Admins only.' }`): `addReviewer({name,email})` → creates the auth user with `email_confirm: true` and a generated 14-character password (letters + digits, no look-alikes), inserts the `review_reviewers` row with `user_id`, returns `{ ok:true, password }` shown once; `resetPassword(reviewerId)` → new password, shown once; `runAssignment()`; `moveApplication(applicationId, reviewerId)` (deletes any `review_scores` row for it; the UI confirms first: "This clears the current review on this application."); `setLocked(boolean)`; `setDeadline(text)`. Max 6 non-admin reviewers; `addReviewer` refuses a 7th.

- [ ] **Step 1:** Admin link in the layout only for admins. Page panels: Reviewers (list, add, reset password, progress submitted/assigned), Assignment (count unassigned, "Assign N applications" button), Settings (deadline, lock toggle), Results (table with all `ResultRow` fields, filters by outcome / reviewer / status, sort by total, row → application page, Move to… select), "Download spreadsheet" → `results.csv` route (admin-checked; `Content-Disposition: attachment; filename="review-results-2027.csv"`).
- [ ] **Step 2:** Playwright on dev as admin: add reviewer → password shown → that reviewer can sign in; assign → counts even; move → old draft cleared; lock → reviewer Save returns locked error; CSV downloads and opens with the right columns. As a non-admin: `/review/admin` → redirected to `/review`; `results.csv` → 403.
- [ ] **Step 3:** Commit `feat(review): admin`.

### Task 10: Staging release and docs

**Files:**
- Modify: `CLAUDE.md` (Pages table rows for `/review` and `/review/admin`; a "Review portal" section: tables, env vars, how to add reviewers, lock, CSV, exclusion list)

- [ ] **Step 1:** Add `SUPABASE_SECRET_KEY` (staging key) to Vercel Preview + Development (owner provides it, or via Vercel MCP `create_project_env` once the owner has created it).
- [ ] **Step 2:** `npm test`, `npm run build`, `npm run lint`, `npm run check:golive` all pass. Push `staging`; wait for the preview build; Playwright run of Tasks 6–9's checks against the staging URL (shareable link).
- [ ] **Step 3:** Commit docs; push.
- [ ] **Step 4:** Report to the owner with the staging link and a test reviewer login; wait for the owner's go-ahead before Task 11.

### Task 11: Production rollout (after owner go-ahead)

- [ ] **Step 1:** Confirm production Supabase is `ACTIVE_HEALTHY` (owner restores it if paused).
- [ ] **Step 2:** Apply the four migrations to production **in file order** (`20261229000000`, `…000100`, `…000200`, `…000300`). They are not re-runnable (plain `create table`/`create trigger`): if one fails part-way, inspect and fix by hand before retrying. Record that production's migration-history versions will differ from the filenames (as on staging).
- [ ] **Step 3:** Count the 2027 latest test rows (`applicant_email ilike '%example.%'`) and insert **every** such id into `review_excluded` before any Assign. Run `review_portal_rls.sql` on production **only as one call** (it seeds rows inside a transaction that rolls back; run piecemeal they would persist) → all passed; then confirm no `example.test` rows remain.
- [ ] **Step 4:** Owner creates a production secret key; add it to Vercel Production as `SUPABASE_SECRET_KEY`. Owner turns off "Allow new users to sign up" in Supabase → Authentication (both projects). Check production Auth's password requirements accept the generated passwords (14 chars, upper, lower, digit).
- [ ] **Step 5:** Owner's admin account: Supabase dashboard → Authentication → Add user (email + password, auto-confirm); then `insert into public.review_reviewers (user_id, name, email, is_admin) values ('<that user id>', '<name>', lower('<email>'), true);`. Do not use `supabase/tests/create_test_reviewer.sql` on production.
- [ ] **Step 6:** Merge `staging` → `master`; confirm the production build; `curl -sI https://fellowship.friendsofpakistan.org/review/login` → 200 with `x-robots-tag: noindex`; `/robots.txt` disallows `/review`; public pages unchanged.
- [ ] **Step 7:** Owner signs in, checks the 122 applications are listed, then adds the six reviewers and runs Assign.
