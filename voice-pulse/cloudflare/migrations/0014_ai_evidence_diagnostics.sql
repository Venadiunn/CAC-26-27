-- Fixed categories only; never retain generated source IDs, prompts or provider payloads.
ALTER TABLE ai_failures ADD COLUMN diagnostic TEXT CHECK (
  diagnostic IS NULL OR diagnostic IN (
    'invalid_source_ids', 'too_many_source_ids', 'unknown_source_id',
    'invalid_evidence_status', 'missing_citation'
  )
);
