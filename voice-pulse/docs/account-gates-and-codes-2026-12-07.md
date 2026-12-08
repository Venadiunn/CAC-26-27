# Account overlays and email verification codes

The signup order and account-completion checks were superseded by
`email-first-accounts-2026-12-08.md`. This file records the earlier release.

## Shipped behavior

- Civic Helper, Companion/Issue Explainer, supported article AI summaries and AI
  advocacy generation use one shared AccountGate. The web preview is blurred and
  inert, with centered Sign in and Create account actions. Ordinary guest browsing,
  local saves, advocacy templates and copy/edit actions remain available.
- The overlay occupies the feature area and can scroll on short screens. The logo
  and bottom navigation remain usable. Native previews use a faded, interaction-
  blocked fallback; native visual behavior has not been device-tested.
- Account actions preserve a safe internal return destination, including issue or
  article context. Successful authentication dismisses the account flow back to
  that feature, preserving existing screens where the navigation stack allows it.
- New signup opens `/verify-email`. Supabase sends its own OTP through the existing
  Resend SMTP configuration. `verifyOtp({email, token, type:'email'})` confirms the
  account and starts the session. Confirmation remains required on the server.
- Codes support paste and platform one-time-code autofill. Invalid/expired codes
  show actionable errors. Resending has a 60-second UI cooldown plus Supabase's
  existing server limits. Unconfirmed password sign-ins offer the verification
  flow after requesting another code. Users can change email or return to sign-in.
- Only the pending email address is stored locally to resume after refresh.
  Passwords and verification codes are not persisted or placed in route URLs.
- Supabase's saved Confirm sign up template uses `{{ .Token }}` and the subject
  `Your VOICE Pulse verification code`. It contains a navigation link to the app,
  rather than a link that automatically verifies the account. The source is tracked
  in `supabase/templates/confirmation.html`.

## Verification

104 API tests passed; TypeScript, lint and the web export passed. New checks cover
safe return destinations and verification error handling. Live desktop and
390 × 844 mobile browser checks confirmed the overlay, blur, inert preview, signup
mode/return routing, verification page, disabled incomplete submission, enabled
complete test-code input, and no horizontal overflow. Advocacy's guest template
and copy actions remained available. The live Issue Explainer gate was verified.
The persisted Supabase template was reopened and checked after saving.

No real signup was submitted and no real OTP was entered during this release's
browser checks. The complete new-user code-confirmation/session flow still needs
a user-controlled signup test. Earlier link-based confirmation email delivery was
verified in Resend before this template change.

Public version: `20a4567c-9b2a-48a6-b3f1-cda57ed7bcd7`.
Helper version: `6d8e8353-d810-4321-bfb4-b30d37d2f50b`.
