ALTER TABLE news_sources ADD COLUMN publisher_kind TEXT NOT NULL DEFAULT 'official'
  CHECK (publisher_kind IN ('official', 'reporting'));
ALTER TABLE news_sources ADD COLUMN discovery_note TEXT;

ALTER TABLE news_versions ADD COLUMN intake_kind TEXT NOT NULL DEFAULT 'feed'
  CHECK (intake_kind IN ('feed', 'submitted', 'search'));
ALTER TABLE news_versions ADD COLUMN relevance_score INTEGER NOT NULL DEFAULT 0 CHECK (relevance_score BETWEEN 0 AND 8);
ALTER TABLE news_versions ADD COLUMN group_key TEXT;
ALTER TABLE news_versions ADD COLUMN review_json TEXT;
ALTER TABLE news_versions ADD COLUMN rejected_at TEXT;
ALTER TABLE news_versions ADD COLUMN rejected_by TEXT;
ALTER TABLE news_versions ADD COLUMN rejection_reason TEXT;
ALTER TABLE news_versions ADD COLUMN intake_hints_json TEXT;

CREATE INDEX news_version_group ON news_versions (group_key) WHERE group_key IS NOT NULL;
CREATE INDEX news_source_origin ON news_sources (origin);

CREATE TABLE news_discovery_runs (
  day TEXT NOT NULL,
  category TEXT NOT NULL,
  issue_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('started', 'complete', 'failed')),
  candidate_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, category)
);

-- These are publisher profiles, not additional RSS subscriptions. Article bodies
-- remain link-only until their permitted uses have been recorded separately.
INSERT INTO news_sources
  (id, name, origin, feed_url, article_path, jurisdiction, enabled, publisher_kind)
VALUES
  ('mo-dese', 'Missouri Department of Elementary and Secondary Education', 'https://dese.mo.gov',
   'https://dese.mo.gov/communications/news-releases', '/communications/news-releases/', 'Missouri', 0, 'official'),
  ('mo-dese-board', 'Missouri Department of Elementary and Secondary Education', 'https://dese.mo.gov',
   'https://dese.mo.gov/state-board-education', '/state-board-education/', 'Missouri', 0, 'official'),
  ('mo-senate', 'Missouri Senate', 'https://www.senate.mo.gov',
   'https://www.senate.mo.gov/SenateHome', '/BillTracking/', 'Missouri', 0, 'official'),
  ('mo-house', 'Missouri House of Representatives', 'https://house.mo.gov',
   'https://house.mo.gov/', '/', 'Missouri', 0, 'official'),
  ('mo-sos', 'Missouri Secretary of State', 'https://www.sos.mo.gov',
   'https://www.sos.mo.gov/adrules/moreg/moreg', '/adrules/', 'Missouri', 0, 'official'),
  ('mo-dnr', 'Missouri Department of Natural Resources', 'https://dnr.mo.gov',
   'https://dnr.mo.gov/', '/', 'Missouri', 0, 'official'),
  ('mo-dhss', 'Missouri Department of Health and Senior Services', 'https://health.mo.gov',
   'https://health.mo.gov/', '/', 'Missouri', 0, 'official'),
  ('mo-dmh', 'Missouri Department of Mental Health', 'https://dmh.mo.gov',
   'https://dmh.mo.gov/about/commission/meeting-information', '/media/pdf/', 'Missouri', 0, 'official'),
  ('mo-ded', 'Missouri Department of Economic Development', 'https://ded.mo.gov',
   'https://ded.mo.gov/office-broadband-development/office-broadband-development', '/programs/community/', 'Missouri', 0, 'official'),
  ('mo-governor', 'Office of the Missouri Governor', 'https://governor.mo.gov',
   'https://governor.mo.gov/media', '/press-releases/archive/', 'Missouri', 0, 'official'),
  ('mo-dot', 'Missouri Department of Transportation', 'https://www.modot.org',
   'https://www.modot.org/meeting-datesagendas', '/', 'Missouri', 0, 'official'),
  ('mo-kcur', 'KCUR', 'https://www.kcur.org', 'https://www.kcur.org/', '/', 'Missouri', 0, 'reporting'),
  ('mo-stlpr', 'St. Louis Public Radio', 'https://www.stlpr.org', 'https://www.stlpr.org/', '/', 'Missouri', 0, 'reporting'),
  ('mo-independent', 'Missouri Independent', 'https://missouriindependent.com',
   'https://missouriindependent.com/', '/', 'Missouri', 0, 'reporting'),
  ('nbc-news', 'NBC News', 'https://www.nbcnews.com', 'https://www.nbcnews.com/', '/', 'Missouri', 0, 'reporting'),
  ('bbc-news', 'BBC News', 'https://www.bbc.com', 'https://www.bbc.com/news', '/news/', 'Missouri', 0, 'reporting'),
  ('ap-news', 'Associated Press', 'https://apnews.com', 'https://apnews.com/', '/', 'Missouri', 0, 'reporting');

UPDATE news_sources SET article_path = '/calendar/event/' WHERE id = 'mo-dnr';
UPDATE news_sources
SET discovery_note = 'Public agency page metadata and link only. Public paths checked against publisher robots.txt on 2026-12-04.'
WHERE id IN ('mo-dese', 'mo-dese-board', 'mo-senate', 'mo-sos', 'mo-dnr');
