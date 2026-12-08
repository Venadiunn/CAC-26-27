# Email-first accounts, December 8, 2026

## User flow

1. Create account asks only for email (including Gmail). Supabase sends a code;
   the app stores only the pending address to support refreshing the page.
2. Email verification starts a provisional Auth session and opens account setup.
   A new member chooses a case-insensitive username and password, confirms the
   password, and returns to the original requested feature.
3. Sign-in accepts either username or email with the VOICE Pulse password.
   This is not Google OAuth and does not use the email provider's password.
4. Forgot password sends a recovery code to the registered email. The UI gives
   the same acknowledgement whether an account exists. A recovery code must be
   verified before new-password fields appear. After updating, Supabase refresh
   sessions are signed out globally and the member signs in with the new password.
   Already issued access tokens may remain valid until their normal expiry.

Existing verified password accounts are backfilled as complete without forcing
a username change. They can continue email/password sign-in and optionally add a
username from Account. No existing password is read, reset or migrated.

## Enforcement and privacy

Profiles have own-row SELECT only. Only the setup function may write a username;
it independently requires a verified email and a password in Supabase Auth.
Usernames are unique, lowercase, 3–24 characters, start with a letter and use
letters, numbers or underscores. A retry after a taken username may reuse the
password already saved in the first attempt. Usernames cannot be reassigned by
the client. No authorization decisions use user-editable metadata.

The Helper checks the verified Auth identity and completed profile on the server.
The blurred account gate now offers Finish account setup for incomplete accounts
and Retry for profile-loading errors. Existing guest tools remain available.

Username/email lookup is restricted to the server's service role. The Edge
Function validates a password through Auth and returns only session tokens. It
does not return lookup results or log passwords, prompts or tokens. Unknown names
and incorrect passwords return the same error; unknown names still make a normal
password request. Request bodies are streamed with a 2 KiB limit. Shared database
counters allow six attempts per username per minute and 120 per IP per minute.
IP/username bucket identifiers are salted hashes, and old buckets are removed on
later requests. Supabase's own Auth limits also apply.

The password/code values stay out of route URLs and persistent app storage.
Passwords are handled and hashed by Supabase Auth. Secret service credentials
are provided automatically by Supabase at runtime, not entered into the app.

## Verification

- All 114 API tests passed, including client action ordering, same-password setup
  retries, recovery-code type, recovery sign-out, gateway privacy/rate limits and
  server rejection of verified-but-incomplete accounts.
- TypeScript, ESLint, web export and both Cloudflare deployment dry runs passed.
- A live database transaction verified own-profile RLS, normalized username
  selection, denied direct writes/anonymous setup/email lookups and the sixth vs
  seventh quota attempt. All test writes were rolled back. The three existing
  accounts remain complete and no test username remains assigned.
- Supabase security advisors reported no new warnings. Existing warnings remain
  for the pre-existing `rls_auto_enable` function grants and disabled leaked-
  password protection; this release does not claim a clean whole-project audit.
- Live username endpoint smoke returned the expected generic 401 for a synthetic
  unknown username, with no-store headers and no email/account creation.
- Browser checks verified email-only signup, username/email sign-in, preserved
  feature return paths, forgot/reset pages, code normalization, button validation,
  no password fields before recovery verification, and signed-out setup redirect.
  At 390px width, the checked forms had no horizontal document overflow.
- Hosted verification and recovery email templates were saved and their previews
  showed the code and the intended instructions.
- All 39 production HTTPS/redirect/deep-link/asset/anonymous-access checks passed
  after deployment. The live public signup page was opened and showed only the
  email field before verification.

Real signup, received-code confirmation, username/password sign-in and password
reset still require a user-controlled inbox test. No real verification code or
password was entered during these browser checks. Native device behavior and a
Vercel preview deployment were not tested; the Vercel SPA routes were updated for
the new account pages.

## Operations

Deployed public Worker version: `399cc6bd-b96e-4e66-b7db-36a33c6ba41d`.
Deployed Helper version: `12500591-4b9c-4c76-bd7d-252c3bc07df7`.
Supabase `username-signin`: version 2. Existing bindings and environment variables
were retained; no new credentials were requested or put into client bundles.

Keep the migration and Edge Function in place when rolling back a frontend.
Existing email/password sign-in remains a fallback if username sign-in is
temporarily unavailable. Do not expose the email lookup RPC, drop user profiles,
disable confirmation, or remove authentication to work around a deployment issue.
