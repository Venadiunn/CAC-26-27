CREATE TABLE ai_response_receipts (
  id TEXT PRIMARY KEY,
  actor TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE ai_reports (
  request_id TEXT PRIMARY KEY,
  reason TEXT NOT NULL CHECK (reason IN ('incorrect', 'unsafe', 'other')),
  reported_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
