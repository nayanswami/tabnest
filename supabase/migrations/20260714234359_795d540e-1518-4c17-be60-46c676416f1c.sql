
ALTER TABLE public.tab_sessions
  ADD COLUMN IF NOT EXISTS share_id text UNIQUE,
  ADD COLUMN IF NOT EXISTS share_settings jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS tab_sessions_share_id_idx ON public.tab_sessions (share_id) WHERE share_id IS NOT NULL;

-- Allow anon to read a specific shared session (only when share_id is not null and not deleted).
GRANT SELECT ON public.tab_sessions TO anon;

DROP POLICY IF EXISTS "public shared sessions readable" ON public.tab_sessions;
CREATE POLICY "public shared sessions readable"
  ON public.tab_sessions
  FOR SELECT
  TO anon
  USING (share_id IS NOT NULL AND deleted_at IS NULL);
