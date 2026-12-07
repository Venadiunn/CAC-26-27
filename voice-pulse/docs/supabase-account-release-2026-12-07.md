# Supabase accounts on Cloudflare

## Implemented

The public app serves Civic Helper on its own origin. Its `/api/ai` routes use an
internal service binding to the Helper gateway. The gateway validates bearer
sessions with the existing Supabase project's Auth user endpoint. Missing,
anonymous or unconfirmed accounts receive 401; account-provider outages receive
503. Cross-site requests receive 403. User-editable metadata grants no privileges.
The authenticated Supabase user ID supplies the hashed quota and reporting actor;
existing per-user and shared compute limits remain enforced.

Public navigation includes account access, email/password sign-in and account
creation. Signup emails return to exact first-party `/auth` URLs. Web sessions
refresh through Supabase. Signing out or switching accounts resets the in-memory
Helper conversation. Only a public publishable key is bundled; model secrets and
Supabase service-role keys are absent from client configuration.

The existing CAC Supabase project was restored from its paused state. The existing
`003_user_saved_data.sql` account storage schema was applied as
`enable_account_saved_data`; both tables have RLS enabled and ownership policies.
No legacy news/AI-cache schema was deployed.

The former whole-host Helper Access application now covers only
`helper.voicepulse.us/review`. The Helper Worker itself rejects review routes.
Existing staging reviewer and isolated evaluation Access applications are unchanged.
AI context still comes from the reviewed service, independently of public browsing.

## Verification

- API suite: 102 passing tests, including verified/unconfirmed/anonymous accounts,
  spoofed reviewer metadata, gateway routing and denied provider redirects.
- TypeScript, lint and account web export passed.
- Live main and Helper `/auth` and `/helper`: 200 without Cloudflare login.
- Live missing and invalid bearer sessions: 401; cross-site AI requests: 403.
- Browser: sign-in and create-account controls visible; signed-out Helper requests
  account sign-in and disables sending.
- Worker redirect mode must be `manual`; `error` caused an immediate TypeError in
  the deployed runtime. Redirects remain rejected without forwarding credentials.

End-to-end email confirmation and an authenticated live AI request remain pending
email delivery setup and a user-controlled account test.

## Remaining: signup email delivery

### Resend setup progress

The owner completed Resend registration. The dedicated `auth.voicepulse.us` domain
is registered in Resend (North Virginia). Cloudflare's three existing records match
the exact values supplied by Resend: the `resend._domainkey.auth` TXT and the
`rsend.auth` and `send.auth` CNAMEs. No existing mail records were replaced. Resend
was still verifying DKIM/return-path records at the latest check; one sending CNAME
already displayed verified. Tracking has not been configured.

The Supabase SMTP form is prepared with the sender, host, port and username below,
but is not saved or active yet. A Resend key creation form is prepared with Sending
access restricted to `auth.voicepulse.us`. The owner must create the key and enter
it directly in Supabase's SMTP Password field, then save. No private Resend key has
been created, read, logged or committed by the agent. Delivery and a real account
session still need verification after that private step.

Supabase custom SMTP is not configured. Its default mailer only delivers to project
team addresses. Cloudflare's current sending quota reports `verified_only`, which
also prevents general-user signup delivery without an account upgrade.

Recommended initial provider: Resend Free, with no paid upgrade or overages enabled.
The account owner must complete registration and credential entry privately.

1. Create/sign in to Resend and add `auth.voicepulse.us` as a sending domain.
2. Copy the exact supplied DNS records into Cloudflare after checking existing
   records; verify the domain. Do not replace the site's existing mail routing.
3. Disable open/click tracking for authentication emails.
4. Configure the existing Supabase project's Authentication > Emails > SMTP:

| Field | Value |
| --- | --- |
| Sender | `no-reply@auth.voicepulse.us` |
| Sender name | `VOICE Pulse` |
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | A private, sending-only Resend API key scoped to the verified domain |

5. Keep email confirmation enabled. Start with Supabase's existing email rate
   limits; test signup, received confirmation, sign-in, refresh, one AI request,
   sign-out and rejection of an unauthenticated request before calling this done.

References: [Supabase SMTP](https://supabase.com/docs/guides/auth/auth-smtp),
[Resend integration](https://resend.com/docs/send-with-supabase-smtp),
[Cloudflare sending plans](https://developers.cloudflare.com/email-service/platform/pricing/).

The Supabase advisor also reports pre-existing public execute privileges on the
`rls_auto_enable` event-trigger function and disabled leaked-password protection.
These were recorded rather than changing unrelated project policies or upgrading.
