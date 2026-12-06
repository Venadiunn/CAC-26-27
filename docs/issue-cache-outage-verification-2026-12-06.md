# Issue catalog cache and API-outage verification

The issue catalog already retained approved guide payloads in device-local AsyncStorage. Its cached label did not show when a copy was downloaded. The implementation now stores a version-2 envelope with a download timestamp and the API payload, preserving compatibility with older cached payloads. Source verification dates remain separate and are not changed by downloading or restoring a guide.

The live hook uses `services/issue-catalog-cache.ts` for cache reading, validation, refresh and fallback. On issue detail, a cached copy shows its download time and explains that updates could not be checked. Legacy copies with no reliable download timestamp say that the date is unavailable. Authoritative empty API responses replace cached records and remain empty on a later outage. Storage write failures do not hide a successful live response. Existing authorization/unavailable-route fallback behavior is preserved.

Six tests in `tests/issue-catalog-cache.test.mjs` passed, covering fresh persistence, an offline restart, empty-catalog replacement, legacy/corrupt storage, future timestamps, invalid refreshes, write failures and authorization fallbacks. App TypeScript, focused lint and the public web export passed. The output bundle was `entry-479b3f08b34c81e1f779051906d65765.js`.

The implementation agent tested the exported app in the in-app browser against a local fixture server. The fixture used the previously approved public-comment claim. After a successful load and guest save, the server's API routes were switched to HTTP 503 while static app files stayed available. Reloading restored the guide and saved state from storage, with its original claim/source date, a download timestamp and the update-unavailable message. At 390 by 844 pixels, viewport and document widths both measured 390 pixels; the notice, claim and source link wrapped correctly. Restoring the API and reloading removed the cached/outage notice. The temporary tab and fixture server were closed afterward.

These local checks do not establish airplane-mode cold start, a native-device result, or discovery of a withdrawn item without reconnecting. No service worker or installed-app release was introduced.

## Staging deployment and hosted verification

The frontend was subsequently deployed to `voice-pulse-staging`. Staging previously forwarded frontend asset requests to the production Worker. It now owns its static assets, with SPA fallback and Worker-first routing, while retaining only the approved-content staging D1 binding. `wrangler.staging.jsonc` records that asset/database configuration. The existing API Worker code was preserved. No production Worker was changed.

The first hosted check caught a misleading initial-state message: a saved copy waiting for its live refresh briefly said updates could not be checked. The UI now says “Checking for updates…” while loading and reserves the failure message for a completed failed refresh. App type checking and the public export passed after this correction.

Final staging deployment `aca2f9bafbcc4b02a331ac06a05caca4` serves `entry-1f5978fec991b3698457d2f024c531c9.js`. The hosted issue route loaded the new asset bundle. The approved guide API still returned the reviewed claim, while anonymous `/api/review/issues` returned JSON 404 rather than the SPA. In the real staging browser, guest saving survived a page refresh and a new tab, the source date and reviewed claim remained visible, and a 390-by-844 layout measured document width 390 with no horizontal overflow. The viewport override was reset after the test. No hosted outage was forced, so the outage notice/recovery result remains the separately labeled local test above.

The previous staging version `bf00f91e-40ac-443e-bd33-13e943029cd2` identifies the pre-change Worker/asset-service setup if rollback is needed. A Worker rollback does not restore database content. The existing monitoring window and probe IDs were not reset. P3 remains open for broader bookmark/cross-link/draft checks, offline cold-start or native-device acceptance as applicable, actionable guide coverage and independently observed source changes.
