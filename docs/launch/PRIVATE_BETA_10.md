# Diana private beta • 10 students

**Hold invitations.** The December 22, 2026 checks covered the local web app and selected hosted Auth operations with disposable accounts. The invitation hook is inactive. No deployment, SMTP change or enrollment took place. Live OpenAI and voice checks are pending.

## Email first

The connected project has email signup enabled, requires confirmation and disables anonymous sign-in. Its production app URL can receive callbacks. It does not establish ownership of an email sender. The existing Resend account returned no domains. [Supabase's default sender](https://supabase.com/docs/guides/auth/auth-smtp) limits mail to project team members and currently allows two messages per hour. Keep students out of the project team.

1. Obtain a domain under the operator's control. Verify the exact sending domain and DNS records in Resend. Follow the [Resend and Supabase SMTP setup](https://resend.com/docs/send-with-supabase-smtp) in the isolated beta project. Store the sending key in Supabase SMTP settings. Keep credentials out of browser code and the repository. Leave email confirmation enabled and link tracking off.
2. Use the beta project's HTTPS origin for its site URL. Allow its exact `/auth/callback` path and the query parameters needed for recovery. Keep unrelated origins off the allowlist.
3. Run the checks below from the repo using the intended environment. The preflight reads public Auth settings and the [Resend domains list](https://resend.com/docs/api-reference/domains/list-domains). It uses `DIANA_AUTH_SMTP_SENDER` or falls back to the app's `RESEND_FROM`. It requires a key with domain read access. A blocked read, missing sender or unverified match returns a nonzero exit. A pass only qualifies an inbox test.

   ```powershell
   node --test scripts/beta/email-preflight.test.mjs
   node --env-file=.env.local scripts/beta/email-preflight.mjs
   ```

4. In isolated staging, reserve synthetic addresses controlled by the testers. Exercise real signup, resend, confirmation, password reset, sign-in with the new password, expired links and reuse on desktop and phone. Check both an external mailbox and the intended school mail system. Verify the app returns to the intended account and strips tokens. Record pass counts, delivery times and error categories only. Never save links, codes, credentials or student addresses in test reports. Confirm configured mail limits can handle the planned onboarding window and retries.

## Enable only the approved roster

The connected Supabase project is also used by the live app. Do not point the disposable staging workflows at it. Use a separate empty beta environment. The [migration](../../supabase/migrations/20261222203051_private_beta_signup.sql) installs an opt-in registration control. It does not restrict existing accounts or sessions.

1. Apply the reviewed migrations to isolated staging. Run [the transactional SQL tests](../../supabase/tests/private_beta_signup.sql) on an empty test roster. Enable `diana_beta.before_user_created` as the [Before User Created hook](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook). Keep public registration closed until the hook is configured. Test the hosted integration with disposable addresses. Verify an empty roster denies registration, a reservation works once, other addresses are rejected, an expired reservation is blocked, and existing testers can still recover accounts.
2. After approval, use an operator-only database connection and bound parameters for each reservation. Bind the slot number (1 through 10), approved email address and a finite UTC expiry. Keep the private schema out of the Data API. Treat even the stored address fingerprint as sensitive.

   ```sql
   insert into diana_beta.seats (slot, email_sha256, expires_at)
   values ($1, sha256(convert_to(lower(btrim($2)), 'UTF8')), $3);
   ```

3. Registration consumes a seat and removes its fingerprint. Confirmation and recovery are separate. If delivery stalls, check the account and use resend or recovery. Never recycle a claimed slot while its account exists. For an interrupted creation, verify that no account was created before an operator reissues a seat. To pause, disable new signups first and leave the hook enabled. Disabling signups does not suspend existing users.
4. Keep the 13+ boundary. The teen checkbox records a student's statement of guardian permission. It does not independently verify a guardian. Obtain and document the agreed family permissions separately before enrollment. Keep AI coaching off until the student explicitly opts in. Withdrawing permission turns it off again.

## What passed

| Check | Evidence and scope |
| --- | --- |
| Install and build | Locked clean install verified. npm audit reported zero issues across 988 packages. Lint, typecheck, production build (140 static pages and 185 route traces), worker configuration, launch audit and secret scan passed. The copy scan had 85 nonblocking suggestions. |
| Automated tests | 5,532 passed in 693 files. Four Linux-specific checkpoint tests skipped on Windows. After the final form edits, 350 focused tests passed across 42 files, including the added regressions. These counts overlap. All 38 offline Deno shared tests passed and the student authorization module type-checked. |
| Browser | 112 Chromium layout checks across five viewport sizes and two themes, 16 accessibility checks, five homework resilience checks and four onboarding or settings flows passed across the original and targeted runs. These cover keyboard navigation, zoom, reduced motion, offline edits, expired sessions, and withdrawing permission with an older tab open. Phone results use browser emulation. |
| Auth | Local production-mode app with hosted Supabase. The signup form was intercepted to generate a real confirmation token without sending mail. Both viewports reached onboarding, created a teen profile with AI off and rejected token replay. All 12 recovery checks passed with generated links. Disposable accounts were removed and checked. SMTP delivery and the live email redirect chain remain unverified. |
| Enrollment | Isolated PostgreSQL 16 tests with synthetic roles verified 10 allowed reservations, duplicate and eleventh-seat refusal, expiry, provider restrictions, single use and permissions. Teen profile trigger tests used a local Auth stub. No hosted migration was applied. |
| Tutoring | 996 evaluation cases and a 252-case review sample were prepared. Live responses, voice and educator review remain unevaluated. |

## Before inviting students

Follow the [release gate](BETA_GATE.md) on one frozen commit. Provision separate staging, a matching preview, reviewed signing keys and named reviewers. Verify database restore, generated types, Edge deployment parity, disposable school integrations and cleanup. Review the hosted advisories for [privileged functions](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable), [row security performance](https://supabase.com/docs/guides/database/database-linter?lint=0003_auth_rls_initplan) and [overlapping policies](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies) before signing off. An advisory alone does not establish unauthorized access.

Resume live tutoring and voice qualification only when authorized. Confirm the uncertified managed voice worker stays disabled. Complete physical iOS, Android and Chromebook checks, the alert rehearsal, 72-hour staging soak, human reviews and two signed runs for the same release. Obtain final approval before deployment or invitations.
