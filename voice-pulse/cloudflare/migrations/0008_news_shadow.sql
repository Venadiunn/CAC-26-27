CREATE TABLE news_queue_observations (
  article_id TEXT NOT NULL,
  version_hash TEXT NOT NULL,
  queued_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (article_id, version_hash),
  FOREIGN KEY (article_id, version_hash) REFERENCES news_versions(article_id, content_hash)
);

CREATE INDEX news_queue_observed_at ON news_queue_observations(queued_at, article_id, version_hash);

CREATE TRIGGER record_news_queue_entry
AFTER UPDATE OF pending_hash ON news_articles
WHEN NEW.pending_hash IS NOT NULL AND NEW.pending_hash IS NOT OLD.pending_hash
BEGIN
  INSERT OR IGNORE INTO news_queue_observations (article_id, version_hash)
  VALUES (NEW.id, NEW.pending_hash);
END;
