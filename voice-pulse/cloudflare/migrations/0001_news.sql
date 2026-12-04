CREATE TABLE news_sources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  origin TEXT NOT NULL,
  feed_url TEXT NOT NULL UNIQUE,
  article_path TEXT NOT NULL,
  jurisdiction TEXT NOT NULL,
  usage_mode TEXT NOT NULL DEFAULT 'link_only' CHECK (usage_mode IN ('link_only', 'extract')),
  fetch_mode TEXT NOT NULL DEFAULT 'html' CHECK (fetch_mode IN ('html', 'browser')),
  permission_note TEXT,
  crawl_delay_seconds INTEGER NOT NULL DEFAULT 10 CHECK (crawl_delay_seconds BETWEEN 1 AND 60),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  etag TEXT,
  last_modified TEXT
);

CREATE TABLE news_articles (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES news_sources(id),
  canonical_url TEXT NOT NULL UNIQUE,
  pending_hash TEXT,
  published_hash TEXT,
  latest_window TEXT
);

CREATE TABLE news_versions (
  article_id TEXT NOT NULL REFERENCES news_articles(id),
  content_hash TEXT NOT NULL,
  title TEXT NOT NULL,
  published_at TEXT,
  fetched_at TEXT NOT NULL,
  approved_at TEXT,
  approved_by TEXT,
  extraction_status TEXT NOT NULL CHECK (extraction_status IN ('link_only', 'grounded')),
  evidence_json TEXT NOT NULL,
  issue_ids_json TEXT NOT NULL,
  PRIMARY KEY (article_id, content_hash)
);

CREATE TABLE news_feed_runs (
  source_id TEXT NOT NULL REFERENCES news_sources(id),
  window_start TEXT NOT NULL,
  selection_json TEXT,
  lease_until INTEGER NOT NULL DEFAULT 0,
  completed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (source_id, window_start)
);

CREATE TABLE news_host_pace (
  origin TEXT PRIMARY KEY,
  next_at_ms INTEGER NOT NULL
);

INSERT INTO news_sources (id, name, origin, feed_url, article_path, jurisdiction)
VALUES
  ('sccmo-press-releases', 'St. Charles County · General Press Releases', 'https://www.sccmo.org',
   'https://www.sccmo.org/RSSFeed.aspx?CID=SCCMO-General-Press-Releases-10&ModID=1',
   '/CivicAlerts.aspx', 'St. Charles County'),
  ('sccmo-community-development', 'St. Charles County · Community Development Public Notices', 'https://www.sccmo.org',
   'https://www.sccmo.org/RSSFeed.aspx?CID=SCCMO-Community-Development-Public-Notic-24&ModID=1',
   '/CivicAlerts.aspx', 'St. Charles County');
