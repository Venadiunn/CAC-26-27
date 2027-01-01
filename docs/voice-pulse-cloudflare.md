# VOICE Pulse Cloudflare release

The [system plan](voice-pulse-system-plan.md) and [civic data benchmark](voice-pulse-civic-benchmark.md) track the next release's architecture and validation.

The public Worker serves Expo, the topic catalog, guest tools, and approved news. The protected pilot Worker owns the queue and review actions. Its interactive AI calls a private inference Worker through a service binding. The optional full-pilot target retains the Python extractor for authorized source-processing trials. Vercel previews use labeled fixtures.

## Local verification

From `voice-pulse` with Node 22.12 or later:

```powershell
npm ci
npm run typecheck
npm run lint
npm run validate:issues
npm run test:api
npm run build:public
npx wrangler d1 migrations apply voice-pulse-news --local
npx wrangler dev
```

For the fixture API, start `npm run dev:api` with `VOICE_PULSE_FIXTURE_API=true` and run Expo with `EXPO_PUBLIC_AI_MODE=fixture` in a second terminal. The same fixtures power the Vercel preview. Keep `EXPO_PUBLIC_AI_API_URL` for a native app or a local Metro API only. Hosted web uses the same origin.

For the Python checks, use Python 3.11, install `extractor/requirements.txt` with `pip install --require-hashes`, then run `python -m unittest discover -s extractor -p 'test_*.py'`. The requirements lock is generated with `uv pip compile --universal --python-version 3.11 --generate-hashes extractor/requirements.in -o extractor/requirements.txt`.

## Provisioning and first deploy

1. Use the team or school’s authorized Cloudflare account. Sign in via `npx wrangler login` and confirm the account with `npx wrangler whoami`. The full pilot requires approved Workers Paid billing for Containers. The review deployment uses Workers and Queues with the Free plan available. [Queues pricing](https://developers.cloudflare.com/queues/platform/pricing/)
2. Create the D1 database and queues in that account if they are missing. Keep the generated database ID. Both Workers use the same D1 database.

   ```powershell
   npx wrangler d1 create voice-pulse-news
   npx wrangler queues create voice-pulse-news-ingest
   npx wrangler queues create voice-pulse-news-dead-letter
   ```

3. Set `VOICE_PULSE_DB_ID` to the provisioned database ID. Generate the release configuration and apply the migrations.

   ```powershell
   node scripts/cloudflare-config.mjs public
   npx wrangler d1 migrations apply voice-pulse-news --remote --config wrangler.release.json
   ```

   Pushes to the release branch upload a candidate version. Keep traffic on the approved version until the new dashboard, navigation and Helper have passed phone and desktop review. Promote the reviewed version ID in Cloudflare Deployments. Record the previous version ID for rollback.

   | Public Worker setting | Value |
   | --- | --- |
   | Worker | `cac-26-27` |
   | Repository | `Venadiunn/CAC-26-27` |
   | Production branch | `cloudflare-news-pilot` |
   | Root directory | `voice-pulse` |
   | Build command | `npm ci --include=dev` |
   | Deploy command | `node scripts/cloudflare-config.mjs public && npm run build:public && npx --no-install wrangler versions upload --config wrangler.release.json --env="" --name cac-26-27 --keep-vars` |
   | Build variable `VOICE_PULSE_DB_ID` | UUID of the provisioned `voice-pulse-news` D1 database |
   | Build variable `SKIP_DEPENDENCY_INSTALL` | `1` |

   Set these under **Settings → Builds → Production** for `cac-26-27`. Keep the upload command in Cloudflare so even older commits cannot select a direct production deploy through the package deploy script. Public and pilot exports check the bundled screens with `scripts/check-web-redesign.mjs`. When changing screen copy, review the corresponding checks. The standalone Helper Worker requires a separate release from the same reviewed source. [Workers Builds configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) · [Workers Builds build image](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/)

4. Set up a Cloudflare Access application for `voice-pulse-pilot`. Limit it to the approved pilot participants and reviewers. In addition to the Access policy, the Worker checks the signed audience and limits review endpoints to the configured reviewer addresses. Supply these values when building the pilot:

   | Build variable | Value |
   | --- | --- |
   | `CLOUDFLARE_ACCOUNT_ID` | The team’s Cloudflare account ID |
   | `VOICE_PULSE_DB_ID` | The shared D1 database ID |
   | `VOICE_PULSE_ACCESS_ORIGIN` | The team’s HTTPS Cloudflare Access issuer |
   | `VOICE_PULSE_ACCESS_AUD` | The pilot application’s Access audience |
   | `VOICE_PULSE_REVIEWERS` | Comma-separated authorized reviewer sign-in emails |

   Run `npm run deploy:cloudflare:review` for manual Google discovery, feed checks, and editorial review. This target uses the same pilot hostname and Access audience as the full pilot. For the full pilot, run `npm run deploy:cloudflare:pilot` on a build host with Docker. You can also connect `voice-pulse-pilot` to Workers Builds with the same repository, root, dependency settings, and release branch as the public Worker. Add the pilot build variables and the deploy command for the desired target. Disable non-production builds. For the first deploy, leave the live inference and scheduled ingestion switches at their default. [Cloudflare Workers Builds for Containers](https://developers.cloudflare.com/containers/guides/deploy/#deploy-with-workers-builds) · [Configure Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)

5. For the free-tier interactive pilot, provision the approved-content D1 binding, deploy the private inference Worker, and use the access-protected free-pilot target. Keep `VOICE_PULSE_ENABLE_LIVE_AI` false during hosted checks. Reviewer-only **Test model** can verify a synthetic question while tester access is still disabled.

   ```powershell
   npm run deploy:cloudflare:inference
   npm run deploy:cloudflare:pilot-free
   ```

   The private inference Worker uses the account's Workers AI binding and has no public hostname or preview URL. The access-protected Worker forwards the authenticated tester's hashed identity. The inference Worker reads the approved database and reserves the model budget before each request. The reviewer-only `GET /api/review/ai-usage` returns UTC day, request count, and estimated reserved neurons. The budget alerts at an estimated 7,000 neurons and stops accepting requests that would exceed 8,000. The account dashboard provides actual totals across Workers. [Workers AI binding](https://developers.cloudflare.com/workers-ai/configuration/bindings/) · [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)

6. For the optional Python container trial, the authorized account owner can create a scoped Workers AI token with Workers AI Read and Edit and enter it at the interactive Wrangler prompt. The free interactive deployment has no token-entry step.

   ```powershell
   npx wrangler versions secret put WORKERS_AI_API_TOKEN --env pilot --config wrangler.release.json
   ```

   Wrangler creates a version with the pending secret. Deploy that version with `npx wrangler versions deploy --env pilot --config wrangler.release.json`. The dashboard Secret field is another supported entry point. Keep the token out of GitHub, Vercel, client config, local configuration files, and output. Restart the extractor on rotation by incrementing `VOICE_PULSE_EXTRACTOR_REVISION` before deploying the updated Worker. [Workers AI token scopes](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) · [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

## Find, audit, and publish Missouri stories

1. On the Access-protected site, open **News → Review incoming stories**. Choose a catalog topic, click **Open in Google**, then submit the original publisher link and headline. **Check feeds** queues the two official county feeds. Submissions and feed results stay private while awaiting review.
2. Open a candidate’s original page. Confirm the civic action, Missouri jurisdiction, responsible public body, and issue tags. Enter the publisher’s publication date and the event date separately when available. Check that reporting has a matching official record. Newsroom profiles such as NBC, BBC, and the Missouri Independent accept reviewer-submitted links. Keep identifying student details out of the feed.
3. Approve the specific version or reject it with a reason. Where several articles cover the same decision, publish one lead and add cross-coverage as supporting links. Open the public News tab to verify the approved record and its original link.

### Approved-only database for staging

Use a separate staging editorial database and a separate staging approved-content database. With both `VOICE_PULSE_DB_ID` and `VOICE_PULSE_PUBLISHED_DB_ID` set, the generated public configuration binds only `PUBLISHED_DB`. The protected pilot configuration binds both databases and runs publication every two minutes. Keep the production build variables as they are until the staging parity and cutover gates in the system plan pass.

Use the pilot configuration to apply the editorial migration and the approved-content migration to the respective staging databases. For local testing, append `--local` to the migration commands. Apply the approved-content migration before running the publisher.

```powershell
node scripts/cloudflare-config.mjs review
npx wrangler d1 migrations apply DB --env pilot --config wrangler.release.json --local
npx wrangler d1 migrations apply PUBLISHED_DB --env pilot --config wrangler.release.json --local
node scripts/prepare-issue-baselines.mjs > .wrangler/issue-baselines.sql
npx wrangler d1 execute DB --env pilot --config wrangler.release.json --local --file .wrangler/issue-baselines.sql
```

The import can be rerun safely. It preserves all existing issue IDs and removes the bundled verification date from the imported copies. Once projected, `GET /api/issues` supports `q` and `category` filters. `GET /api/issues/:id` returns the individual guide and its verification status. Every imported guide starts at `awaiting-review` with no claim-level verification.

The web and native app use `GET /api/issues?view=guides` to load a catalog snapshot and filter it on the device. Home, Issues, saved issue links, Companion, and Advocacy use the same snapshot. During a service outage, the app can use the last downloaded catalog. It can also use the bundled guides on first launch offline or on deployments that predate the API. A successful empty response is treated as an empty published catalog. Existing guest saves continue to use their issue IDs.

In the protected review build, open **News → Review incoming stories → Issue claim review**. Select an issue to propose adding, correcting, or removing a claim. Enter the official record URL and its page or section, and add a deadline for time-limited participation. The queue shows the previous claim and the proposed change. Open the official record, confirm the change, then approve or reject the proposal. A proposal based on an older edition must be checked against the current guide and submitted again. Approval records the reviewer and queues the exact guide revision. The public guide shows source check dates per claim. Participation links stop being actionable after the specified Missouri calendar date or after 90 days without verification. [Pilot claim drafts](voice-pulse-pilot-issue-claims.md)

Use `GET /api/review/issue-claim-audit` on the protected reviewer hostname to check the ten pilot guides in the approved database. The audit checks for an official source and page or section, an exact recorded reviewer approval, and a verification date within 90 days. Missing guides, guides with zero reviewed claims, and altered claims fail the check. The JSON identifies the public revisions and omits reviewer identities. Use the publication audit to check whether the latest approvals have reached the public database. A reviewer still needs to confirm that the source supports the claim and that the public guide has no unreviewed actionable statements.

An authorized reviewer can run one batch immediately with a same-origin `POST /api/review/publish`. A withdrawal uses `POST /api/review/news` with `action: "withdraw"`, the story ID, its current published version hash, and a short reason. The private database records that decision. The public database receives a tombstone so an older replay cannot restore the withdrawn story.

When a batch fails, the previous approved record remains available. After the initial attempt and three retries, the unpublished revision appears in the private `content_publication_jobs` table with a non-null `dead_lettered_at`. Inspect the failed revision and restore its dependency before clearing its `dead_lettered_at` and setting `failed_attempts` to zero. Set `VOICE_PULSE_PAUSE_PUBLICATION=true` in the protected Worker's build environment to pause the publication cron. The reviewer can still run a manual batch after recovery.

### Watch official sources for Issue changes

Apply the editorial migrations and import the issue baselines first. Register the ten starter watches in the editorial database. The seed is safe to rerun.

```powershell
node scripts/prepare-issue-source-watches.mjs > .wrangler/issue-source-watches.sql
npx wrangler d1 execute DB --env pilot --config wrangler.release.json --local --file .wrangler/issue-source-watches.sql
```

The seed leaves every watch in manual mode. In staging, record the publisher's crawl and data-use decision, choose the page's stable main-content selector, and confirm that it returns the intended section before setting the watch's `enabled` flag. Set `VOICE_PULSE_ENABLE_ISSUE_MONITOR=true` on the protected Worker to queue due checks. Priority sources are checked every 12 hours and other sources weekly. The existing six-hour scheduling pass picks up due sources. The fixture timing and live monitoring timing are tracked separately.

The monitor compares fingerprints of the normalized section text and link targets. A change, missing page, or restoration creates an alert under **Official source changes**. The system retains the fingerprints and timestamps. The reviewer opens the publisher's page and determines whether a claim needs updating. A blocked or unsupported page goes to the manual-check list. An alert can be closed after an approved claim decision or when the reviewer finds no claim change.

On the reviewer hostname, export open and resolved alerts from `GET /api/review/issue-source-shadow?from=<ISO-UTC>&until=<ISO-UTC>`. Use past, half-open time ranges of up to 31 days and split any range that exceeds 500 alerts. The export supplies the watch and guide IDs, source URL, fingerprints, review-queue time, and resolution. The queue time is recorded after the source check, so a delayed job does not receive credit for the scheduled time. Compare against an independently recorded publisher availability time, or the last confirmed unchanged observation when the publisher supplies no exact time. Count independently logged material changes with no matching alert as misses. Report seeded and live changes separately.

Use one ledger per run with `mode` (`fixture` or `live`), `from`, `until`, and `references`. Record every eligible material change before reconciling against the reviewer export. Include `referenceId`, `watchId`, `kind` (`content`, `missing`, or `restored`), `materialType` (`deadline`, `rule`, `responsible-body`, `official-link`, or `other`), `firstSeenAt`, `availableNoEarlierThan`, and `evidence` pointing to the dated publisher record or independent observation. Set `availableNoEarlierThan` to null if timing is uncertain. After verifying that an alert describes the same change, add `alertId` from the export or null if the change was missed. Never reuse an alert across references. All times use full UTC ISO timestamps with milliseconds.

```powershell
npm run --silent score:issue-shadow -- ledger.json alert-export.json
```

Use contiguous exports from the ledger start through at least 24 hours after its end. The scorer reports each late, missed, or uncertain record and keeps all of them in the denominator. The fixture check requires timely evidence for all four seeded change types. Record the fixture result alongside the live result when evaluating the Issues release. Source authority and verification dates for the actionable claims in the ten guides require their own editorial audit.

### Measure Civic News in staging

With `VOICE_PULSE_STAGING=true`, the generated Workers are named `voice-pulse-staging` and `voice-pulse-review-staging`, with separate ingestion and dead-letter queues. Provide the two staging D1 IDs and the existing production D1 ID as `VOICE_PULSE_PRODUCTION_DB_ID`. The config rejects staging bindings that reuse that production ID. Configure the staging reviewer hostname in Cloudflare Access before enabling intake. Set `VOICE_PULSE_ENABLE_INGESTION=true` to run the county feed adapters every two hours.

Migrations `0009_official_news_indexes.sql` and `0010_senate_daily_actions.sql` add eight metadata-only adapters. They cover the DESE board and school finance indexes, both DNR indexes, the Mental Health Commission meeting index, broadband notices from the Department of Economic Development, the Missouri Register, and Missouri Senate Daily Actions. Before enabling a source in the staging editorial database, record the metadata-only crawl decision in its `news_sources.permission_note`. The first successful observation establishes a baseline. Later changes to a listed title or link appear in the private News review queue. For a source already in the initial baseline, submit important existing items through manual review. A changed document at an unchanged link needs a separate content check.

The Senate adapter checks the configured first regular session's Daily Actions index every two hours. Each newly listed date creates one review candidate linked to the official action record and the legislative bill tracking guide. The date is the action date. Publication time remains unknown unless separately verified. Record the rollover to a new official session URL as a source change and confirm the new baseline. Reviewers manually check revisions to bill actions when the date link stays the same. [Missouri Senate legislative information](https://www.senate.mo.gov/Billtracking/LegislativeInformation/) · [Daily Actions index](https://www.senate.mo.gov/BillTracking/Actions/DailyActions?session=R&year=2027)

The shadow export records when a version first reached review after the migration. Older versions are outside the measurement window. An authorized reviewer can export recent versions with `GET /api/review/news-shadow?from=<ISO-UTC>&until=<ISO-UTC>`. Export contiguous, non-overlapping ranges starting at the observation start and extending six hours after the observation end. Export after review deadlines have passed so the snapshots include the final decisions. If a range contains more than 500 rows, divide it into smaller ranges.

Build the independent ledger from publisher checks and an editorial audit. Put the following fields in its JSON object.

| Field | Contents |
| --- | --- |
| `mode`, `from`, `until` | Use `live` for observed data or `fixture` for simulations. Supply full ISO UTC timestamps. |
| `sources` | One `{sourceId, from, until, evidence}` per source with the independent observation log reference. |
| `references` | One `{sourceId, referenceId, url, title, firstSeenAt, availableNoEarlierThan}` per distinct eligible version. Include `publishedAt` when it distinguishes revisions. Use an exact known publication time or the last confirmed time the record was absent for the availability bound. Use null when timing is uncertain. |
| `audits` | One `{url, versionHash, relevant, activeSeconds}` per queued version. Label duplicates and out-of-scope candidates as irrelevant. Record actual active seconds separately from time in the queue. Use null if timing was unavailable. |

Run `npm run score:news-shadow -- ledger.json export.json`. The report counts missed notices and uncertain timing in the freshness denominator. It checks turnaround against Missouri calendar days and requires at least 30 timed reviews. A passing shadow report is one cutover requirement. The system plan also calls for publication-lag, outage, reliability, latency, and cost checks. [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)

### Optional scheduled search

The authorized account owner selects a Brave Search plan whose terms support the use, then enters `BRAVE_SEARCH_API_KEY` at the private Wrangler prompt or in the pilot Worker's dashboard Secret field. Set `VOICE_PULSE_ENABLE_DISCOVERY=true` in the pilot build environment and deploy the review or full-pilot target with that secret present. The search key is separate from the shared Workers AI token. [Brave Search API](https://api-dashboard.search.brave.com/api-reference/web/search/get) · [Brave Search terms](https://api-dashboard.search.brave.com/documentation/resources/terms-of-service)

```powershell
npx wrangler versions secret put BRAVE_SEARCH_API_KEY --env pilot --config wrangler.release.json
npx wrangler versions deploy --env pilot --config wrangler.release.json
```

Use **Run today’s searches** once to check the pilot. The 13:00 UTC schedule rotates one Missouri topic per category, checks up to ten results per query, and adds up to two candidates per category to the review queue. Publisher HTML is fetched only for recorded, approved paths under current crawl rules. Candidate titles and dates come from publishers. Search snippets and the search response are transient. Use the audit queue to review relevance and the reported number of failed searches. Switch `VOICE_PULSE_ENABLE_DISCOVERY` back to `false` to pause scheduled discovery.

## Pilot and public checks

- Civic Helper at `voicepulse.us/helper` hands off to the Access-protected `helper.voicepulse.us/helper`. Keep `/helper` and `/helper/` in the public asset `run_worker_first` rules. The public screen also redirects on client-side navigation, because Expo tab navigation does not invoke the Worker. Preview builds keep their configured AI mode. The Helper remains invite-only, and a question without sufficient approved context returns an explicit evidence fallback.

OpenAI publishes gpt-oss-120b under Apache 2.0 and its gpt-oss usage policy. Review the Cloudflare account agreement and the school’s participation requirements before inviting students. The Workers AI data-usage documentation distinguishes standard inference from storage and retention exceptions. [Model card](https://openai.com/index/gpt-oss-model-card/) · [gpt-oss usage policy](https://github.com/openai/gpt-oss/blob/main/USAGE_POLICY) · [Cloudflare Developer Platform terms](https://www.cloudflare.com/service-specific-terms-developer-platform/) · [Workers AI data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/)

- Sign in as a reviewer and open **News → Review incoming stories → Test model**. The free-pilot target checks an interactive, source-backed synthetic answer. The optional container path checks a synthetic LangExtract excerpt and, if configured, the private inference binding separately. If the model rejects LangExtract's JSON response option, set `VOICE_PULSE_PROMPT_JSON=true`, increment `VOICE_PULSE_EXTRACTOR_REVISION`, and repeat.
- Open **Check feeds**, let the queue process, then refresh the review list. The county feeds stay link-only under current source policy. Open the publisher page before approving a specific version. Check that the public page only shows approved versions. Keep private student information out of the review queue and out of model input.
- After review and privacy checks, enable `VOICE_PULSE_ENABLE_INGESTION=true` for the two-hour news cron. Enable `VOICE_PULSE_ENABLE_LIVE_AI=true` after the live model, age-appropriate safeguards, and pilot Access policy pass testing. Leave `VOICE_PULSE_ENABLE_EXTRACTION` off until a source permits AI processing and retention. During a feed outage, returning visitors can read the last approved feed loaded in their browser.
- To add an extraction source, verify its terms and robots rules and record its approval in `news_sources.permission_note`. Use its exact HTTPS origin and an allowed article path. Set `usage_mode=extract` and use `fetch_mode=browser` only if an approved path needs JavaScript. Validate one item on that path before broader collection. County sources are excluded from model input in code.
- Test a fresh desktop and phone browser. Confirm deep links, saved stories, and guest drafts work, and unauthorized sessions cannot fetch pilot AI, staff review, or unpublished news. Public and Vercel guest saves are scoped to their own origins. Make the verified Cloudflare URL the shared public link and keep the existing Vercel URL available for old saves.
- Check queue errors and the dead-letter queue after the first live runs. Review response reports through the private D1 database using `SELECT reason, count(*) FROM ai_reports GROUP BY reason`. Reports contain a response ID and reason. To pause the release, set the live and ingestion switches to false, and roll back the affected Worker version if necessary.
