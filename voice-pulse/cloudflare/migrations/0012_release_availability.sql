CREATE TABLE release_availability (
  origin TEXT NOT NULL,
  slot_start TEXT NOT NULL,
  trigger_kind TEXT NOT NULL CHECK (trigger_kind IN ('scheduled', 'manual')),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  results_json TEXT CHECK (results_json IS NULL OR json_valid(results_json)),
  PRIMARY KEY (origin, slot_start, trigger_kind)
);
