# Secure access release, December 7, 2026

## Applied

Cloudflare Always Use HTTPS is on and the minimum TLS version is 1.2. The new
proxied www AAAA record is redirect-only. Its exact-host edge redirect preserves
path/query and was tested with 307 before promotion to 308. Helper, review and
staging hostnames retain their existing routing. HSTS, managed certificates and
application authentication were not changed. The desired settings and resource
IDs are in `ops/secure-access.json`; a before-change snapshot is retained locally
in `.wrangler/secure-access-before.json` (not committed).

## Repeatable checks

`npm run check:secure-access` validates TLS normally, follows at most two safe
redirects, checks content types and a real script asset, and checks that anonymous
AI/reviewer requests are rejected. It distinguishes DNS, TLS, timeout, connection,
redirect and HTTP failures. It does not send credentials or invoke a model.

The Public secure access GitHub workflow runs on relevant pushes and manual
dispatch, with read-only repository permissions and no secrets or paid services.
Its first independent Linux run passed all route checks. Local browser testing
remains blocked by Fortinet certificate trust; this failure was not bypassed.

106 API tests, TypeScript and lint passed. A web export is checked separately.
The complete real signup/code/session/AI browser test remains pending a trusted,
approved browser connection and private user credential entry. Existing local saves
and sessions were not cleared. A 24-hour observation period cannot be claimed as
complete at release time; existing availability records remain the source for it.

## Rollback

Remove only the new www redirect rule and its DNS record by the IDs in the manifest
if canonical routing regresses. Restore an app version only if an app release is
implicated; no app release was needed for these edge fixes. Retain TLS 1.2 and
publicly trusted managed certificates. Never weaken TLS to bypass Fortinet.

See `secure-access-it-handoff.md` for the administrator diagnostic package.
