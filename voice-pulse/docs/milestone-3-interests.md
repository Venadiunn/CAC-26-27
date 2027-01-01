# Accounts and personalization review

The previous milestone is available at commit `41307fd`. The changes here are isolated to the redesign worktree. The database migration is staged for review and has not been applied to a shared environment.

## Try the guest experience

Open Your interests from the menu or Choose interests on Home. Pick Environment, save and return to the dashboard. Agricultural runoff leads the spotlight in the bundled catalog. Search for campaign finance to bypass recommendations. In Civic news, choose For you to rank news by matching tags. Newest remains chronological. Search, topic filters and explicit sorting override recommendations.

Home keeps one spotlight per topic. Explicit interests rank above topics from saved issues. Saved issues break ties between interests. Ties otherwise retain the editorial order. The app reads no draft text to infer topics. Saved articles remain device-local as in the previous release.

## Account behavior

- Registration offers interests after account setup. Skip or finish to return to the original destination.
- Each account uses a separate local cache. The account selection loads first. Adding guest interests previews a union, and saving confirms it. The guest copy remains available after sign-out.
- Saving an account selection writes the full selection locally before sending it. Pending edits retry on refresh, app resume, a browser online event or Retry sync. Pending edits take precedence over an older cloud copy and can replace a selection made elsewhere while offline. There is no live subscription.
- Saved reloads on focus. A failed request for one collection leaves other successful results visible. The existing issue and draft import is separate from the opt-in topic import.
- The review export uses loopback services with real login and email disconnected. Never enter real credentials in this preview.

## Evidence and limits

- The API and preference suite passed 121 tests. Lint, both type checks and the fixture web export passed.
- Run `node scripts/check-interests.mjs http://127.0.0.1:4194` with Chrome and playwright-core against a local fixture export with Supabase pointed at the same loopback origin. The test intercepts account calls. It covers nine interest screen widths, checkbox state, guest reload, dashboard and news ordering, explicit searches, return destinations, partial saved data, import confirmation, failed sync and retry, sign-out isolation, registration, verification and password recovery. The civic regression suite also passed at nine widths.
- Run `node scripts/check-interest-migration.mjs` with @electric-sql/pglite available or PGLITE_PATH set to its package folder. In-memory PostgreSQL tests passed with synthetic users and roles, including denial of anonymous access and cross-account writes, user-scoped reads, clearing topics, invalid topics and cascading account deletion.
- The local database and browser simulations do not establish hosted Supabase behavior, real email delivery, concurrent changes on physical devices or Android behavior for these new forms. Keep hosted migration and deployment separate from design review.
