ALTER TABLE public.tab_sessions
  ADD COLUMN IF NOT EXISTS position INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS tab_sessions_user_position_idx ON public.tab_sessions(user_id, position);

DROP TRIGGER IF EXISTS tab_sessions_touch ON public.tab_sessions;
CREATE TRIGGER tab_sessions_touch
BEFORE UPDATE ON public.tab_sessions
FOR EACH ROW EXECUTE FUNCTION public.tabnest_touch_updated_at();