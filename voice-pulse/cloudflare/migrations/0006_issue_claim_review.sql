CREATE TABLE issue_claim_proposals (
  id TEXT PRIMARY KEY,
  issue_id TEXT NOT NULL REFERENCES issue_baselines(issue_id),
  base_hash TEXT NOT NULL,
  claim_id TEXT NOT NULL,
  previous_json TEXT CHECK (previous_json IS NULL OR json_valid(previous_json)),
  proposed_json TEXT CHECK (proposed_json IS NULL OR json_valid(proposed_json)),
  submitted_by TEXT NOT NULL,
  submitted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  decision TEXT CHECK (decision IN ('approved', 'rejected')),
  decided_by TEXT,
  decided_at TEXT,
  reason TEXT,
  release_json TEXT CHECK (release_json IS NULL OR json_valid(release_json)),
  CHECK (previous_json IS NOT NULL OR proposed_json IS NOT NULL),
  CHECK (decision IS NOT 'approved' OR release_json IS NOT NULL)
);

CREATE INDEX issue_claim_pending ON issue_claim_proposals(submitted_at, id) WHERE decision IS NULL;

CREATE TRIGGER enqueue_approved_issue_change
AFTER UPDATE OF decision ON issue_claim_proposals
WHEN OLD.decision IS NULL AND NEW.decision = 'approved'
BEGIN
  INSERT INTO content_publication_jobs (kind, item_id, version_hash, created_at)
  VALUES ('issue', NEW.issue_id, NEW.id, NEW.decided_at);
END;
