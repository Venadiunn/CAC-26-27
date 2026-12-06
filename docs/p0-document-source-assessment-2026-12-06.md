# P0 official-document source assessment

All eleven frozen PDF URLs returned HTTP 200 and `application/pdf` to direct HEAD requests on December 6, 2026. The current DNR and Missouri Secretary of State crawl rules allowed their respective document paths for `VOICEPulseNews`. The preflight used a ten-second minimum interval between request starts to the same publisher, disabled automatic redirects, and fetched no document bodies. Response headers and request latency are recorded in the [metadata evidence](evidence/p0-document-access-2026-12-06.json).

This verifies current reachability, not a versioned source capture, document accuracy, extraction performance or reuse permission. ETags and Last-Modified headers are metadata, not substitutes for source-byte hashes. No `sourceHash` was invented from a URL or response header. No PDF was retained or sent to a model.

## Policies inspected

| Publisher | Evidence inspected | Finding for this benchmark |
| --- | --- | --- |
| Missouri DNR | [Current crawl rules](https://dnr.mo.gov/robots.txt), [official homepage/footer](https://dnr.mo.gov/), and the linked [Missouri privacy policy](https://mo.gov/privacy-policy) | Crawl rules allow the frozen `/sites/dnr/files/…` paths. The inspected footer addresses external links and automated translation, and the linked privacy policy addresses browsing, downloads and visitor information. These checks did not establish a document-retention or model-processing permission basis. |
| Missouri Secretary of State | [Current crawl rules](https://www.sos.mo.gov/robots.txt), [Missouri Register index](https://www.sos.mo.gov/adrules/moreg/moreg), and its [Internet Privacy Policy](https://www.sos.mo.gov/ipolicy) | Crawl rules allow the frozen `/CMSImages/AdRules/…` paths. The inspected policy describes visitor information, downloads, cookies and disclosure. These checks did not establish a document-retention or model-processing permission basis. |

The source-use status is **unresolved**, not a finding that the publishers prohibit the benchmark. Under the accepted plan's link-only default, model use and PDF-body retention remain disabled until an applicable permission basis is recorded. A privacy policy, public availability or a robots allowance alone was not treated as a reuse license. The scoped copyright statements found for other SOS collections were not extended to unrelated Register or rulemaking-manual documents.

## Remaining P0 dependencies

The project owner was asked whether an existing reuse policy or written permission covers these documents. The owner was also asked who will carry out the timed blind review. No publisher was contacted, and no permission was assumed from a missing answer. Once permitted captures and paired outputs are ready, collect real active review times under the same protocol for both extractors. Model latency and estimated reading time do not measure that requirement.

Neither Crawl4AI nor LangExtract has passed its adoption gate. P0 remains the only active milestone. The source-access script passed Python syntax and whitespace checks; its live metadata-only run completed all eleven requests. No app deployment or later-milestone change was made.

## Scope correction and private captures

The earlier wording made an existing written publisher permission sound like a universal prerequisite for private benchmark downloads. The goal requires respecting restrictions and recording source-use decisions; it does not explicitly require written permission for every local research capture. The owner has already authorized the private P0 benchmark. No restrictive download terms were identified in the scoped checks above. The permission question remains useful if the owner has additional terms or an existing agreement, but a missing reply was not treated as either a grant or a prohibition.

Under that narrower scope, all eleven PDFs were downloaded into the git-ignored `.wrangler/p0-document-captures-2026-12-06/` research directory, after fresh crawl checks and ten-second publisher pacing. Redirects were disabled; responses required a PDF content type and header and were limited to 32 MiB each. Each saved file was independently rehashed and matched its recorded size and SHA-256. Three local capture tests passed, covering exact bytes, denied crawl rules, redirects, invalid/empty responses and size limits. The [capture manifest](evidence/p0-document-capture-manifest-2026-12-06.json) contains metadata only; publisher bodies were not copied into the repository evidence.

These are private source snapshots, not a general reuse license or approval to publish their text. Automatic source-registry retention and model-use flags remain unchanged. Remote model use and public reuse remain disabled for these captures. The source labels have not yet been revalidated against the captured bytes, and no extraction comparison or timed review is claimed.
