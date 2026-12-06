# Civic data benchmark and release evidence

The [system plan](voice-pulse-system-plan.md) defines the release targets and milestone order. This runbook defines what to record when comparing tools and monitoring the pilot.

**Active work is P0 only**, following the owner's instruction to finish one milestone before starting another. Existing later-milestone deployments and observations are historical progress, not authorization to alternate between unfinished milestones. The local AI diagnostic/prompt changes remain undeployed while P0 is active.

## Frozen benchmark v1

The [source registry](../voice-pulse/benchmark/sources.json) records ten official endpoints, their intended cadence and record-path candidates. The two county sources use feed metadata and the eight state sources use index metadata. The original endpoints returned HTTP 200 on December 4, 2026. The Senate entry now points to the Daily Actions index, verified separately through the publisher's public records. To enable the state adapters, record the publisher's crawl and storage rules, the paths tested, the check date, and the responsible reviewer. Publisher bodies and model use are disabled in this registry.

The [case file](../voice-pulse/benchmark/cases.json) contains 20 official-source reference cases and 40 controlled regression cases. Missouri DNR and the Secretary of State are publisher-wide holdouts. Official-reference labels identify the original source and a section, index entry, or feed record. They contain normalized facts rather than downloaded publisher bodies. Treat a changed official document as benchmark drift and record a new benchmark version before resuming comparisons.

The controlled cases model inputs and expected decisions for feeds, ordinary pages, JavaScript rendering, PDF text, scans, and policy failures. Materialize them with Python, ReportLab, and Pillow. The scan fixtures contain images without a text layer. For policy tests, use the generated manifest to serve the specified HTTP denial or inject the matching crawl policy. Keep controlled cases out of official-source recall and tool-selection counts.

From the app directory:

```powershell
npm run benchmark:civic
$p0Run = '.wrangler/p0-browser-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
& .\.wrangler\p0-crawler313\Scripts\python.exe benchmark/materialize.py "$p0Run/fixtures"
npm run benchmark:civic -- path/to/adapter-results.json
```

For the local JavaScript comparison, use the isolated Windows Python 3.13 crawler environment described below. With Chrome installed, run `& .\.wrangler\p0-crawler313\Scripts\python.exe benchmark/check-browser.py "$p0Run/fixtures" --channel chrome`. Set `CRAWL4_AI_BASE_DIRECTORY` to the resolved run directory before invocation to keep import-time crawler caches local. Score the two JSON outputs in `$p0Run` with the same benchmark command. This trial opens generated fixture files. Use a new empty run directory each time; fixture generation and result export reject overwriting previous runs.

The second command accepts one JSON object with `digest`, `adapter`, and `results`. Each result uses `id`, `outcome`, `fields`, `elapsedMs`, `traceVerified`, and optional `reviewSeconds`. Valid outcomes are `review`, `skip`, `follow-up`, `denied`, `error`, and `timeout`. A missing case stays in its denominator. Set `traceVerified` only after independently checking the captured source version and exact page or text location. Include acquisition time and human review time from the same case IDs when comparing tools.

Freeze the same versions and use the same allowed document representations for each adapter. Start with direct intake, render only pages that require it, and use identical extracted text for the plain schema and LangExtract trials. Record response hashes when source policy permits, model and library versions, failure reason, and tool usage. Keep result files with the pilot evidence. Report paired reviewer medians on cases for which both options returned equally accurate evidence. The ten-case minimum applies to the relevant official subset for each tool decision.

```powershell
npm run benchmark:civic -- --compare acquisition direct-results.json crawl4ai-results.json
npm run benchmark:civic -- --compare extraction schema-results.json langextract-results.json
```

The comparison uses verified official holdout cases expected to yield a reviewable record. Acquisition uses JavaScript records. Extraction uses PDFs and scans. The report counts attempted cases and verified results, lists any records the candidate lost, and calculates review time only on pairs with exact evidence from both tools. Require the same source snapshots and timed review protocol for both runs. The original holdout has zero eligible JavaScript records and one eligible PDF.

Every official pair must now provide `sourceHash`, the lowercase SHA-256 digest of the original source bytes captured once and replayed to both adapters. Two independent fetches of the same URL are not proof of an identical snapshot. Extraction pairs must also provide the same `inputHash`, computed over the exact UTF-8 cleaned text given to each extractor. Acquisition output hashes may differ because rendering changes the representation. Missing or mismatched digests produce an explicit excluded-pair reason and cannot satisfy adoption, even if fields and reported review times match. Keep actual source captures private/local where retention is permitted; a digest does not establish permission.

Record active reviewer seconds independently of acquisition/model elapsed time, under the same timed review protocol for both adapters. Do not substitute model latency or an agent's estimated reading time for a measured review session. Three focused comparison tests passed, including rejection of missing, malformed and mismatched source digests and different extraction inputs.

### P0 re-entry audit, December 6, 2026

The current files validate as 60 core cases (20 official references and 40 controlled regressions), ten source endpoints and two reserved publishers. The ten supplemental documents bring the selection to 70 cases, with eleven eligible held-out extraction records and zero eligible held-out JavaScript records. These are corpus counts, not completed trial results. The current core byte digest is `e7ed4f19e15431bc8ff0430dac44fdd4445d444f7e9384446313e4c972abdbd4`; with supplemental documents it is `8b1db6aadaa6027cf29ba813d10d26cfae59755bec3d9ea57fe07920d8a0c507`.

Historical artifacts have different digests and lack the new source-snapshot evidence. Keep them attached to their original inputs; do not relabel them as current paired runs. The historical digest values below describe their original observations, not the current files. P0 remains incomplete, and neither optional tool has earned adoption. The next work is to resolve corpus provenance, capture permitted official inputs, execute qualifying paired comparisons and collect timed reviews. See the [P0 audit](evidence/p0-audit-2026-12-06.json).

### Frozen corpus provenance, December 6, 2026

The registry mismatch is now reproduced exactly: removing only the `/default.aspx` path from the current source registry, while keeping the current case bytes unchanged, yields the previously recorded `83008e4a5c69e04871cccfde7726d90959cb6965733bf04fab10ae2662b4831d` digest. This establishes that particular transition; it does not reconstruct the earliest `811debd...` inputs or validate old trial measurements. No historical result was relabeled. [Reconstruction evidence](evidence/p0-provenance-2026-12-06.json)

The current inputs are pinned in [p0-manifest.json](../voice-pulse/benchmark/p0-manifest.json), with exact copies under `benchmark/archive/p0-2026-12-06/`. The Node benchmark loader checks every current and archived file against that manifest before scoring. The Python browser and fixture commands call a matching manifest checker before running. Git attributes preserve the pinned JSON bytes across Windows checkouts. Any intentional corpus change needs a new named snapshot and manifest; do not edit archived inputs or reuse old result labels.

Five focused provenance/comparison tests, Node validation of all 70 cases, lint and whitespace checks passed. Python execution remains unverified in this shell: only the Windows application alias was discoverable, and no working interpreter was found at the checked standard locations. The next P0 step is to restore a working isolated Python runtime, verify the Python-side checker, and capture permitted official inputs for paired trials. This is not an adoption decision and no later milestone was changed.

### Verified Python runtime, December 6, 2026

The existing per-user Python launcher located Python 3.13.14. The cached extractor folder reported package metadata but failed at import because its native Pydantic dependency was incompatible. That folder was preserved. A fresh isolated environment now exists at `.wrangler/p0-python313`, installed from the existing `extractor/requirements.txt` with `--require-hashes --only-binary=:all:`. It contains LangExtract 1.7.2, httpx 0.28.1, Pydantic 2.14.4 and pydantic-core 2.50.5. This is the local benchmark runtime; the Python 3.11 container target was not changed.

The Python provenance checker returned the same pinned digests as Node. Both provenance tests passed, including rejection of current and archived input drift. Both existing LangExtract tests passed: Unicode evidence offsets and a single-request mocked Cloudflare-compatible response. `pip check` reported no broken requirements, and syntax checks passed for both provenance files, the fixture materializer and the browser trial. No model call, API token entry or app deployment was involved. This verifies the extractor environment, not the Crawl4AI/Pillow/ReportLab dependencies or real model extraction quality. [Runtime evidence](evidence/p0-python-runtime-2026-12-06.json)

Run from the app directory in the normal project environment:

```powershell
& .\.wrangler\p0-python313\Scripts\python.exe -m unittest discover -s benchmark -p test_provenance.py -v
& .\.wrangler\p0-python313\Scripts\python.exe -m unittest discover -s extractor -p test_server.py -v
& .\.wrangler\p0-python313\Scripts\python.exe -m pip check
```

Next complete P0's permitted source captures and qualifying paired measurements. Keep measured review time distinct from model latency and do not count mocked extraction as a live tool-selection result.

### Official document preflight, December 6, 2026

The metadata-only preflight completed all eleven frozen PDF URLs: all returned HTTP 200 with PDF content types, and their paths were allowed by the two publishers' current crawl rules. Requests were paced at least ten seconds apart per publisher, with no automatic redirects. No PDF body was fetched, retained or sent to AI. This establishes availability only; it supplies neither source-byte hashes nor extraction accuracy or review times. The script passed Python syntax and whitespace checks. [Source assessment](p0-document-source-assessment-2026-12-06.md) · [Raw metadata](evidence/p0-document-access-2026-12-06.json)

Inspected publisher footers and privacy policies did not establish a general retention/model-use license. This is unresolved public/model use scope, not an assertion that private research is forbidden. Subsequent assessment distinguishes the owner-authorized private P0 capture from public feed reuse; see the scoped correction below. The owner has been asked for any additional applicable terms and for the reviewer who will perform timed comparisons. P0 remains incomplete while the qualifying paired trials and measured reviews are outstanding.

### Private captures and candidate screening, December 6, 2026

All eleven official PDFs now have private, git-ignored source snapshots with capture times and SHA-256 hashes. Independent rehashing confirmed every saved file and recorded size. Three capture tests passed, covering denial and size/format safeguards as well as exact saved bytes. Only the metadata manifest is saved with repository evidence. Public reuse and remote AI processing are still disabled, source-registry flags are unchanged, and no label verification, extraction result or review time was inferred from a successful download. [Scope assessment and correction](p0-document-source-assessment-2026-12-06.md) · [Capture manifest](evidence/p0-document-capture-manifest-2026-12-06.json)

Four further official JavaScript candidates were screened. Two SOS pages expose search forms rather than individually labeled records; the DNR-linked solid-waste map's metadata request was denied; the E-Start introduction points to a separate application and terms that were not entered. None was counted as an eligible benchmark case, and the frozen corpus was not changed. [Candidate findings](evidence/p0-javascript-candidates-2026-12-06.json)

### Additional document holdout

The [document holdout](../voice-pulse/benchmark/document-holdout.json) adds ten source-verified PDFs from the same two reserved publishers. The cases cover meeting decisions, distinctions between a hearing and a vote, document dates that differ from filenames, rulemaking notices, and dates with different roles. Each case records the official PDF link, a page or section, and normalized expected facts. The benchmark keeps publisher text out of the repository.

```powershell
node scripts/benchmark-civic.mjs --documents
node scripts/benchmark-civic.mjs --documents --compare extraction schema-results.json langextract-results.json
```

The original document selection was recorded with digest `cd3e7263c98d63725cb6de1bc7d51ec6b1ffb0bc100a9fa3b150719651c81bd3`. Current runs must use the digest verified by the pinned manifest and printed by the command above, currently `8b1db6aadaa6027cf29ba813d10d26cfae59755bec3d9ea57fe07920d8a0c507`. The selection contains eleven eligible document cases, including one from the core benchmark. Before running either extractor, record permission for the document representation and model use, confirm the source version, and give the two tools the same text. The source checks establish benchmark labels. Adoption still requires paired results and independently timed reviews. The JavaScript holdout gap remains open.

### December 4 baseline

| Trial | Result | Scope |
| --- | --- | --- |
| Direct county RSS metadata | 4 of 4 canonical records recovered | Both official RSS feeds. Known publication dates matched. Editorial ranking needs its own review. |
| Plain HTML versus Crawl4AI 0.9.6 | 0 of 10 versus 10 of 10 usable JavaScript cases | Generated fixture files. Crawl4AI recovered 30 of 30 labeled fields. Warm local p95 was 432.4 ms for ten calls, excluding browser startup. |
| LangExtract 1.7.2 contract | 2 of 2 tests passed | Mocked model response and exact Unicode evidence offsets. Model quality, reviewer time, and live provider behavior await separate trials. |
| Direct official index acquisition | 7 of 7 known example links recovered | Local Cloudflare parser against live HTML on December 5. Candidates recovered by index were DESE board 29, DESE finance 2, DNR notices 19, DNR calendar 9, Mental Health Commission 213, DED broadband 5, Missouri Register 22. These are discovery counts and include older records. |

These results used digest `811debd9c327b14e05cd49f17b218227e772d54df12aced62eee4d0c935b492d`. The revised source registry produces digest `83008e4a5c69e04871cccfde7726d90959cb6965733bf04fab10ae2662b4831d` with the same 60 cases. The previous results support regression and feasibility. The official holdout currently has seven records, so the tool-selection gate remains open.

### Pinned controlled browser trial, December 6, 2026

A separate `.wrangler/p0-crawler313` environment now has 98 hash-pinned Windows Python 3.13 wheel packages. The [crawler lock](../voice-pulse/benchmark/requirements-crawler-win-py313.txt) records Crawl4AI 0.9.6, Pillow 13.0.0, ReportLab 5.1.3 and Playwright 1.65.3 with all resolved dependencies. This lock targets Windows CPython 3.13; it is not the Python-container lock. The verified extractor environment was not modified. Installation used `--require-hashes --only-binary=:all:`, and `pip check` passed.

The materializer produced forty fresh controlled fixtures under `.wrangler/p0-browser-trial-2026-12-06/fixtures`. Its manifest binds every file to the frozen corpus digest and actual file hash. Before browser launch, the trial verifies the ten JavaScript files against both their hashes and HTML regenerated from the frozen case inputs. Changed content cannot be accepted by changing only its manifest hash. Duplicate/missing cases, unsafe paths and changed corpus labels are rejected; previous run files are preserved. Three Python integrity tests, syntax checks and whitespace checks passed.

Using Chrome 158.0.8127.108, the direct HTML path recovered **0/10** JavaScript notices and **0/30** expected fields; Crawl4AI recovered **10/10** notices and **30/30** expected fields. Both adapters received identical verified HTML for each case. Warm p95 per-case parsing/assessment time was **0.7 ms** for direct HTML and **303.4 ms** for rendering plus assessment. Browser startup and fixture verification were outside those measurements. These local timings are not network latency or measured reviewer time. [Exact runs, hashes, scores and versions](evidence/p0-controlled-browser-trial-2026-12-06.json)

The official acquisition comparison still has **zero eligible held-out JavaScript cases** and reports `meetsToolThreshold: false`. Controlled success does not establish official-site recall or satisfy adoption. No publisher document was fetched, no model call was made and no independent review time was collected. Source-use and reviewer questions remain pending; P0 remains incomplete.

To reproduce with a working Python launcher and the existing project-local environment:

```powershell
& .\.wrangler\p0-crawler313\Scripts\python.exe -m pip install --require-hashes --only-binary=:all: -r benchmark/requirements-crawler-win-py313.txt
$p0Run = '.wrangler/p0-browser-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
& .\.wrangler\p0-crawler313\Scripts\python.exe benchmark/materialize.py "$p0Run/fixtures"
$env:CRAWL4_AI_BASE_DIRECTORY = (Resolve-Path $p0Run).Path
& .\.wrangler\p0-crawler313\Scripts\python.exe benchmark/check-browser.py "$p0Run/fixtures" --channel chrome
node scripts/benchmark-civic.mjs "$p0Run/crawl4ai-local-civic-results.json"
```

## How to measure the live gates

| Measure | Record and calculation |
| --- | --- |
| News freshness and relevance | Log official published time with its precision, first independently observed available time, queued time, and candidate disposition. Match official changes and queue records by stable record ID and version. Divide on-time changes by all eligible reference changes. A miss is late. Score relevance against staged candidates, marking duplicates and unrelated items as incorrect. |
| Issue guide freshness | Save the issue ID, claim ID, source version, material change type, detected time, review-queue time, and reviewer verification time. Count actionable claims with official evidence verified in the last 90 days. Track deadline, rule, responsible body, and link changes. Keep seeded and natural observations separate. |
| Review throughput | Save queue time, accumulated active review seconds, decision time, and revision. Compute the median of active time and the share decided by the end of the next weekday in America/Chicago. Publish raw sample counts with both figures. |
| Release availability | Run external probes every 15 minutes for 14 days on the public feed and story and guide detail endpoints. Record status, elapsed milliseconds, and visible revision. For a correction, measure approval to the first probe reading the new revision. Run the provisioned correction check every 30 seconds until verified. Check known drafts separately and track any exposure as a release failure. |
| AI quality and usage | Record passing cases by feature, evidence validity, fallback behavior, latency, and allowance use. Keep synthetic or consented evaluation questions separate from aggregate production counters. Record per-service usage and expenditures and compare against the free-tier gates. |

## Milestone log

| Milestone | Status | Evidence and next unchecked task |
| --- | --- | --- |
| P0 | Active; incomplete | Corpus provenance and both isolated Python runtimes are verified. The controlled browser trial recovered 0/10 notices directly versus 10/10 and all 30 expected fields with Crawl4AI. Eleven private PDF snapshots are now captured and independently rehashed; three capture integrity/denial tests passed. Public reuse and remote model use remain disabled. Four new JavaScript candidates supplied no qualifying records. Next: verify captured pages against frozen labels, prepare identical extractor inputs, complete qualifying paired trials and timed reviews. The reviewer question and official JavaScript holdout gap remain; no adoption pass is claimed. No later milestone work until P0 is complete. [Capture evidence](evidence/p0-document-capture-manifest-2026-12-06.json) · [Source assessment](p0-document-source-assessment-2026-12-06.md) |
| P1 | In progress | Local news tests cover approved backfill, correction, replay, withdrawal, dead-letter recovery, and the isolated public read path. Wrangler applied both database schemas and imported 100 issue baselines and 100 publication jobs. In a two-Worker local run, anonymous and pilot tester publication requests were denied and the reviewer projected all 100 existing issue IDs. Desktop and phone-sized web checks passed for the shared Issues catalog, existing search, guest save and reopen, outage and empty responses, and retaining draft edits during refresh. The local Workers also passed Issue claim review, same-origin enforcement, and private-to-public publication. Cloudflare staging parity and hosted Access checks remain open. |
| P2 | In progress | Hosted collection verified December 6: all 16 scheduled slots in the first four hours passed all three public API routes (48/48 route checks). The 12:00 UTC intake cycle subsequently succeeded for all ten sources. DESE board, DESE finance and DED broadband recorded initial baselines of 29, 2 and 5 records; Missouri Register has 22. These establish intake operation, not independent freshness, relevance or reviewer turnaround. Next: collect the independent 30-item, 14-day cohort and reviewer decisions. [Complete-source intake evidence](evidence/staging-twelve-hour-intake-2026-12-06.json) |
| P3 | In progress | All ten pilot guides contain one reviewed starter claim (revisions 106–115); exact approvals and all ten hosted watch baselines are verified. The cache update is now deployed to staging with its own static assets. Six cache tests and local API-outage/recovery checks passed. Hosted checks confirmed the corrected bundle, approved guide API, anonymous review denial, a guest save surviving refresh/new tab, and a 390-pixel layout without overflow. This does not prove offline cold launch or guide completeness. Next: assess actionable coverage, collect independent material changes and decisions, and finish broader bookmark/cross-link/draft/offline acceptance. [Claim evidence](evidence/pilot-claim-audit-2026-12-06.json) · [Watch activation](issue-source-watch-activation-2026-12-06.md) · [Hosted cache verification](issue-cache-outage-verification-2026-12-06.md) |
| P4 | In progress; first live batch failed provisional quality review | The protected Helper loads approved context through its existing model/quota. Evaluation v2 covers 40 answerable prompts plus 12 guardrails. Authenticated disabled-AI preflight passed; one paced eight-case hosted batch completed without retries. Provisional review found three correct answers, two blocked citation failures and three unsupported-detail failures. Automatic reports for both blocked responses were verified in D1. Post-run usage was 45/50 tester calls and 2,973/8,000 shared neurons. Evaluation AI was disabled again. Next: distinguish citation-validation reasons, correct summary/draft faithfulness, then evaluate a revised implementation. Full cohort, guardrails, human confirmation and quality gate remain pending. [First live batch and artifacts](ai-live-batch-1-2026-12-06.md) · [Evaluation runbook](voice-pulse-ai-evaluation.md) |
| P5 | Pending | Expand sources in batches after the preceding gates are recorded. |

Record the named owners, commit, observation window, result file, and next unchecked task with each trial. Mark a release gate passed only after its evidence is available.

### Hosted baseline on December 5, 2026

| Deployment | Anonymous browser evidence |
| --- | --- |
| Cloudflare production | The News API returned five articles with a feed update timestamp of `2026-12-05T05:05:54.208Z`. The Route 47 story deep link opened and displayed the publisher and event date at desktop and phone width. The `/api/issues` and `/api/review/news` paths returned `Route not found`. [Public News API](https://voicepulse.us/api/news) |
| Legacy Vercel demo | The public landing page and the Advanced Coursework Access issue detail opened. A new test bookmark persisted after reload and was then removed. The issue route was also readable at phone width. Vercel reported the production alias as ready. [Legacy demo](https://cac-26-27.vercel.app/) |
| Hosted Vercel preview | The newest preview reported by Vercel was ready at commit `0175e7110251bde4c55e677dbfe43dca706a7cd3`. This places it before the local pipeline changes. [Preview deployment](https://vercel.com/venadiunns-projects/cac-26-27/BsZKXgFYuLCzEgkY8jb5qwjruSDi) |

These observations establish the public baseline. Compare the staged projection against this baseline and recheck the live feed immediately before cutover.

### Hosted staging baseline on December 5, 2026

The staging editorial database has migrations `0001` through `0010`, 100 imported issue guides, and the five production stories with their original approval states. The separate approved database has its public schema. The staging publisher projected all 105 baseline jobs with zero failures. The reviewer is available at [staging review](https://review-staging.voicepulse.us/review) behind an owner-only Access policy. The public read path is [staging](https://staging.voicepulse.us). Both Workers disable workers.dev access.

The hosted review screen loaded the school-funding guide and its prepared draft. Its **Publish approved changes** control invoked the protected publication endpoint successfully. The publisher also has a two-minute cron schedule, and the staging ingestion queue has a consumer with three retries and its own dead-letter queue. Source collection remains disabled and all ten issue watches remain disabled pending source approvals.

Anonymous parity checks found the same five story payloads as production and resolved all 100 issue detail links. A synthetic pending story with ID `eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee` is reserved for a staging visibility check. It is outside the future live observation cohort. The run output is saved locally in `.wrangler/staging-parity-2026-12-05.json`. The tested revision is local work based on `0175e71`. Hosted correction and withdrawal timing, tester-role isolation, source approval, and the 14-day observation remain open.

### County feed collection started on December 5, 2026

The two county RSS sources are enabled in staging with a two-hour polling schedule and the existing queue retry policy. The county's RSS directory advertises both subscriptions. The current robots file permits the actual `VOICEPulseNews` application reader through the generic group and requires a ten-second delay. Named AI crawler groups are denied these endpoints. The recorded intake assessment permits only the supplied headline, canonical URL, and publication date. Article bodies, excerpts, browser rendering, and model processing remain disabled for these sources. The existing runtime checks robots before collection and enforces the greater of the configured and declared crawl delays. [County RSS directory](https://www.sccmo.org/rss.aspx) · [County crawl rules](https://www.sccmo.org/robots.txt) · [Copyright notice](https://www.sccmo.org/site/copyright)

An authenticated **Check feeds** action queued two jobs. Both jobs completed and produced four private candidates, three press releases and one development notice. These are the initial backfill and supply no evidence of detection latency for new changes. Keep them outside the future live freshness cohort. Independent publisher observations, relevance labels, and reviewer timings are still required. This trial uses the local release based on `0175e71` and was operated by the implementation agent under the project owner's staging authorization. The remaining eight News sources still await their intake assessments.

### Compare public cutover content

Use the public parity check after projecting the baseline into staging and again immediately before cutover. Supply the staging origin and any story IDs known to be pending, rejected, or withdrawn in the editorial database.

```powershell
npm run --silent check:civic-parity -- https://voicepulse.us https://your-staging-origin.example pending-story-id
```

The check compares approved story IDs and rendered API fields with the live baseline, opens each of the 100 existing issue IDs, and checks the supplied unpublished story IDs anonymously. If a feed returns 50 rows, switch to a complete editorial inventory before drawing a parity conclusion. Use a separate editorial database audit for private approval states and hosted reviewer access.

On the protected staging host, a reviewer can open `GET /api/review/publication-audit?kind=news` and repeat for `kind=issue`. Follow each page using the returned `next` as `after` and the same `watermark`. A clean run shows `missingPublicationJobs: 0` on the first page, no findings on any page, and `next: null` on the last page. Restart if a new editorial release changes the watermark. Run this after the staging publication queue has drained. The report flags untracked public rows, missing approved versions, stale projections, dead letters, and payload mismatches including stale withdrawal content. It returns record IDs and statuses without copying private content. Preserve the anonymous cutover results and the hosted reviewer access checks alongside this audit.

### State-source intake audit, December 5, 2026

The [recorded intake audit](evidence/state-source-intake-2026-12-05.json) contains direct endpoint status, robots hashes, response hashes, timestamps, and a separate retry for the four initial connection failures. Seven of the eight state indexes returned HTTP 200 HTML under the VOICEPulseNews crawl rules. Those seven are enabled in the editorial staging database for metadata polling only. DESE board records, DESE finance memos, and DED broadband run every twelve hours. DNR notices, DNR calendar, Mental Health Commission, and Senate daily actions run every two hours. Keep article bodies and PDFs out of model input and retained evidence under this intake decision. All candidates still require exact-version review.

The Missouri Register index timed out in both attempts, including a thirty-second retry, and remains disabled with a manual official-link fallback. Robots permission does not establish a content reuse license. Runtime fetching continues to enforce crawl rules and origin pacing. The first successful index scan establishes its baseline, so these activation checks do not count toward the independently observed freshness cohort. Initial baselines and subsequent hosted jobs remain to be inspected after their scheduled runs. Two county feeds plus these seven indexes bring configured staging coverage to nine of the ten planned sources. Source activation does not prove the fourteen-day freshness or relevance gates.

### Hosted intake and Officials follow-up, December 5, 2026

The 02:00 UTC staging jobs completed for DNR calendar, DNR notices, Mental Health Commission, and Senate daily actions. D1 recorded initial baselines of 9, 19, and 213 metadata records for the first three respectively. Senate completed without a baseline; completion alone does not prove its intake succeeded. Inspect the empty-result or policy-denial path before counting that source as covered. The three twelve-hour state indexes have not yet run. Initial baseline records are excluded from freshness success counts.

Officials now resolves list and detail through the same directory loader, including the configured live source. Empty live results stay empty. The new `/officials/:id` screen separates office responsibilities from the listed person, links the official House process source, and identifies entries without a verification date. Three focused tests and TypeScript passed. Lint reported no errors and six pre-existing unused roster-field warnings. The public export passed browser checks for search-to-detail navigation, direct refresh, an unknown ID, and a 390-pixel layout without horizontal overflow. This verifies the bundled roster flow; a live Supabase directory query and a current-officeholder audit remain unverified.

### Senate parser and intake outcomes, December 5, 2026

The missing Senate baseline was reproduced using the actual publisher index in the installed Cloudflare runtime. HTMLRewriter exposed literal `&amp;` separators in `href` values. Passing those directly to URL parsing changed parameter names and caused the strict Senate adapter to reject all four valid date links. The index parser now decodes named and numeric ampersand entities once, before the existing publisher URL and Senate session/date restrictions. A local runtime check extracted all four action-date links from the real page. Regression checks also reject duplicate session parameters and script URLs.

Staging migration `0011_news_intake_outcomes.sql` records successful checks, manual-review stops, retryable failures, reasons, and finish times. Historical rows remain `unknown`; their completed flag is not reinterpreted as evidence of success. The protected reviewer queue displays these outcomes and initial baseline counts. The sixteen-test intake/publication suite passed before the entity fix, and three targeted regression tests, TypeScript, lint, and the reviewer export passed after it.

Worker version `e7206687-bb08-44fb-8159-9fc2dd466d17` was deployed to the protected staging reviewer. The previously failed Senate window was retried after the fix. The hosted queue recorded `success` and a four-record baseline. Browser verification showed “Check succeeded” and “Baseline contains 4 records.” These are initial baseline links, not newly detected news events. The independent fourteen-day freshness/relevance cohort, the three twelve-hour source baselines, and the disabled Missouri Register source remain open.

### Public availability observation steps

Create a JSON config with `origin`, one stable approved `storyId`, one stable published `issueId`, and a UTC observation window using `from` and `until` on quarter-hour boundaries. From `voice-pulse`, run the probe once per scheduled quarter-hour from an external runner and append each result to a JSON Lines file.

```powershell
npm run --silent probe:civic -- .wrangler/availability-config.json >> .wrangler/availability.jsonl
npm run --silent score:civic-availability -- .wrangler/availability-config.json .wrangler/availability.jsonl
```

Each probe checks the feed, story detail, and issue detail as an anonymous visitor. A quarter-hour passes when all three routes return their expected JSON. Missing observations also count as failures. The scorer checks the 99.5% target over at least 14 days. Use separate evidence for the warm latency load test, draft isolation, and propagation time for approved corrections and withdrawals.

### Warm API latency

Use an isolated staging deployment, stable approved IDs, and two independently hosted runners with synchronized clocks. Give both runners the same config containing `origin`, `storyId`, `issueId`, a UTC `startAt` timestamp, and a `regions` array naming the two actual runner locations. Start both commands before that timestamp.

```sh
# Run once in each of the two regions, substituting its configured name.
npm run --silent check:civic-latency -- collect .wrangler/latency-config.json REGION > REGION.json
# Bring both result files together to score the run.
npm run --silent check:civic-latency -- score .wrangler/latency-config.json FIRST.json SECOND.json
```

After a preflight, each runner schedules ten requests per second for ten minutes and rotates between the News list, story detail, and issue detail. The second runner's schedule is offset by 50 ms. The result reports aggregate and regional p95, completed requests, and success rates. Errors count as slower than any successful request. A pass requires all 12,000 requests to be sent and aggregate p95 at or below 500 ms. Verify the recorded runner locations and staging revision before accepting a result.

### Measure correction and withdrawal propagation

On staging, configure `origin`, `kind` (`news` or `issue`), and the stable record `id`. Record the public baseline before making the editorial decision. Continue observations every 30 seconds through the expected change. Take another observation after the next publisher run to catch a stale replay.

```powershell
npm run --silent check:publication-lag -- observe .wrangler/publication-lag.json >> .wrangler/publication-lag.jsonl
npm run --silent check:publication-lag -- digest .wrangler/expected-approved-record.json
npm run --silent check:publication-lag -- score .wrangler/publication-lag.json .wrangler/publication-lag.jsonl
```

For scoring, fill in `approvedAt` from the editorial decision, `previousDigest` from the public baseline observation, and `expectedDigest` from the approved record itself. The expected record file contains the article or issue object without the response envelope. For a withdrawal, set `expectedDigest` to null. A test passes if the exact new record or the route-specific missing response is observed within five minutes, with no later observed reversion. An outage or a generic route error supplies no evidence of a withdrawal.

### Hosted availability collection, December 5, 2026

The protected staging reviewer Worker now runs `*/15 * * * *` against the anonymous HTTPS staging News list, one stable story, and one stable issue. Migration `0012_release_availability.sql` stores scheduled slots, actual start/finish times, and route results. The first observation for each slot is retained even when it fails. An interrupted collector leaves an incomplete row, and absent slots remain failures in the scorer. The collector skips a delayed invocation outside its assigned quarter-hour. Manual checks use a separate key and are excluded from the protected NDJSON export.

The shared probe implementation is used by the local CLI and hosted collector. Its initial hosted smoke check failed because this Worker's compatibility date did not enable `redirect: error`. It now uses `redirect: manual` and treats redirect responses as failures without following them. See the [Cloudflare Request compatibility documentation](https://developers.cloudflare.com/workers/runtime-apis/request/#redirect-handling). The original failed manual row remains in D1. A subsequent manual check at `2026-12-06T02:30:39.835Z` returned HTTP 200 with the expected JSON on all three routes. The reviewer screen displayed “3/3 routes passed.” Five availability/latency tests, TypeScript, lint, and the reviewer build passed. Worker version `d72fcdd7-8c0d-4bf3-a20a-c424d171c5fe` contains the corrected collector.

The [planned scoring configuration](evidence/staging-availability-config-2026-12-06.json) covers `2026-12-06T03:00:00.000Z` through `2026-12-20T03:00:00.000Z`, allowing schedule propagation before the window starts. No automatic Cron sample was observed during this implementation check. Verify the first scheduled row before claiming collection is operating. This Cloudflare-hosted monitor supplies one observation point and does not replace the two-region latency test or fresh-browser checks.

For future deployments, set `VOICE_PULSE_PROBE_ORIGIN`, `VOICE_PULSE_PROBE_STORY_ID`, and `VOICE_PULSE_PROBE_ISSUE_ID` before generating the review/pilot configuration. Omitting the origin disables collection. The protected review screen's **Check release API** button runs a manual smoke check. After the observation period, download the authenticated endpoint `/api/review/availability?from=2026-12-06T03%3A00%3A00.000Z&until=2026-12-20T03%3A00%3A00.000Z` as NDJSON, then score it with:

```powershell
npm run --silent score:civic-availability -- ../docs/evidence/staging-availability-config-2026-12-06.json .wrangler/staging-availability.jsonl
```

Use a past export range of at most 31 days. All expected slots count toward the result, including missing observations. Changes to the selected record IDs require a new scoring configuration and a separately identified measurement window.

### First scheduled collection verification, December 6, 2026

The implementation agent checked authoritative staging D1 records under the project owner's authorization. The completed window `2026-12-06T03:00:00.000Z` through `2026-12-06T07:00:00.000Z` contains 16 scheduled observations, zero missing slots and 48 successful HTTP 200 route checks. These are automatic Cron observations, not manual checks. The [raw export](evidence/staging-availability-first-four-hours-2026-12-06.jsonl) and [interim configuration](evidence/staging-availability-first-four-hours-config-2026-12-06.json) reproduce the result with `scripts/score-civic-availability.mjs`. The scorer correctly returns `meetsAvailabilityTarget: false`: four hours do not establish the required 14 days. Preserve the original full-period configuration and all failure/missing slots. No scoring window was restarted.

The [source intake snapshot](evidence/staging-intake-check-2026-12-06.json) records successful completion of the 06:00 UTC cycle for DNR calendar, DNR notices, Mental Health Commission, Senate Daily Actions and the two county feeds. All six selected no changed items in that cycle; this is not evidence of detection recall or meaningful-news relevance. DESE board, DESE finance and DED broadband still have no baseline; their 12-hour schedule must be checked at its first due cycle. The Missouri Register adapter has no baseline and remains disabled following the earlier failed checks. No source was enabled and no content was published by this verification.

Next unchecked work remains: complete the ten-source pilot coverage, collect independent eligible changes and reviewer decisions, and satisfy the full observation window and the separate two-region load test. Current monitoring results cannot release the public projection or satisfy the AI evaluation gate.

### Missouri Register recovery, December 6, 2026

The implementation agent rechecked the disabled source under the project owner's staging authorization. Direct fetching of the official index returned HTTP 200 in 392 ms. Its current robots rules returned 200 and allowed `VOICEPulseNews` on both the index and linked `/default.aspx?PageID=...` issue pages. The existing strict adapter, run in local workerd against the actual index, found 22 eligible past-dated editions, including December 1, 2026 Volume 51 Number 23, and excluded future-dated editions. The source registry now includes the observed `/default.aspx` detail path; no extraction permissions were expanded.

Only the staging source was enabled, with a dated metadata-only permission note and the existing ten-second publisher pacing. One manually submitted onboarding job for the current 06:00 UTC bucket completed in the hosted queue at `2026-12-06T07:11:07.612Z`. Its baseline contains 22 editions, and D1 contains zero staged articles from this source. The bucket label is a job key, not a claim that discovery occurred at 06:00 UTC. This initial baseline is excluded from freshness and new-news counts. No article body or PDF was fetched, retained or sent to a model, and nothing was published. See the [recovery evidence](evidence/register-intake-recovery-2026-12-06.json).

All ten planned source endpoints are enabled in staging; seven have demonstrated completed intake. DESE board, DESE finance and DED broadband still need first scheduled baselines. Later failures must remain visible as failures; this recovery does not retroactively alter the earlier timeout evidence or satisfy the independent News release gate.

Registry validation passed with ten endpoints and the unchanged 60 labeled cases. Adding the observed detail path changes the source-and-case digest to `e7ed4f19e15431bc8ff0430dac44fdd4445d444f7e9384446313e4c972abdbd4`. Keep older results attached to their original digest. This connectivity/onboarding check is not a new holdout accuracy score and supplies no evidence for adopting Crawl4AI or LangExtract.
