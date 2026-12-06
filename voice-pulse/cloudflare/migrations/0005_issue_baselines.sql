-- Preserve the bundled guide and its stable ID without assigning a new verification date.
CREATE TABLE issue_baselines (
  issue_id TEXT PRIMARY KEY,
  version_hash TEXT NOT NULL,
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  imported_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TRIGGER enqueue_issue_baseline_publication
AFTER INSERT ON issue_baselines
BEGIN
  INSERT INTO content_publication_jobs (kind, item_id, version_hash, created_at)
  VALUES ('issue', NEW.issue_id, NEW.version_hash, NEW.imported_at);
END;
