# Helper news catalogue parity

The public catalogue contained 105 stories, but Helper forwarded news requests to
the staging service and displayed five cached stories with a refresh error.

Helper now sends authenticated, read-only `/api/news` and `/api/news/:id` browsing
requests to `NEWS_APP` (`cac-26-27`). It preserves query parameters and strips all
incoming private headers. Failed public requests remain explicit failures rather
than silently substituting the staging feed. Other API routes and server-loaded AI
context retain the existing `PUBLIC_APP` reviewed-source service.

Validation: 99 API tests passed, TypeScript checks passed, lint passed, and the
pilot web export succeeded. Four new regression tests cover list/detail routing,
private-header removal, authentication, rejected writes, upstream failure and
unchanged issue/reviewer routing.

Deployed Helper version: `6a51832f-c265-4ebb-80fc-01072234a16b`.
Authenticated browser verification showed 105 of 105 stories with no stale-feed
error. Searching for County Council returned two results; opening the budget story
displayed its publisher, date, editorial summary, key details and source button.

This fixes access to the existing published catalogue; it does not add new sources
or promote editorial summaries into verified AI evidence.
