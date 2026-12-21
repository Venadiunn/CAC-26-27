-- Additive migration. Existing clients do not need this table.
CREATE TABLE public.civic_interests (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  topics text[] NOT NULL DEFAULT '{}',
  CONSTRAINT known_topics CHECK (
    cardinality(topics) <= 5 AND
    topics <@ ARRAY['education','mental-health','technology','environment','government']::text[]
  )
);

ALTER TABLE public.civic_interests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.civic_interests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.civic_interests TO authenticated;
CREATE POLICY "Account owns its civic interests" ON public.civic_interests
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
