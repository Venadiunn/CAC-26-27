CREATE TABLE issue_source_watches (
  id TEXT PRIMARY KEY,
  issue_id TEXT NOT NULL REFERENCES issue_baselines(issue_id),
  source_url TEXT NOT NULL,
  selector TEXT NOT NULL DEFAULT 'main',
  poll_hours INTEGER NOT NULL DEFAULT 12 CHECK (poll_hours IN (12, 168)),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  permission_note TEXT,
  observed_at TEXT,
  observed_status TEXT CHECK (observed_status IN ('ok', 'missing')),
  fingerprint TEXT,
  last_status TEXT CHECK (last_status IN ('ok', 'missing', 'manual')),
  last_checked_at TEXT,
  UNIQUE(issue_id, source_url),
  CHECK (enabled = 0 OR length(trim(coalesce(permission_note, ''))) > 0)
);

CREATE INDEX issue_source_due ON issue_source_watches(last_checked_at, id) WHERE enabled = 1;

CREATE TABLE issue_source_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  watch_id TEXT NOT NULL REFERENCES issue_source_watches(id),
  before_fingerprint TEXT,
  after_fingerprint TEXT,
  change_kind TEXT NOT NULL CHECK (change_kind IN ('content', 'missing', 'restored')),
  detected_at TEXT NOT NULL,
  resolution TEXT CHECK (resolution IN ('claim-reviewed', 'no-claim-change')),
  resolved_by TEXT,
  resolved_at TEXT
);

CREATE INDEX issue_source_changes_pending ON issue_source_changes(detected_at, id) WHERE resolution IS NULL;

CREATE TRIGGER register_issue_source_change
AFTER UPDATE OF fingerprint, observed_status ON issue_source_watches
WHEN NEW.observed_at IS NOT OLD.observed_at
AND (
  (NEW.observed_status = 'missing' AND OLD.observed_status IS NOT 'missing')
  OR (NEW.observed_status = 'ok' AND (OLD.observed_status = 'missing'
     OR (OLD.fingerprint IS NOT NULL AND NEW.fingerprint <> OLD.fingerprint)))
)
BEGIN
  INSERT INTO issue_source_changes (watch_id, before_fingerprint, after_fingerprint, change_kind, detected_at)
  VALUES (NEW.id, OLD.fingerprint, NEW.fingerprint,
    CASE WHEN NEW.observed_status = 'missing' THEN 'missing' WHEN OLD.observed_status = 'missing' THEN 'restored' ELSE 'content' END,
    NEW.observed_at);
END;
