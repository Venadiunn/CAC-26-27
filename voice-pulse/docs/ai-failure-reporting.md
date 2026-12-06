# AI failure reporting

The live Helper records technical failures automatically in the private `voice-pulse-news` D1 database (`REPORTS_DB`), in `ai_failures`. The pilot adapter also records inference-service failures in its editorial database. Apply `cloudflare/migrations/0013_ai_failures.sql` before deploying either adapter.

The user sees a fixed, actionable message, a UUID reference, and confirmation only after the report insert succeeds. The report contains only request ID, fixed error code, stage, feature, HTTP status, elapsed milliseconds and creation time. It contains no prompt, answer, model reasoning, exception message, credential, user identifier or chat history. Expected input, authentication and quota errors are not bug reports. Offline requests and client-side timeouts cannot guarantee delivery of a report; the UI says so.

Codes distinguish model timeout, provider failure, invalid response format/content, unsupported evidence references, unavailable context and internal failure. A rejected answer is withheld. There are no automatic model retries: the user can restore their question to the composer and choose to submit it again. Existing daily/burst limits and compute reservations remain in force.

In the Cloudflare dashboard, open Workers & Pages → D1 → voice-pulse-news → Console. Investigate a user's reference using a parameterized query in tooling, or paste the UUID as the literal below. Do not paste conversation text into diagnostic queries.

```sql
SELECT request_id, code, stage, feature, http_status, elapsed_ms, created_at
FROM ai_failures WHERE request_id = 'REFERENCE_UUID';

SELECT code, stage, feature, COUNT(*) AS failures,
       ROUND(AVG(elapsed_ms)) AS average_ms, MAX(created_at) AS latest
FROM ai_failures
WHERE created_at >= datetime('now', '-1 day')
GROUP BY code, stage, feature ORDER BY failures DESC;
```

Report IDs are deduplicated. Successful writes trigger cleanup of records older than 30 days; this is cleanup on the next failure, not a scheduled TTL. A reporting outage preserves the original error and reference. Saving a user-report receipt is best effort and cannot turn an otherwise successful answer into an error.

Reports are private diagnostic records, not emails or GitHub issues. No external notification or scheduled monitoring is configured. Recovering the exact original provider exception is intentionally impossible; investigate by category and reproduce with synthetic, non-private prompts.

First observed incident, December 6, 2026: two live `AI_EVIDENCE_INVALID` reports at 07:01:44 and 07:02:23 UTC identified a validation failure. Reproducing the suggested state-government question with a synthetic prompt showed `status: conversation` alongside two recognized context IDs. The server now validates all IDs first, then discards recognized IDs from conversational replies and retains `model_knowledge` grounding with no citations. Unknown IDs still fail; verified replies still require valid citations. Regression tests cover all three paths. Helper deployment `c59a7a93ebbc433ab0211bae416c7717` succeeded, and the same suggested question subsequently returned a conversational reply in a fresh live browser tab. This verifies recovery of the request path, not the factual accuracy of every statement in model output.

Validation: `node --test server/ai.test.mjs tests/ai-reports.test.mjs` covers safe codes, timeouts, invalid JSON, excessive output, invented citations, context failures, reference uniqueness, SQLite persistence, deduplication, cleanup, reporting outages and unchanged quota errors. No fault-injection route is added to the public application.

Deployment check, December 6, 2026: the Helper Worker was uploaded successfully (deployment `6c2d0a82c1f24b9ab33fbb9c1b30b461`), migration applied to its production D1 and the staging editorial database, and deployed source checked for diagnostic handling. A fresh live browser request completed with a cited answer. No production failure was forced; timeout-to-report-to-client behavior is verified with a synthetic provider and SQLite in tests. TypeScript checks for app and Workers, focused lint, web export and Worker bundling passed. The broader suite has one remaining benchmark mismatch: `outside-civic-scope` still expects harmless general conversation to be rejected, whereas Helper now intentionally allows conversation. Its frozen benchmark was left unchanged. The quota concurrency test passed when rerun outside the filesystem sandbox that initially blocked esbuild.
