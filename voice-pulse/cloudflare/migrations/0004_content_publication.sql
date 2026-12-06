-- Record each approved revision in the same transaction as the editorial decision.
CREATE TABLE content_publication_jobs (
  revision INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('news', 'issue')),
  item_id TEXT NOT NULL,
  version_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  projected_at TEXT,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  dead_lettered_at TEXT
);

CREATE INDEX content_publication_jobs_pending ON content_publication_jobs (revision) WHERE projected_at IS NULL;
CREATE INDEX content_publication_jobs_history ON content_publication_jobs (kind, item_id, revision);

CREATE TABLE news_withdrawals (
  decision_id TEXT PRIMARY KEY,
  article_id TEXT NOT NULL,
  version_hash TEXT NOT NULL,
  reviewer TEXT NOT NULL,
  reason TEXT NOT NULL,
  decided_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY (article_id, version_hash) REFERENCES news_versions (article_id, content_hash)
);

CREATE TRIGGER enqueue_news_publication
AFTER UPDATE OF published_hash ON news_articles
WHEN NEW.published_hash IS NOT OLD.published_hash
BEGIN
  SELECT RAISE(ABORT, 'Published news requires an approved version')
  WHERE NEW.published_hash IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM news_versions v WHERE v.article_id = NEW.id AND v.content_hash = NEW.published_hash
      AND v.approved_at IS NOT NULL AND v.rejected_at IS NULL
  );

  INSERT INTO content_publication_jobs (kind, item_id, version_hash)
  VALUES ('news', NEW.id, NEW.published_hash);
END;

-- Backfill existing public stories. Pending and rejected versions stay in the editorial store.
INSERT INTO content_publication_jobs (kind, item_id, version_hash, created_at)
SELECT 'news', a.id, a.published_hash, v.approved_at
FROM news_articles a
JOIN news_versions v ON v.article_id = a.id AND v.content_hash = a.published_hash
WHERE v.approved_at IS NOT NULL AND v.rejected_at IS NULL
ORDER BY v.approved_at, a.id;
