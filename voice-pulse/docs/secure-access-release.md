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
Both independent Linux runs passed all 27 public checks: the initial temporary
redirect and the final permanent redirect. The final run explicitly requires a
308 redirect for www and verifies that encoded account return paths survive.
Final run: https://github.com/Venadiunn/CAC-26-27/actions/runs/47897778985
Local browser testing remains blocked by Fortinet certificate trust; this
failure was not bypassed.

The fresh SSL Labs scan completed December 7, 2026 at 19:06 UTC. All four public
IPv4/IPv6 endpoints received grade A (baseline: B), offered only TLS 1.2/1.3,
and reported zero certificate-chain issues for both served chains. Scan start:
1796670009982; completion: 1796670364691. This confirms public TLS behavior; it
does not validate a Fortinet replacement certificate on a managed connection.
Report: https://www.ssllabs.com/ssltest/analyze.html?d=voicepulse.us

106 API tests, TypeScript, lint and the public web export passed. The focused
secure-access tests also passed after the final redirect assertion was added.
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
