# Review portal — design

Date: 2026-12-29. Status: draft for owner approval.

## Intent

The Fellowship received 122 applications for the 2027 cohort (closed 11 Dec 2026). Six external reviewers will each read and score a share of them and recommend shortlist, discuss or reject; the discuss pile is then settled together. Last year this ran on a single-page app (`usmanjaved-droid/mulago-review-app`, GitHub Pages) with the applications built into the page, which left applicant data public. This portal brings the same review workflow into the fellowship website, behind a login, reading applications straight from the database they already live in.

## Goals

- Reviewers log in and can read **every** application. Each application has exactly one assigned reviewer, who is the only one who scores it.
- Every reviewer can see every other reviewer's scores, recommendation and comments (owner decision: visible).
- **All** 2027 applications go into the portal (122, plus any late invited application such as Beaj), shown exactly as submitted.
- Six reviewers, **one reviewer per application**, assigned at random and evenly (20 or 21 each).
- Same evaluation as last year: five scores (1–5), total out of 25, a suggested recommendation from the total, the reviewer's own recommendation, and free-text comments.
- The owner (admin) sees every application's reviewer, scores, recommendation and comments, can filter, and can download a spreadsheet (CSV).

## Non-goals

- No screening labels, flags or notes visible to reviewers (owner decision). The owner's own screening stays outside the portal.
- No conflict-of-interest handling (owner decision, for now).
- No multi-reviewer consensus, voting, or real-time sync between reviewers.
- No editing of applications. Read-only display.
- No reuse of last year's reviewer database (`wzvvylqxibsghpkmkfka`); it stays paused.

## Anti-goals (failure even if it works)

- Any applicant data reachable without login, or applicant email/phone visible to reviewers.
- A reviewer able to score or edit a review for an application not assigned to them.
- Applicant data copied into a second database or into a static page.
- Anything on the public site changing (pages, application form, robots/indexing) or `/review` appearing in navigation or search results.

## Constraints

- Lives in this repo (Next.js 16.2.6 App Router, React 19, TypeScript strict, CSS Modules with Friends of Pakistan tokens; no hex colours; `lib/no-legacy-styles.test.ts` applies).
- Data: production Supabase `sfkmvxewojvstmincdzw`, table `public.applications` (RLS on, no policies, no anon/authenticated grants). Use `is_latest = true` and `cohort_year = 2027`. Exclude the test row (`applicant_email ilike '%example.com'`).
- Display labels come from `lib/application/questions.ts` (single source); answers in `answers` jsonb keyed by question id (shapes documented in that file and `lib/application/answers.ts`).
- Server-only secrets; never `NEXT_PUBLIC_`. Staging/Preview use the staging Supabase project; production uses production.
- `/review` must be `noindex`, excluded in `robots.ts`, dynamic (not cached by the layout's `revalidate = 300`), and not linked from the public site.
- Free Supabase plan: must not depend on Supabase's built-in email sender (it only delivers to project team members).

## Approaches considered

- **A. Private `/review` section in the fellowship site (chosen).** Reads applications server-side from the existing database; scores stored in new tables there; login required. Reuses last year's screens, rubric and bands. Trade-off: adds code to the live site, walled off behind login.
- **B. Revive last year's GitHub Pages app.** Rejected: copies applicant data into a second database, and protection rests entirely on database lock settings behind a public page — the setup that exposed last year's data.
- **C. New standalone private app.** Rejected: safe, but another project to host and maintain for a few weeks' use a year.

## Decided design

### Roles

- **Reviewer** (6): reads all applications and all reviews; scores only the applications assigned to them.
- **Admin** (the owner): sees everything, sets up reviewers, runs assignment, views results, downloads CSV. Admin may also review if listed as a reviewer (not expected).

### Reviewer flow

1. Log in (method: see Open question 1).
2. **Applications** list: all applications, with organisation name, sector, assigned reviewer, status (Not started / Draft / Submitted), total and recommendation once submitted. Opens filtered to "Mine"; filters for Mine / All / by reviewer / by outcome. Own progress shown as "7 of 21 submitted".
3. **Application page**, two panes on desktop (application left, scoring right, scoring sticky); stacked on mobile:
   - Application: all sections A–H with question labels from `questions.ts`, answers rendered by kind (tables, sentence blanks for C3/E3, choices with "specify" text, numbers with "not tracked"). The screener answers are shown at the top as a compact list.
   - Hidden from reviewers: applicant email (B3) and phone (B4). Name, role and LinkedIn are shown. *(Builder's call recorded: reviewers don't need contact details.)*
   - Scoring: five dimensions, each 1–5 buttons with the question and the expandable scoring guide carried over verbatim from last year (below). Running total "x / 25". Suggested recommendation from the total. Reviewer's recommendation (required). Comments box ("Questions to probe, concerns, anything else"), optional.
   - On an application assigned to someone else, the scoring pane is read-only: it shows that reviewer's submitted scores, recommendation and comments (drafts are not shown to others).
   - **Save draft** (any time) and **Submit** (needs all five scores and a recommendation). A submitted review can be reopened and edited by the reviewer until the admin locks the round.
   - Previous / next buttons through the reviewer's list.

### Scoring (carried over from last year)

Dimensions (key — title — question):

- `problem` — Problem & Mission Clarity — "Do they know exactly what they're solving and for whom?"
- `solution` — Solution Quality — "Is there a clear, plausible chain from what they do to the outcome they claim?"
- `evidence` — Evidence — "What do they know about whether their solution works — and are they honest about it?" Note: "Early-to-mid-stage: a 3 is good for honest early data. Not looking for RCTs. Cap at 2 if evidence is for a prior/different model."
- `scalability` — Model Scalability — "Could someone else run this — simple and cheap enough?"
- `scalestrategy` — Scale Strategy — "Realistic plan for who does and pays for this at scale?"

Each with last year's five-level guide text, copied verbatim from `review-app.html` (lines ~3270–3345 of the repo file).

Bands for the suggested recommendation (total out of 25): 21–25 **Strong Yes**, 15–20 **Yes**, 9–14 **Maybe**, 0–8 **No**.

Recommendation options and their outcome group (owner-approved mapping):

| Recommendation | Outcome |
|---|---|
| Strong Yes | Shortlist |
| Yes | Shortlist |
| Maybe | Discuss |
| No | Reject |

### Admin

- **Reviewers**: add up to six reviewers (name, email). Editing allowed until assignment runs.
- **Assign**: one click randomly and evenly assigns every unassigned 2027 application across the reviewers. Re-runnable only for unassigned applications (a late application such as Beaj goes to the reviewer with the fewest). Admin can move a single application to another reviewer by hand (covers a reviewer dropping out).
- **Results**: table of every application — organisation, reviewer, status, five scores, total, suggested, recommendation, outcome group, comments. Filter by outcome group, reviewer and status; sort by total. Click through to the application with its review.
- **Progress**: per-reviewer submitted / assigned.
- **Download CSV** of the results table (one row per application, including the comments).
- **Lock round**: stops further edits by reviewers.

### Data (new, in the production database)

- `review_reviewers` — id, name, email (unique), is_admin, created_at.
- `review_assignments` — application id (unique; points at the latest application row's id), reviewer id, assigned_at.
- `review_scores` — application id (unique), reviewer id, five integer scores 1–5 (nullable in draft), recommendation (enum of the four), comments text, status (draft | submitted), updated_at, submitted_at.
- `review_settings` — single row: locked boolean.
- Same access model as today: RLS on, no anon access. All reads and writes go through server code that has checked the logged-in reviewer; a reviewer can only read applications and write scores for applications assigned to them. If an applicant resubmits (new `is_latest` row), assignment follows the organisation's latest row *(builder's call: no resubmissions are possible now that applications are closed, so link by application row id and note it)*.
- Migration file in `supabase/migrations/`, applied to staging and production.

### Staging

Staging uses the staging database, which holds test applications only. The builder seeds a handful of realistic fake applications there for testing. Real applications are only ever in production.

### Access and identity (builder's calls, recorded)

- **Identity:** Supabase Auth on the production project. Only accounts whose email is in `review_reviewers` get any access; any other account sees nothing.
- **Reading data:** reviewer pages query Supabase with the logged-in user's own session, and row-level security does the enforcing. Reviewers read applications through a view (e.g. `review_applications`) that omits the applicant email column and the B3/B4 answers; they have no grant on `public.applications` itself. Any reviewer can select all submitted reviews; drafts only by their author and the admin. Insert/update on `review_scores` is allowed only by the assigned reviewer and only while the round is unlocked. The database enforces these rules, not page code alone.
- **Login:** email and password (owner decision). The admin's "Add reviewer" action creates the Supabase Auth account with a generated password, shown once to the admin, who sends it to the reviewer. Admin can reset a reviewer's password the same way. No emails are sent by the system; public sign-up is disabled.
- **Secret key:** one server-only Supabase secret key (Vercel env `SUPABASE_SECRET_KEY`, never `NEXT_PUBLIC_`), used only in admin actions that create or reset reviewer accounts. The owner creates the key in the Supabase dashboard and adds it to Vercel (Production; a staging key for Preview).
- **Admin:** the owner's account, marked `is_admin` in `review_reviewers`. No separate secret.
- **Hidden fields:** only B3 (email) and B4 (phone). Everything else, including the applicant's name, is shown (owner wants the full application).
- **Which applications:** latest 2027 rows, excluding the known test row by its id (explicit exclusion list, not an email pattern). A late invited application (Beaj) arrives through the normal form via a private invite link (separate piece of work, pending owner approval) and is then assigned with the Assign button.
- **Reassigning:** moving an application to another reviewer clears any draft or submitted review on it (admin is warned first); the new reviewer starts fresh. Scores are unique per application.
- **Lock:** a global switch the admin can turn on and off. No audit log.
- **Assign:** allowed with any number of reviewers from 1 to 6. Optional review deadline (date text) set by the admin and shown to reviewers.
- **Testing:** built and tested on staging with fake applications. Review tables are created on production only after the owner approves the design and staging works. The owner does one test login on production before reviewers get access.

## Open questions for the owner

None.

## Left to the builder

- Session handling and how login is wired into Next.js 16 (read the bundled docs in `node_modules/next/dist/docs/`).
- Exact layout and styling within the Friends of Pakistan design system.
- Component structure, file layout under `app/review/` and `lib/review/`.
- Tests: assignment evenness and randomness, band calculation, outcome mapping, access rules (reviewer cannot read another's application), CSV output.
