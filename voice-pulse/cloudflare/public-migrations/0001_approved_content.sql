-- Apply only to the approved-content database. A null payload marks a withdrawal.
CREATE TABLE approved_content (
  kind TEXT NOT NULL CHECK (kind IN ('news', 'issue')),
  item_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  payload_json TEXT CHECK (payload_json IS NULL OR json_valid(payload_json)),
  released_at TEXT NOT NULL,
  PRIMARY KEY (kind, item_id)
);

CREATE INDEX approved_content_feed ON approved_content (
  kind, COALESCE(json_extract(payload_json, '$.publishedAt'), released_at) DESC, item_id
) WHERE payload_json IS NOT NULL;
