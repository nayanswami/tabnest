ALTER TABLE public.tab_sessions
ADD COLUMN IF NOT EXISTS deleted_at timestamp with time zone;

CREATE INDEX IF NOT EXISTS tab_sessions_active_user_position_idx
ON public.tab_sessions (user_id, position, created_at DESC)
WHERE deleted_at IS NULL;