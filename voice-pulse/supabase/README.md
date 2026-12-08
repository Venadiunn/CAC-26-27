# Supabase setup

## Apply the schema

In the Supabase Dashboard, open **SQL Editor** and apply the checked-in migrations in order:

1. `migrations/001_init.sql`
2. `migrations/002_officials_read_policy.sql`
3. `migrations/003_user_saved_data.sql`
4. `migrations/004_officials_privileges.sql`

The legacy catalog migrations above describe the original Supabase data design;
the production news/catalog now use Cloudflare. Do not infer the live database's
schema from that legacy list or apply it automatically.

## Email-first accounts

`migrations/20261208164011_email_first_accounts.sql` was applied to the live Auth
project on December 8, 2026. It adds own-profile RLS, verified password/username
setup, private username resolution and shared sign-in rate limits. Existing
verified password accounts retain email sign-in and can add a username from
Account. New members verify their email before choosing a username and password.

The `username-signin` Edge Function authenticates the supplied password using
Supabase Auth. It runs with gateway JWT verification off because the user is
signed out, validates the application key and origin, rate-limits attempts, and
returns tokens only after successful password authentication. Service credentials
come from Supabase's runtime environment and never enter the client. Deploy both
`index.ts` and `handler.ts` from `functions/username-signin`.

Hosted Magic link/OTP and Recovery templates use `templates/magic-link.html` and
`templates/recovery.html`. Both were saved in the dashboard. Keep the existing
confirmation code template for new/legacy confirmation messages too. These
templates use codes, so users stay in their chosen app origin; the navigation
links return to the public app without embedding tokens.

See `../docs/email-first-accounts-2026-12-08.md` for verification and release limits.

The user tables use RLS and `auth.uid()` ownership checks. Officials are publicly selectable only while active; mobile clients receive no write privileges.

## Configure Expo

Keep only these client values in `voice-pulse/.env`:

```env
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
EXPO_PUBLIC_USE_SEED_DATA=true
```

Use the Supabase publishable key, not a database connection URL, service-role key, or secret API key. Restart Expo after environment changes. Seed mode is the default; change `EXPO_PUBLIC_USE_SEED_DATA=false` only after applying the schema and inserting reviewed records into `public.officials`.

## Populate officials

Import only verified official records into `public.officials`, using the columns defined in `migrations/001_init.sql`: `id`, `full_name`, `office_title`, `jurisdiction`, `level`, `email`, `phone`, `source_url`, `last_verified_on`, `verification_notes`, and `is_active`. Use a UUID for `id` and one of `city`, `county`, `state`, or `federal` for `level`, matching the app type. Keep `source_url` and `last_verified_on` current. Do not upload staff rosters or student/member data.

## Rotate the exposed database password

A PostgreSQL connection credential was exposed outside the project. In the Dashboard, rotate/reset the database password under **Project Settings → Database**, then update any legitimate server-only database clients that use it. Do not put the replacement connection URL into Expo variables or the mobile app. The app uses the Supabase HTTPS API with the project URL and publishable key instead.
