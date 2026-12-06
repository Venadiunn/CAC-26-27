CREATE TABLE news_official_indexes (
  source_id TEXT PRIMARY KEY REFERENCES news_sources(id),
  adapter TEXT NOT NULL UNIQUE,
  poll_hours INTEGER NOT NULL CHECK (poll_hours IN (2, 12)),
  baseline_at TEXT,
  baseline_json TEXT CHECK (baseline_json IS NULL OR json_valid(baseline_json))
);

-- These sources remain disabled until their metadata-only intake is approved.
INSERT INTO news_sources (id, name, origin, feed_url, article_path, jurisdiction, enabled)
VALUES
  ('dese-board', 'Missouri State Board of Education', 'https://dese.mo.gov', 'https://dese.mo.gov/state-board-education/agendas-minutes-recordings', '/state-board-education/', 'Missouri', 0),
  ('dese-finance', 'Missouri DESE School Finance', 'https://dese.mo.gov', 'https://dese.mo.gov/school-finance-memos', '/school-finance-memos', 'Missouri', 0),
  ('dnr-notices', 'Missouri DNR Public Notices', 'https://dnr.mo.gov', 'https://dnr.mo.gov/public-notices-comments', '/calendar/event/', 'Missouri', 0),
  ('dnr-calendar', 'Missouri DNR Calendar', 'https://dnr.mo.gov', 'https://dnr.mo.gov/calendar', '/calendar/event/', 'Missouri', 0),
  ('ded-broadband', 'Missouri DED Office of Broadband Development', 'https://ded.mo.gov', 'https://ded.mo.gov/programs/community/broadband-equity-access-and-deployment-bead-program', '/media/pdf/', 'Missouri', 0);

INSERT INTO news_official_indexes (source_id, adapter, poll_hours)
VALUES ('dese-board', 'dese-board', 12), ('dese-finance', 'dese-finance', 12), ('dnr-notices', 'dnr-notices', 2),
  ('dnr-calendar', 'dnr-calendar', 2), ('mo-dmh', 'dmh-commission', 2), ('ded-broadband', 'ded-broadband', 12),
  ('mo-sos', 'sos-register', 2);
