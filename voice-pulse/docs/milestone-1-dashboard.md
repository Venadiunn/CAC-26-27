# VOICE Pulse dashboard review

## Scope and recovery

Milestone 1 covers the home screen and shared navigation. Use the separate `redesign/material-3` worktree. Its starting commit `89b8f1e` preserves the existing homepage, navigation, Android text sizing and API-origin changes on top of `3426ba2`. The original checkout retains all local edits, including IDE files and the deleted example environment file. The preview keeps the project’s tracked example file and omits private environment files.

To compare versions, run the two local exports side by side. For recovery, use a fresh worktree at `89b8f1e`. Keep the original checkout untouched. No production release or backend change is part of this milestone.

## Screen inventory

| Destination | Behavior to retain | Milestone 1 |
| --- | --- | --- |
| Home `/` | Search, filter by topic, open a guide, request a live explanation when enabled | Responsive dashboard, spotlight, issue rows and saved activity |
| Explore `/explore` | Switch between issues and civic news without losing panel state | Shared navigation |
| Issues `/issues`, `/issues/[id]` | Search and filter the catalog, read issue guides and sources, save or remove issues | Open from spotlight, results and All issues |
| News `/news`, `/story/[id]` | Filter, sort and refresh news, read stories, save articles, follow sources and access AI summaries | Quick action and menu |
| Civic Helper `/helper`, `/companion` | Suggestions, conversation, sources, issue context, gated features and preview behavior | Tab and mode-aware quick action |
| Officials `/officials`, `/officials/[id]` | Search, view official details and start a message | Tab and quick action |
| Advocacy `/advocacy` | Draft, edit, save and copy a message without automatic delivery | Quick action |
| Saved `/dashboard` | Browse saved issues, device articles and draft previews | Activity panel reads each source independently and links to Saved |
| Account `/auth`, `/verify-email`, `/complete-account` | Sign in, verify, complete profile, resume the requested feature and sign out | Header account entry |
| Recovery `/forgot-password`, `/reset-password` | Request and validate recovery code, replace password | Existing routes |
| Progress `/progress`, review `/review` | Development updates and restricted editorial tools | Progress remains in the menu. Reviewer access stays restricted |

## Design handoff

The Figma file [VOICE Pulse · Material 3](https://www.figma.com/design/woGhPEYFDl9rh55jW59qLF) contains editable foundations and two screen layouts. These are local Material 3–inspired components with the app’s Lucide artwork. Library search returned no importable components. The layouts use shared sizes, a simple spacing scale and neutral surfaces for the web and Android implementation. Future Apple-specific assets remain separate.

| Figma | Application | Behavior |
| --- | --- | --- |
| Foundations 4:23 | `theme.ts`, `components/ui.tsx` | Shared palette, typography, radii, spacing and 48 px targets |
| App bar and five tabs | `components/AppNavigation.tsx` | Inline from 768 px on web, bottom bar otherwise. Named shortcuts in the hamburger menu |
| Topic states and Search | `app/(tabs)/index.tsx` | Search and category selection replace the carousel with the full ordered results |
| Spotlight and Action | `components/Carousel.tsx`, `Featured` | Swipe or use the buttons. Buttons work with a keyboard. No timer or animated transition |
| Quick actions | `QuickActions` | Helper, directory, advocacy and civic news |
| Saved work | `components/DashboardActivity.tsx` | Refresh on focus and reset on identity changes. Show counts and the first saved item in each nonempty category. A failed source exposes a retry |
| Desktop 5:2 and mobile 5:222 | `HomeScreen` | Content width caps at 1160 px. Two columns from 960 px with room for text. Compact at widths below 680 px |

The first milestone uses existing saves for personalization. Topic selection, preference storage, optional guest import and account synchronization are scheduled for Milestone 3. The carousel selects one guide per topic from the catalog. Search uses the existing issue ranking.

## Second visual review

The revised dashboard pairs a navy masthead and carousel controls with a red active tab and action button. At smaller widths or increased font scale the photo appears above the copy. The unfiltered carousel leads with the civic engagement category. Explicit filters and ranked search results keep their existing order. Photos follow specific guide IDs. A guide with no matching photo retains a text-only layout.

The [revised desktop and mobile layouts](https://www.figma.com/design/woGhPEYFDl9rh55jW59qLF?node-id=12-817) are on the separate Milestone 1 · Civic dashboard page. The frame contains editable groups for both layouts and a palette with photo credit. The imported SVGs use Inter and Libre Baskerville as approximations of the platform fonts. Text is editable by line. The original component foundations and first layouts remain on Page 1. Use the working preview for responsive layout and interaction behavior.

### Photo credits

`components/IssuePhoto.tsx` includes attribution and source links behind the camera button. Each photograph is bundled locally and cropped to fit at display time. The license links apply to the individual photographs.

| Photograph and source | Credit | License |
| --- | --- | --- |
| [Close up of American Flag Waving](https://commons.wikimedia.org/wiki/File%3AClose_up_of_American_Flag_Waving.jpg) | Trendscope / Simon Gagner | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [Refreshable Braille display](https://commons.wikimedia.org/wiki/File%3ARefreshable_Braille_display.jpg) | Ralf Roletschek | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| [Mizzou Tate Hall](https://commons.wikimedia.org/wiki/File%3AMizzou_Tate_Hall.jpg) | Onegentlemanofverona | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| [Mississippi River in Missouri](https://commons.wikimedia.org/wiki/File%3AFEMA_-_36509_-_Aerial_of_Mississippi_River_in_Missouri.jpg) | Jocelyn Augustino / FEMA | Public domain |
| [Stetho book](https://commons.wikimedia.org/wiki/File%3AStetho_book.jpg) | Dr.Farouk | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |

## Repeatable checks

Run `npm run lint`, `npm run typecheck`, `npm run test:api` and `npm run build:web` from the app directory. Serve the single-page web export locally with route fallback. Use a build with AI disabled, a bundled issue catalog and no account credentials. With Chrome installed and playwright-core available to Node, run `node scripts/check-dashboard.mjs http://127.0.0.1:4187`. Set `PLAYWRIGHT_CORE_PATH` to a separate playwright-core installation if needed. The script blocks external requests, uses an isolated profile and optionally accepts a screenshot folder as a second argument.

The browser suite checks 320, 360, 390, 430, 768, 1024, 1280, 1440 and 1920 px. It checks navigation names and selected state, target sizes, visible overflow, keyboard focus, wraparound, touch swipe, manual controls, single-item behavior, search reset, menu dismissal, a real local guest issue save and sample device data after reload. These checks do not establish screen-reader speech quality, real account sync or live AI behavior.


## Milestone 1 verification

- ESLint, both TypeScript projects, 114 API tests, the Expo web export and the isolated x86_64 Android debug build passed.
- The browser suite passed all nine widths in Chrome. Separate checks opened the directory, advocacy, helper preview, news and issues at 390 px. Escape returned focus to the menu button. The local comparison page loaded both pairs of screenshots.
- The Android 16 emulator rendered the guest dashboard. A horizontal swipe changed the accessibility description from 1 of 5 to 2 of 5 with the new title. The menu opened and Android Back closed it without losing the selection. The original emulator had a failed system service, so this run used a fresh API 36.1 device. No physical phone was tested.
- First design only. Sampled text contrast ratios were 15.68 to 1 for the page heading, 6.24 to 1 for the location, 12.92 to 1 for the spotlight heading, 10.19 to 1 for the spotlight summary and 6.25 to 1 for muted text on white. This is a spot check. TalkBack speech, large text and every interaction state still need a full audit.
- Expo warned about the missing explicit URL scheme and used the app identifier as a fallback. Confirm native deep-link registration in a release build before shipping. The debug build used a temporary application ID ending in .m1 and Metro port 8097 to avoid disturbing the original installation. The package identifier in tracked app.json remains unchanged.
- Remote login, production AI responses, current news data, account switching and interrupted cloud reads were outside the guest preview checks. The review uses local data and simulated browser fixtures only. No production changes were made.

## Revised dashboard checks

- The nine-width Chrome run now verifies the photo frame dimensions, successful decoding of all five photos, correct credit dialogs and keyboard dismissal, in addition to the navigation, search, swipe and saved-work checks.
- On the isolated Android emulator the corrected photo fit above the headline. The camera opened the credit dialog, Back closed it and a swipe showed the Braille display and the second title. These checks used a local development bundle and the existing debug shell. The system UI briefly stalled during startup and recovered.
- Contrast against white measured 16.17 to 1 for navy, 5.78 to 1 for the red action and label, 8.91 to 1 for the summary, and 7.95 to 1 for blue links. The same testing limits as the first design apply.
