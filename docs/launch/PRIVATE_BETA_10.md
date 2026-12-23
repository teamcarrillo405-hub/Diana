# Tutoring Academy private beta for 10 students

**Hold invitations.** This release is for invited students aged 13 and older. The web app and signup rules need to be tested together in an isolated environment before any students enroll.

## 1. Prepare an isolated test environment

- For a domain-free rehearsal, run CI on the beta branch. The full migration job uses a fresh database, local Supabase Auth and Mailpit. It builds the web app against loopback, checks desktop and phone layouts with Chromium and captures only synthetic previews. The disposable stack has no Edge runtime or external mail provider. The build and the screenshots do not certify real email delivery or live tutoring.
- For persistent staging, set `TA_BETA_STAGING=1`, `SUPABASE_STAGING_PROJECT_REF` to the dedicated project reference and `LMS_OAUTH_STATE_SECRET` to a new private random value of at least 32 characters. Use a dedicated HTTPS staging origin without a trailing slash for callbacks. Rebuild after changes. A missing or shared backend keeps registration and private routes closed. The landing page, health and build identity remain available for diagnosis.
- Set up a separate Supabase project with synthetic data. Check the project ID, the server credentials and the built app's public URL against production. Keep staging and production data separate. A Vercel project name alone cannot establish isolation.
- Apply the reviewed migrations. Configure the matching Vercel environment with its own public Supabase URL and publishable key, server-only service key, site URL and callback. Keep public registration closed until the invitation hook is configured.
- Verify `/api/build-info` serves the candidate commit and `/api/readiness` confirms configuration, authentication, database and storage. Follow the [staging deployment instructions](STAGING_EDGE_FUNCTION_PARITY.md) for the protected GitHub environment, receipt and exact function checks.

## 2. Verify email delivery

[Supabase’s default sender](https://supabase.com/docs/guides/auth/auth-smtp) restricts delivery to project team members. Keep students outside the project team.

1. Use a domain under the operator's control. Verify its DNS records in Resend and [connect it to Supabase Auth](https://resend.com/docs/send-with-supabase-smtp). Keep the sending key in the provider settings. Leave confirmation enabled and link tracking off. Check sending limits for ten signups and retries.
2. Allow the intended HTTPS origin's exact `/auth/callback` and recovery parameters. Use the beta URL in the beta environment. Check the sender name and templates for Tutoring Academy.
3. Run `node --test scripts/beta/email-preflight.test.mjs` for offline coverage. In a checkout with isolated beta settings, run `node --env-file=.env.local scripts/beta/email-preflight.mjs`. It checks public Auth settings and [Resend domain status](https://resend.com/docs/api-reference/domains/list-domains) for `DIANA_AUTH_SMTP_SENDER` or `RESEND_FROM`. A pass qualifies a real delivery test.
4. After enabling invitation controls, test signup, resend, confirmation, recovery, expired links and reused links on desktop and phone. Use controlled school and external mailboxes. Confirm the intended account opens and tokens leave the URL. Record timings and results without email addresses, passwords or links.

## 3. Test enrollment and permissions

Apply the [invitation migration](../../supabase/migrations/20261222203051_private_beta_signup.sql) and run [the SQL checks](../../supabase/tests/private_beta_signup.sql) on an empty disposable database. Enable `diana_beta.before_user_created` as the [Before User Created hook](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook). Installing the migration alone leaves registration unchanged. Existing accounts and sessions remain active.

- Confirm an empty roster refuses signup. Reserve ten synthetic addresses. Verify one-time use, expiry, concurrent requests, duplicate and unlisted addresses, a rejected eleventh seat and password recovery for an existing participant.
- Test ages 12, 13, 17 and 18. Under-13 enrollment stays blocked. For ages 13–17, collect the student's statement of permission and arrange written family permission and student assent separately. AI coaching starts off. Check explicit opt-in and withdrawal, including a stale browser tab. Reinstating permission must leave coaching off.
- Before using any real records, verify isolation between students for assignments, notes, files, accommodations, check-ins, conversations, offline drafts and exports. Test deletion and sign-out on a shared device. Keep personal records out of test logs.

For an approved roster, use an operator-only connection and bound parameters for the slot (1 through 10), email, finite UTC expiry and approval. Use `adult` for an adult student. Use `teen_with_family_permission` only after the organizer has recorded family permission and student assent outside the app. A checkbox cannot substitute for that review. Keep this schema outside the Data API. Treat address fingerprints as sensitive.

```sql
insert into diana_beta.seats (slot, email_sha256, expires_at, approval)
values ($1, sha256(convert_to(lower(btrim($2)), 'UTF8')), $3, $4);
```

Registration consumes the reservation and clears the fingerprint and approval category. A birth date that disagrees with the reserved age group cannot claim a slot. If delivery stalls, check whether the account exists and use resend or recovery. Never recycle a claimed seat while its account exists. To pause new enrollment, disable signup and leave the hook enabled. Address existing sessions separately.

### Withdrawing and renewing permission

Students can turn coaching off at any time. Withdrawing family permission also blocks new tutoring requests. For a family request, the organizer should confirm the requester through the agreed private channel, record the request outside the app and set `teen_guardian_permission_withdrawn_at = now()` and `consent_ai = false` on the matching teen profile. Check the result and address active sessions, uploads, data retention or deletion requests separately.

Students cannot reverse a withdrawal. Only after a fresh family review and renewed student assent, an authorized database operator can reopen the student's statement. Use bound parameters for the verified account ID and exact withdrawal timestamp. Require one matching row. Stop and recheck the request if a newer withdrawal has arrived.

```sql
update public.profiles
set consent_ai = false, teen_guardian_permission_attested_at = null,
    teen_guardian_permission_policy_version = null, teen_guardian_permission_source = null,
    teen_guardian_permission_withdrawn_at = null
where user_id = $1 and age_bracket = '13_to_17'
  and teen_guardian_permission_withdrawn_at = $2
returning consent_ai;
```

The student then saves their permission statement in Profile and separately chooses whether to turn coaching on. Reopening the statement does not enable coaching.

## 4. Qualify the release

Use the [beta release checklist](BETA_GATE.md) on one frozen commit. Verify database restoration, access policies, deployment parity, accessibility, disposable school integrations and cleanup. Test on physical iPhone Safari, Android Chrome and a managed Chromebook. Name support, privacy, incident and deletion owners. Rehearse alerts, pause and rollback. Complete the 72-hour staging observation, human reviews and two signed runs.

Live tutoring and voice qualification remain pending until authorized. Keep the uncertified managed voice worker disabled. Before inviting students for AI tutoring, verify hint quality, escalation to a worked answer under the agreed teaching policy, class restrictions, consent, demonstrations and recovery from provider errors. Obtain teacher review and final release approval.
