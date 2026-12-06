CREATE TABLE IF NOT EXISTS ai_failures (
  request_id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  stage TEXT NOT NULL,
  feature TEXT NOT NULL,
  http_status INTEGER NOT NULL CHECK (http_status BETWEEN 500 AND 599),
  elapsed_ms INTEGER NOT NULL CHECK (elapsed_ms BETWEEN 0 AND 300000),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ai_failures_created_at ON ai_failures(created_at);
