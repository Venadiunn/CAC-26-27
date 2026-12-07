# VOICE Pulse contributor guide

- Application source and npm commands are in `voice-pulse/`.
- Read relevant instructions and source before editing; preserve unrelated changes and follow existing conventions.
- Keep changes focused, reuse existing code, and run the checks relevant to the change. Summarize results and verification limits.
- Search the relevant source directory first. Avoid dumping full lockfiles, logs or historical reports into chat.
- `.ignore` filters broad text searches only. For dependency, security or evidence audits, inspect the relevant lockfile directly or use `rg --no-ignore` on the specific evidence/archive directory. These files remain tracked and are used normally by builds and tests.
- Do not scan generated caches or installed packages unless the task requires them. Never commit credentials, local databases, private reference archives or debug artifacts.
- See `docs/workspace-cleanup-2026-12-07.md` for local archive locations and instructions to recreate removed build outputs and Python benchmark environments.
