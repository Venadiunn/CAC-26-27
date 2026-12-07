# VOICE Pulse access: administrator handoff

Please investigate HTTPS access to `voicepulse.us` and `helper.voicepulse.us` on
the affected managed connection. This is a request for administrator-approved
diagnosis and access, not for disabling filtering or bypassing browser warnings.

## Evidence

- Public DNS resolves to Cloudflare; production Workers own the intended hostnames.
- The December 7 independent SSL Labs baseline validated all four IPv4/IPv6
  addresses, with complete Google Trust Services certificate chains accepted by
  Mozilla, Windows, Apple and Android trust stores.
- On the affected connection, the presented replacement certificate issuer was
  Fortinet, CN `FG180FTK23900468`. Node reported
  `UNABLE_TO_VERIFY_LEAF_SIGNATURE`; Chromium reported
  `ERR_CERT_AUTHORITY_INVALID`. No credentials were sent through that warning.
- Apex replacement certificate SHA-256 fingerprint observed during diagnosis:
  `C5:10:3A:CE:9F:62:03:9F:F8:CC:B5:E1:36:B8:45:BE:89:21:5A:76:5F:03:ED:87:5E:71:CA:AD:C5:E0:99:6E`.
- A control HTTPS site validated normally; the device clock matched a trusted
  server. No local hosts-file override or configured user proxy was found.
- After website hardening, an independent GitHub-hosted Linux check passed the
  public HTTPS, redirect, static asset, account-page and anonymous API checks:
  https://github.com/Venadiunn/CAC-26-27/actions/runs/47897778985
- The fresh post-change SSL Labs scan completed at 19:06 UTC on December 7:
  all four public addresses received grade A, supported only TLS 1.2/1.3 and
  reported zero certificate-chain issues. The earlier baseline grade was B.

Please correlate a fresh failed connection timestamp with Fortinet logs and
identify whether it is normal SSL inspection with an untrusted client CA, an
upstream certificate validation problem, or a web-filter replacement/block page.
Please review the applied inspection profile, trusted CA configuration and domain
category/action. Do not distribute an untrusted-server CA as a trusted client CA.

Public report: https://www.ssllabs.com/ssltest/analyze.html?d=voicepulse.us

No network configuration was changed by the app developer. Once IT confirms the
approved fix, repeat the browser check without exceptions and verify the account
flow only when the TLS connection is trusted.
