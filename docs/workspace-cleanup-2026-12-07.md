# Workspace cleanup, December 7, 2026

The active checkout is `CAC-26-27-release`, with application commands run from
`voice-pulse`. The parent Downloads workspace now has search exclusions and a
short AGENTS.md that directs work to this checkout and discourages broad reads.

## Measured result

All 31 selected directories were removed successfully: 114,053 loose files and
17.94 GiB of logical file content. Windows free space increased by 9.61 GiB during
deletion. Hard links and filesystem allocation can make logical size exceed
reclaimed space. The new verified archives total 223.3 MiB and the preserved APK is
238.5 MiB, giving approximately 9.16 GiB net reclaimed from before archival.
Other concurrent disk activity can affect the free-space measurement.

After exclusions and the contributor guide, a normal `rg --files` lists 223 relevant
files. This is a search result count, not a claim that dependencies were deleted
or that 222 files are automatically loaded into model context.

## Preserved reference material

The old `CAC-26-27-main` snapshot and complete Tamagui, LangExtract and Crawl4AI
downloads are compressed into `.reference-archives/2026-12-07` in the parent
workspace. Every archive is checked for file count and CRC integrity before its
source directory is removed. Unique source edits in the old snapshot are retained.
Only reproducible Python virtual environments and bytecode are omitted.

These archives are local and private, outside the Git checkout. The old snapshot
includes local Wrangler state, so do not publish its archive. The local manifest
records the original locations and verified archives. Restore only a needed file
or folder rather than expanding every archive into the working directory.

The existing Android debug APK is preserved under `.local-artifacts` in the
parent workspace and verified against its original SHA-256 before build cleanup.
It is a debug artifact, not a signed public store release.

## Reproducible outputs

Cleanup removes the shared `.native-build` output, Android Gradle/CMake build
outputs (including dependency native outputs), cached benchmark Python packages
and environments, old Android web exports and the public web export. Installed
JavaScript packages, generated native project configuration, the local JDK,
credentials, local databases, deployment evidence, research captures, source
records, original documents, benchmark fixtures and lockfiles are retained.

- Web export: `npm run build:public` (from `voice-pulse`).
- Native outputs: `npm run android`, with the existing Android SDK/JDK setup.
- JavaScript dependencies if later needed: `npm ci`.
- Extractor benchmark: create `.wrangler/p0-python313` with Python 3.13, then use
  that environment's pip with `--require-hashes --only-binary=:all: -r
  extractor/requirements.txt`.
- Crawler benchmark: create `.wrangler/p0-crawler313` with Python 3.13, then use
  that environment's pip with `--require-hashes --only-binary=:all: -r
  benchmark/requirements-crawler-win-py313.txt`.

The Python 3.11 deployment container still uses its existing requirements and
Dockerfile. Local benchmark environments can be recreated independently.

## Keeping searches focused

The repo `.ignore` omits historical evidence, archived benchmark versions and
large generated dependency locks from broad ripgrep searches. These files remain
tracked and explicitly readable; build, tests, npm and pip are unaffected.
Existing Git exclusions continue to hide dependencies and generated outputs.
For dependency/security audits, read the relevant lockfile explicitly. To search
historical evidence or archived benchmark versions, use `rg --no-ignore` with
that specific directory rather than scanning all ignored files. The committed
root `AGENTS.md` carries this guidance into future checkouts; the parent workspace
instructions and private archives remain local.

File size on disk does not itself consume model tokens. This cleanup reduces
accidental broad reads; it does not erase the existing chat history or reduce
tokens needed for current source files. No runtime source or production settings
are changed by this cleanup.

## Verification

TypeScript checks, ESLint, `git diff --check`, and `npm run build:public` passed
after cleanup. No tracked runtime source files were removed. The successful web
export was discarded again because it is reproducible build output. Native
Android compilation and Python benchmarks were not rerun; their removed outputs
and environments must be regenerated using the steps above when needed.

## Follow-up risk audit

The cleanup changes only Git/search exclusions and documentation. No tracked
runtime source was deleted. Runtime scripts, CI, container configuration and
native build configuration have no references requiring the archived library
source folders or old app snapshot. Builds consume installed npm packages or
the preserved Python dependency locks instead.

Known trade-offs: the next Android build has cold native caches; local Python
benchmark commands need their virtual environments recreated first; direct
Wrangler deployment requires a fresh web export, as it does on a clean checkout.
Use the existing npm deployment scripts, which export the web app before
deploying its assets. Private archives are local recovery copies and are not
included in this Git commit or available to other contributors.

The follow-up audit passed all 106 API tests and reconfirmed archive metadata,
required snapshot recovery files and the preserved APK. Earlier post-cleanup
type checks, lint and the web build also passed; the follow-up edits only add
documentation and search guidance, so those checks were not repeated.
