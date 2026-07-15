ALTER TABLE public.links
ADD COLUMN IF NOT EXISTS group_collapsed boolean;
