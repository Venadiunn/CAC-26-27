-- Use the regular-session action-date index. Keep intake off until the index has a recorded crawl decision.
UPDATE news_sources
SET feed_url = 'https://www.senate.mo.gov/BillTracking/Actions/DailyActions?session=R&year=2027',
  article_path = '/BillTracking/', enabled = 0, permission_note = NULL, etag = NULL, last_modified = NULL
WHERE id = 'mo-senate';

INSERT INTO news_official_indexes (source_id, adapter, poll_hours)
VALUES ('mo-senate', 'senate-daily-actions', 2);
