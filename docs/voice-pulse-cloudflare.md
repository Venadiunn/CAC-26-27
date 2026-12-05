# VOICE Pulse Cloudflare release

The public Worker serves Expo, the topic catalog, guest tools, and approved news. The protected pilot Worker owns the queue and review actions. The full pilot also runs the Python extractor and interactive AI. Vercel previews use labeled fixtures and run without model credentials.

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

   Run `npm run deploy:cloudflare:public` for a terminal deploy. For a GitHub-connected deploy, use the Workers Builds settings below after applying the migrations once.

   | Public Worker setting | Value |
   | --- | --- |
   | Worker | `cac-26-27` |
   | Repository | `Venadiunn/CAC-26-27` |
   | Production branch | `cloudflare-news-pilot` |
   | Root directory | `voice-pulse` |
   | Build command | `npm ci --include=dev` |
   | Deploy command | `npm run deploy:cloudflare:public` |
   | Build variable `VOICE_PULSE_DB_ID` | UUID of the provisioned `voice-pulse-news` D1 database |
   | Build variable `SKIP_DEPENDENCY_INSTALL` | `1` |

   Set these under **Settings → Builds → Production** for the `cac-26-27` Worker, which owns the `voicepulse.us` domain. The `.nvmrc` in `voice-pulse` selects Node 22. The deploy script creates the release configuration and exports Expo to `dist` before running Wrangler. If the previous build ran from `main`, deploy the latest release-branch commit after saving the settings. [Workers Builds configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) · [Workers Builds build image](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/)

4. Set up a Cloudflare Access application for `voice-pulse-pilot`. Limit it to the approved pilot participants and reviewers. In addition to the Access policy, the Worker checks the signed audience and limits review endpoints to the configured reviewer addresses. Supply these values when building the pilot:

   | Build variable | Value |
   | --- | --- |
   | `CLOUDFLARE_ACCOUNT_ID` | The team’s Cloudflare account ID |
   | `VOICE_PULSE_DB_ID` | The shared D1 database ID |
   | `VOICE_PULSE_ACCESS_ORIGIN` | The team’s HTTPS Cloudflare Access issuer |
   | `VOICE_PULSE_ACCESS_AUD` | The pilot application’s Access audience |
   | `VOICE_PULSE_REVIEWERS` | Comma-separated authorized reviewer sign-in emails |

   Run `npm run deploy:cloudflare:review` for manual Google discovery, feed checks, and editorial review. This target uses the same pilot hostname and Access audience as the full pilot. For the full pilot, run `npm run deploy:cloudflare:pilot` on a build host with Docker. You can also connect `voice-pulse-pilot` to Workers Builds with the same repository, root, dependency settings, and release branch as the public Worker. Add the pilot build variables and the deploy command for the desired target. Disable non-production builds. For the first deploy, leave the live inference and scheduled ingestion switches at their default. [Cloudflare Workers Builds for Containers](https://developers.cloudflare.com/containers/guides/deploy/#deploy-with-workers-builds) · [Configure Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)

5. The authorized account owner creates a Workers AI token scoped to that account, with Workers AI Read and Edit, then pastes it at the interactive Wrangler prompt.

   ```powershell
   npx wrangler versions secret put WORKERS_AI_API_TOKEN --env pilot --config wrangler.release.json
   ```

   Wrangler creates a version with the pending secret. Deploy that version with `npx wrangler versions deploy --env pilot --config wrangler.release.json`. The dashboard Secret field is another supported entry point. Keep the token out of GitHub, Vercel, client config, local configuration files, and output. Restart the extractor on rotation by incrementing `VOICE_PULSE_EXTRACTOR_REVISION` before deploying the updated Worker. [Workers AI token scopes](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) · [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

## Find, audit, and publish Missouri stories

1. On the Access-protected site, open **News → Review incoming stories**. Choose a catalog topic, click **Open in Google**, then submit the original publisher link and headline. **Check feeds** queues the two official county feeds. Submissions and feed results stay private while awaiting review.
2. Open a candidate’s original page. Confirm the civic action, Missouri jurisdiction, responsible public body, and issue tags. Enter the publisher’s publication date and the event date separately when available. Check that reporting has a matching official record. Newsroom profiles such as NBC, BBC, and the Missouri Independent accept reviewer-submitted links. Keep identifying student details out of the feed.
3. Approve the specific version or reject it with a reason. Where several articles cover the same decision, publish one lead and add cross-coverage as supporting links. Open the public News tab to verify the approved record and its original link.

### Optional scheduled search

The authorized account owner selects a Brave Search plan whose terms support the use, then enters `BRAVE_SEARCH_API_KEY` at the private Wrangler prompt or in the pilot Worker's dashboard Secret field. Set `VOICE_PULSE_ENABLE_DISCOVERY=true` in the pilot build environment and deploy the review or full-pilot target with that secret present. The search key is separate from the shared Workers AI token. [Brave Search API](https://api-dashboard.search.brave.com/api-reference/web/search/get) · [Brave Search terms](https://api-dashboard.search.brave.com/documentation/resources/terms-of-service)

```powershell
npx wrangler versions secret put BRAVE_SEARCH_API_KEY --env pilot --config wrangler.release.json
npx wrangler versions deploy --env pilot --config wrangler.release.json
```

Use **Run today’s searches** once to check the pilot. The 13:00 UTC schedule rotates one Missouri topic per category, checks up to ten results per query, and adds up to two candidates per category to the review queue. Publisher HTML is fetched only for recorded, approved paths under current crawl rules. Candidate titles and dates come from publishers. Search snippets and the search response are transient. Use the audit queue to review relevance and the reported number of failed searches. Switch `VOICE_PULSE_ENABLE_DISCOVERY` back to `false` to pause scheduled discovery.

## Pilot and public checks

OpenAI publishes gpt-oss-120b under Apache 2.0 and its gpt-oss usage policy. Review the Cloudflare account agreement and the school’s participation requirements before inviting students. The Workers AI data-usage documentation distinguishes standard inference from storage and retention exceptions. [Model card](https://openai.com/index/gpt-oss-model-card/) · [gpt-oss usage policy](https://github.com/openai/gpt-oss/blob/main/USAGE_POLICY) · [Cloudflare Developer Platform terms](https://www.cloudflare.com/service-specific-terms-developer-platform/) · [Workers AI data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/)

- Sign in as a reviewer and open **News → Review incoming stories → Test model**. This verifies a synthetic LangExtract excerpt and an interactive, source-backed civic answer. If the model rejects LangExtract's JSON response option, set `VOICE_PULSE_PROMPT_JSON=true`, increment `VOICE_PULSE_EXTRACTOR_REVISION`, and repeat. Both paths validate exact excerpts and the response schema.
- Open **Check feeds**, let the queue process, then refresh the review list. The county feeds stay link-only under current source policy. Open the publisher page before approving a specific version. Check that the public page only shows approved versions. Keep private student information out of the review queue and out of model input.
- After review and privacy checks, enable `VOICE_PULSE_ENABLE_INGESTION=true` for the six-hour cron. Enable `VOICE_PULSE_ENABLE_LIVE_AI=true` after the live model, age-appropriate safeguards, and pilot Access policy pass testing. Leave `VOICE_PULSE_ENABLE_EXTRACTION` off until a source permits AI processing and retention. During a feed outage, returning visitors can read the last approved feed loaded in their browser.
- To add an extraction source, verify its terms and robots rules and record its approval in `news_sources.permission_note`. Use its exact HTTPS origin and an allowed article path. Set `usage_mode=extract` and use `fetch_mode=browser` only if an approved path needs JavaScript. Validate one item on that path before broader collection. County sources are excluded from model input in code.
- Test a fresh desktop and phone browser. Confirm deep links, saved stories, and guest drafts work, and unauthorized sessions cannot fetch pilot AI, staff review, or unpublished news. Public and Vercel guest saves are scoped to their own origins. Make the verified Cloudflare URL the shared public link and keep the existing Vercel URL available for old saves.
- Check queue errors and the dead-letter queue after the first live runs. Review response reports through the private D1 database using `SELECT reason, count(*) FROM ai_reports GROUP BY reason`. Reports contain a response ID and reason. To pause the release, set the live and ingestion switches to false, and roll back the affected Worker version if necessary.
