ALTER TABLE news_feed_runs ADD COLUMN outcome TEXT NOT NULL DEFAULT 'unknown'
  CHECK (outcome IN ('unknown', 'success', 'manual_review', 'retrying'));
ALTER TABLE news_feed_runs ADD COLUMN reason TEXT;
ALTER TABLE news_feed_runs ADD COLUMN finished_at TEXT;
