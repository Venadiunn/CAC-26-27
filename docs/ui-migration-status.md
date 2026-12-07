# Universal UI migration

Owner decisions: full staged Tamagui adoption; preserve red, white and blue; Home / Explore / Civic Helper / Officials / Saved; persistent top-left logo and bottom navigation at every width (latest owner correction); layered explanations; delete reproducible workspace copies while preserving unique work.

Milestones are sequential:

1. Foundation: incrementally upgrade Expo SDK 53 through 58, align native packages, install Tamagui 3.3.3 and brand tokens. Require web export and Android build validation before proceeding.
2. Shared UI and navigation: migrate every screen, use SVG icons and round visual highlights inside 48-pixel touch targets, preserve old links and saves.
3. Content: source-supported 180–300-word explanations, explicit expanded mode, updated validators and quota reservations; no fabricated evidence.
4. Cleanup: inventory and verify reproduction sources before removing duplicates, generated dependencies or dead code. Retain unique changes, credentials, source captures and benchmark provenance.
5. Release: verify public and pilot independently, then publish with rollback references.

Milestones 1 and 2 are complete locally. All screens now use the shared Tamagui controls and the Paper dependency/provider have been removed. Production remains the previously verified release until the remaining content, cleanup and release checks pass.

Current foundation: Expo 58.1.1, React 19.3.0, React Native 0.88.1, TypeScript 6.0 and Tamagui/config 3.3.3 are installed. Intermediate SDK 54, 55, 56 and 57 dependency alignment checks passed. SDK 54's production web export passed. Final SDK 58.1.1 compatibility, app/Worker TypeScript, changed-source lint and production web export passed; the API regression suite passed all 91 tests before the final Expo maintenance patch. Generated native projects and Tamagui build artifacts are ignored and reproducible from configuration.

Android prebuild passed. The first compile failed because the system Java 27 runtime is too new for Gradle 9.4.1. A portable Eclipse Temurin 17.0.21.1+2 JDK was downloaded into ignored local build storage and SHA-256 verified against publisher metadata, without changing system Java. The retry passed Android assembleDebug across all configured architectures (385 tasks). Windows CMake uses the checked-in path-shortening init script; temporary drive aliases are removed after the build.


Shared UI verification (December 6, 2026): app and Worker TypeScript passed; app/components/theme/config ESLint passed; production-format web export passed; Android Hermes bundle export passed; all 91 API tests passed. Desktop rail and 390px mobile navigation were inspected in the browser. News-to-story deep links, saving and reopening an article, Officials, and all five AI UI paths (article summary, Issue Explainer, Companion, Civic Helper and editable Advocacy Builder) worked with explicitly labeled fixtures. This does not verify live model responses. Existing storage keys and /issues, /news and /dashboard routes are retained.

The shared text adapter normalizes React Native pixel line heights to Tamagui web multipliers. Request-loading effects retain explicit local lint exceptions with reasons to prevent stale records appearing while context changes; review status timestamps now update when the queue loads.

Milestone 3 is complete locally: standard 180–300-word and expanded 350–500-word guidance, higher bounded validators, user-selectable depth for the four explanatory AI paths, server-selected 1600/2400-token reservations and actual-usage reconciliation. Advocacy remains proportional to user input; short greetings and thin evidence are exempt from length targets. All 94 API tests, app/Worker TypeScript and changed-source lint passed. The web export and browser depth/topic expansion checks passed. Live model answer length remains unverified until staged release.

Milestone 4 is complete within the verified cleanup scope: removed the old snapshot’s reproducible node_modules (557,926,134 bytes; 57,290 files) and dist (3,761,387 bytes; 21 files), retaining its lockfile and reconstruction instructions. The snapshot has 45 source files different from the active checkout, so those and other unique source files remain. Removed four unreferenced starter components: LoadingState, OfficialCard, StoryCard and SummaryCard. Paper and its unused dependencies were removed by npm earlier. Tamagui source documentation, LangExtract/Crawl4AI reference source, research captures, benchmarks, credentials and active build dependencies are preserved. Ignored files do not automatically consume model context; the cleanup mainly saves disk and avoids accidental broad searches.

Current milestone 5: staged deployment and live verification. No production deployment has been performed in this UI migration.


Release preparation: the final full repository lint is clean, both TypeScript checks pass and all 94 API tests pass. The hosted UI preview at https://voice-pulse-ui-preview.kruosboreas.workers.dev loaded all 105 stories and passed search and story-refresh checks. Live rollback versions observed before cutover: public cac-26-27 48cb98cf-38f5-4f34-a5e7-d24f1e4e8100; protected helper 610bcac7-cc97-42c1-8f24-c70212832b9a. Their existing database and service bindings were checked against local configuration. The helper continues using the staging service for approved AI context.


Owner correction implemented on December 6: removed the desktop rail. The logo remains in a separate fixed top header, with navigation at the bottom on every route. Explore child screens no longer repeat a back button and oversized page heading. Search stays visible, filters expand on demand, issue results render in groups of 20, and all card text defaults to left alignment. Interactive cards/buttons/chips receive blue outlines; selected chips/navigation add red accents and solid navy fills. Contact actions and helper controls use the same visible treatment. Fixed the native input’s duplicate square browser focus outline and ensured mixed text/number button labels remain inside a native Text element.

Formatting follow-through: Markdown italics and bounded comparison tables now render as inert native components, including horizontal scrolling for wide tables. Article summaries, issue explanation sections, Companion and Civic Helper use the same response renderer. Advocacy bodies remain editable plain text. A live expanded Helper reply succeeded but revealed unsupported illustrative quantities and raw table syntax; instructions now explicitly prohibit invented numeric estimates even in examples and prefer list comparisons. Synthetic renderer checks confirmed italic labels and table cells without visible syntax markers. These instructions reduce risk but do not establish that model output is always factually correct.
