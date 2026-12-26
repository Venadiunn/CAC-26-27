# Independent Android demo and news cutover

## Build the local demo APK

Use an isolated short Windows copy of the reviewed checkout with matching `npm ci` dependencies and an Expo-generated `android` directory. Use Android Studio JBR and the installed Android SDK.

```powershell
Get-ChildItem Env:EXPO_PUBLIC_* | Remove-Item
$env:EXPO_NO_DOTENV = '1'
$env:EXPO_NO_TELEMETRY = '1'
$env:NODE_ENV = 'production'
$env:EXPO_PUBLIC_AI_MODE = 'pilot'
$env:EXPO_PUBLIC_AI_API_URL = 'https://voicepulse.us'
npm.cmd exec -- expo prebuild --platform android --no-install
./android/gradlew.bat -p android :app:assembleDemo '-PreactNativeArchitectures=arm64-v8a,x86_64' -I scripts/android-demo.gradle --max-workers=4
```

The opt-in `demo` build type embeds JavaScript, is non-debuggable, uses package `com.voicepulse.app.demo` and uses the generated local Android debug certificate. It does not use production signing. It picks up the checked-in public Supabase origin and publishable key. The debug review package `com.voicepulse.app.m1` remains a separate Metro-dependent fixture. Use an isolated emulator and explicitly target the demo package when exercising registered `com.voicepulse.app://` links. No verified HTTPS App Links are configured in the tracked Expo app.

The signed-out recovery request uses the hosted Auth project's public endpoint. On Android the app opens its own code form. Valid recovery verification must precede password update. Use the owner's dedicated test inbox. Enter the email, code and password privately on the device and avoid capturing those forms in logs or screenshots. Confirm invalid and expired code behavior and application resend limits before testing the successful code. Keep the existing neutral acknowledgement and provider settings.

## Review separate releases

### Web redesign only

Keep `cac-26-27`, its existing apex Custom Domain, `www` edge redirect, `DB` legacy catalogue and `ACCOUNT_APP` service binding. Keep Helper's existing service routes and reports database. Build `npm run build:public` and compare the generated bindings in a Wrangler dry run. Record the current Worker deployment version with its route and binding inventory so rollback can restore all three. Test apex, redirect and direct issue and article links. This rollout leaves the news feed's approval state in place.

### Production news intake and approved projection

1. Request approval to provision `voice-pulse-editorial` and `voice-pulse-approved` as separate production stores, and a Cloudflare Access application restricted to approved reviewers at `review.voicepulse.us`. Reuse the existing production ingest and dead-letter queue names only after confirming no conflicting consumer. Keep the existing staging databases, queues, review routes and inference restrictions.
2. Take a read-only, scoped legacy snapshot of news sources, approved article rows, matching version rows and the official-index baselines needed for the enabled sources. Include IDs, URLs, release dates, the original reviewer fields, review JSON, issue IDs, and evidence as stored. Exclude reports, pending content and unrelated data. Compare row counts, approved hashes and original approval timestamps. Import into the isolated editorial database before the publication migration backfills jobs, or explicitly build an audited equivalent backfill in migration order. Keep the legacy store intact. The approved store gets its own public schema. The new review Writer owns the approvals and projection jobs.
3. Generate the reviewer config with `node scripts/cloudflare-config.mjs review`, `VOICE_PULSE_PRODUCTION_REVIEW=true`, distinct values for `VOICE_PULSE_DB_ID`, `VOICE_PULSE_PUBLISHED_DB_ID` and the legacy `VOICE_PULSE_PRODUCTION_DB_ID`, plus the existing documented Access account, issuer, audience and reviewer inputs. The config names the reviewer `voice-pulse-review` and enables only the proposed Custom Domain. It disables workers.dev and preview URLs. Verify Access before attaching the domain. Start with ingestion disabled and `VOICE_PULSE_PAUSE_PUBLICATION=true`. In a separately approved step enable the projection and then collection with `VOICE_PULSE_ENABLE_INGESTION=true`. The review target leaves live inference disabled. The approved publication schedule is every two minutes and collection is every two hours.
4. Wait for all scoped legacy approvals to project. Rehearse the list and every detail route against a local approved-only database before switching the reader. For the parity harness, use `node --experimental-strip-types scripts/rehearse-news-cutover.mjs <legacy-approval-times.json>` with a JSON array of `id` and `approvedAt` fields from the legacy approved rows. It reads the public feed and writes to memory only. The full migration still must preserve the original editorial decisions and ensure the new approved reader preserves existing issue routes and bundled fallback behavior. Verify there are no pending or dead-lettered projection jobs from backfill and that private content never appears on public routes.
5. After parity and approval, switch only the public reader from `DB` to `PUBLISHED_DB` through the existing Wrangler public configuration. Retain the existing apex and `www` behavior, `ACCOUNT_APP`, and legacy database. Record the previous binding and version. Have an authorized reviewer approve one legitimate, dated item on the protected route, check that it appears on the public list and detail with the same metadata and evidence, and verify that an unapproved item remains unavailable. Monitor the approval timestamp, queue status and publication delay.
6. Rollback means restore the recorded public Worker configuration and legacy reader, pause the new collection and projector, and retain both new stores and queue history for inspection. Continue serving the pre-cutover approved catalogue. Leave authentication settings and private service access unchanged.

The Missouri Secretary of State began linking Register issues through a year/volume/number path. The adapter now recognizes that format and still accepts the legacy issue route. A recognized future-only index is a successful empty intake, and unsupported indexes still go to manual review. This does not create approvals or set publication dates. [Missouri Register index](https://www.sos.mo.gov/adrules/moreg/moreg)
