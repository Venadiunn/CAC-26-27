# VOICE Pulse demo and release plan

[Open the VOICE Pulse web demo](https://cac-26-27.vercel.app/)

## Cloudflare release and demo wording

The Cloudflare release branch adds a News tab for approved county notices. A reviewer checks each version before it appears in the public feed. The first county sources provide the published title, date when available, publisher, and original link. The county feeds stay link-only. LangExtract processes exact excerpts from permitted sources, and live model verification is a separate pilot step.

The Cloudflare public build uses the existing catalog, saves, and editable advocacy template. The Access-protected pilot connects article summaries, Issue Explainer, Companion, Civic Helper, and Advocacy Builder to one server-side model token. Vercel previews label their sample stories and sample AI responses. Use those labels when recording a preview, and wait for a successful live pilot check before describing a response as live.

The audit and timed script below describe the existing public Vercel demo. The [Cloudflare release runbook](voice-pulse-cloudflare.md) covers deployment, news review, and the one-time secret prompt.

## What the existing Vercel demo supports

This review uses the supplied script, the product blueprint and submission drafts in the attached PDF, and the delivered source code. The PDF contains multiple drafts. Its feature descriptions are claims to check. A recording of the presentation was unavailable for comparison.

| Feature | Script or submission claim | What the implementation supports |
| --- | --- | --- |
| Browse Issues | Browse by topic from Home and the navigation bar. Open a real issue from the database. | Both entry points open the issue catalog. Search and filters use 100 bundled Missouri civic topics across five categories. An issue is an educational topic, which may span several levels of government. |
| Issue Details | Display recent changes, relevant government information, and a source publisher and publication date. | The screen shows a topic overview, government levels, questions to investigate, and links drawn from eight reference sites shared by category. The internal date tracks catalog review. Per-source dates, claim citations, bill status, and agendas require new data. |
| Issue Explainer | The backend retrieves evidence, then an AI explains the selected issue. The technical narration describes Google's LangExtract. | A separate Companion screen can send the selected issue metadata and a question to a Node.js endpoint. The endpoint passes that context to OpenRouter if configured. It does not fetch source pages or query a retrieval index. The public web build shows a catalog overview and questions to investigate. No LangExtract pipeline was found. |
| Advocacy Builder | The app identifies the right recipient and generates an editable message. | Users can choose a Missouri House roster entry, enter a concern and requested action, select a tone, and edit, copy/share, or save. The public build fills an editable template. AI generation exists behind a configured endpoint. The app does not resolve jurisdiction from an address, verify which office handles an issue, or send a message automatically. |
| Saved issues and drafts | Return to an issue or draft later. Some submission drafts describe backend storage. | Guest saves live in the current browser or on the device. Supabase auth and per-user issue/draft sync are implemented conditionally. The public Vercel project had no Supabase settings, and live sync was outside this release. Saved articles, where present, are local. |
| Civic Helper | The script calls it an unfinished interface. Some submission drafts call it a personal AI assistant. | The tab offers example prompts and a local composer. It displays a preview notice. The separate Companion route has an AI client, and the tab itself makes no AI request. |
| News, participation, and elections | Follow government activity, find participation opportunities and prepare to vote. | There is a limited RSS/story service, and the current Home and Issues tabs use the issue catalog. Directory and reference links offer places to start. Verified local meetings, registration guidance, legislative tracking, personalization, and multilingual support belong on the roadmap. |

## What to say and show in the video

Use one catalog topic, such as **School transportation access**, for the full flow. Show the topic and the listed government levels. Open one reference site and describe it as a starting point for research. If the recording shows an issue-specific document, verify it separately and attribute its publisher and date on screen. Choose an appropriate recipient manually or leave the recipient open until you verify the responsible office. Use fictional example text and keep the video demonstration inside the app.

| Time | Shot and suggested narration |
| --- | --- |
| 0:00–0:12 | Team introduction outdoors with names on screen. |
| 0:12–0:34 | Explain the information gap. “In CIRCLE's post-election survey, 14% of respondents ages 18 to 34 who didn't vote said they lacked information about the voting process or candidates.” Credit CIRCLE at Tufts University and its January 2025 analysis. |
| 0:34–0:49 | Open Home. “VOICE Pulse helps students explore civic issues, understand which levels of government may be involved, and prepare a message in their own words.” |
| 0:49–1:10 | Open Browse Issues from Home and the Issues tab. Select the topic. Show its overview, government levels, research questions, and a source reference. |
| 1:10–1:26 | Open the overview. “The catalog gives students a short introduction and questions they can investigate using the reference links.” |
| 1:26–1:42 | Choose a recipient if appropriate. Enter a concern and requested action, select a tone, fill the template, edit one sentence, and save or copy it. |
| 1:42–1:54 | Reopen the issue in Dashboard and show the Civic Helper preview. “My saved issues and drafts stay in this browser. Civic Helper is a preview of how asking a question could work.” |
| 1:54–2:24 | Show the architecture and a short code excerpt. “We built VOICE Pulse in React Native with Expo and TypeScript. Vercel serves the web app. It reads a bundled issue catalog and keeps guest saves in the browser. The code also supports optional Supabase account sync and an OpenRouter connection through a Node.js API.” |
| 2:24–2:39 | Describe verified local resources, official voting information, and a connected Civic Helper as future work. |
| 2:39–2:54 | Close with the team and logo. |

Suggested diagram for the existing Vercel demo

```text
Bundled issue catalog → Expo / React Native web app → Vercel
                       ↳ Browser storage for saves and drafts
Optional code paths    ↳ Supabase account sync
                       ↳ Node.js API → OpenRouter
```

The original opening allocations add up to 1:02 even though the demo starts at 0:49. The timed outline above keeps the demo and closing timestamps and ends at 2:54.

[CIRCLE findings and 14% statistic](https://circle.tufts.edu/poll-economic-struggles-varied-issue-priorities-and-dislike-candidates-shaped-youth-vote-2024) · [Dated CIRCLE analysis and survey population](https://circle.tufts.edu/latest-research/2024-poll-barriers-issues-economy)

## Implementation priorities

1. **Publish and test the guest workflow.** Build from `voice-pulse/` using Node 22, `npm ci`, and `npm run build:web`. Vercel serves `dist`, preserves direct issue and dashboard links, and serves `/api/health` separately. From a fresh session, browse, search, open an issue directly, save it, refresh, fill and edit a draft, and reopen it in Dashboard. Check small-screen navigation and the Civic Helper preview.
2. **Make official sources and actions specific.** Start with a small Missouri pilot covering the team’s community. For each pilot issue, record a document title, issuer, official URL, publication or effective date when available, date checked, and the statement it supports. Show which office has authority and provide reviewed links to public meetings, comment instructions, or state election information where relevant. A pilot issue is ready when a second reviewer can confirm the office, every displayed date, and the action from the cited pages.
3. **Enable AI only after grounding and operational checks.** Use a catalog ID on the API, load reviewed context on the server, and require citations to match supplied source IDs. Add clear out-of-scope and service-unavailable responses, request limits, a provider budget, and a privacy notice before asking students to send free text. Test answered, insufficient-evidence, and provider-failure cases. Wire the separate Civic Helper tab only after its answers and citations pass the same checks. Add LangExtract or automated ingestion only if it solves a verified need.
4. **Verify optional cloud sync.** Use the project's Supabase deployment checklist. Confirm credential rotation noted in the repository, apply and test the migrations in the intended environment, and verify that two test accounts can only access their own drafts and saved issues. Test sign-in, save, sync, remove, sign-out, and reload. Keep browser-only saves available without an account.
5. **Test with students, then expand coverage.** Ask students to locate an issue, explain which body is responsible, verify a source, and save a draft. Observe keyboard and screen-reader use and whether students understand source and AI labels. Expand legislative coverage, personalization, or translations once the initial workflow is reliable.

## Download and install options

| Route | Implementation and release check |
| --- | --- |
| Installable web app | Use the public Cloudflare URL after cutover. Add original app icons and a web manifest to the Expo web entry point. Test Add to Home Screen in Safari on iOS and installation in Chromium on desktop and Android. If adding a service worker, keep private drafts and pilot API responses out of its cache and test app updates. |
| Android download for testers | Set up an Expo EAS project and an internal Android APK build profile. Keep the existing package ID if it belongs to the team. Configure the public Cloudflare API for approved news. Sign the APK and test it on a physical device before sharing the Expo build URL. Native access to pilot AI requires a separate sign-in flow. |
| App stores | Create a team-owned production signing setup. Use an Android App Bundle on Google Play and an iOS store build through TestFlight. Add the iOS bundle ID, app icons, support and privacy information, and complete the platform review steps. Begin with testers and move to public listing after the installed workflow passes. |

[Expo progressive web apps](https://docs.expo.dev/guides/progressive-web-apps/) · [Expo internal distribution](https://docs.expo.dev/build/internal-distribution/) · [Expo app-store submission](https://docs.expo.dev/deploy/submit-to-app-stores/) · [Expo TestFlight](https://docs.expo.dev/submit/testflight/)
