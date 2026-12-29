-- Review portal: create one email+password test account and its reviewer row (not a migration).
--
-- STAGING ONLY (summit-fellowship-staging). Real reviewer accounts are created by the admin page
-- ("Add reviewer", Supabase Auth admin API), never with this script.
--
-- Replace the three placeholders before running, and do not commit a real password:
--   :EMAIL     lower-case email, e.g. reviewer.a@example.test
--   :PASSWORD  the sign-in password (keep it out of git)
--   :NAME      display name, e.g. Test Reviewer A
--   :IS_ADMIN  true or false
--
-- GoTrue (Supabase Auth) needs the token columns to be empty strings, not null, or sign-in fails
-- with "Database error querying schema". The auth.identities row is what email sign-in looks up.

with new_user as (
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  ) values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    ':EMAIL', extensions.crypt(':PASSWORD', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now(),
    '', '', '', '', '', '', '', ''
  )
  returning id, email
),
new_identity as (
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  select u.id::text, u.id,
         jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
         'email', now(), now(), now()
    from new_user u
  returning user_id
)
insert into public.review_reviewers (user_id, name, email, is_admin)
select i.user_id, ':NAME', ':EMAIL', :IS_ADMIN
  from new_identity i
returning id, user_id, name, email, is_admin;
