# Milestone 2 civic experience

The redesign continues from the Milestone 1 dashboard on `redesign/material-3`. The original checkout, API, data model and production deployment are unchanged.

## Review paths

| Start | Try | Expected result |
| --- | --- | --- |
| Dashboard | Resize from desktop to phone and browse topics | The desktop tabs and phone wordmark remain centered. Topic rows scroll when needed. |
| Explore | Select a topic and government level, open news and return | The selected filters and order persist. Reset returns to the full list. |
| Issues | Search for campaign finance, open a guide and expand the details | The summary, questions, perspectives, sources and save action remain accessible. |
| News | Advance a featured story, view the whole feed, then filter | Featured items appear once. Search and sort operate on the full feed. |
| Civic Helper | Choose and edit a prompt, send it and open the source list | The empty screen centers the prompts above the composer. Responses include numbered source links when available. |
| Explainer | Request more detail on an issue and start a message | The selected issue follows the reader into the editor. |
| Officials | Search by district, open an office and start a message | The editor selects the official and permits changing the recipient. |
| Advocacy | Fill a template, save it, reload and edit | Updating a guest draft preserves its issue association and avoids a duplicate. Nothing is sent automatically. |

## Verification

- Lint, application and Cloudflare type checks, API suite (114 passing), web exports with AI off and fixture mode, and Git whitespace checks passed.
- Run `node scripts/check-dashboard.mjs http://127.0.0.1:4187` against the local guest export. Run `node scripts/check-civic.mjs http://127.0.0.1:4192` against a fixture export. Both use Chrome and playwright-core, optionally resolved via PLAYWRIGHT_CORE_PATH.
- The civic script measures navigation alignment and viewport bounds on nine routes at 320, 360, 390, 430, 768, 1024, 1280, 1440 and 1920 CSS pixels. It also measures the mobile wordmark, Helper question group and composer alignment. It exercises the civic workflows at 390 pixels using local responses, including refresh failure and single-story and empty feeds.
- Android emulator checks covered Home, Explore and Civic Helper. Initially the Android keyboard hid the message field. With the Android window adjusting for the keyboard, the field and send control stayed visible while editing a suggested question across two lines. Dismissing the keyboard restored the layout. Searching Explore for “finance” with the keyboard open returned three issues. The emulator showed a System UI delay at startup. Physical device performance remains unverified.
- The review uses fictional news and sample AI responses. Live account transitions, real AI responses, publisher availability and production synchronization were outside these checks. Review captures are local and excluded from the repository.
