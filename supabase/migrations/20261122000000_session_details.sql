ALTER TABLE public.events
  ADD COLUMN pace text NOT NULL DEFAULT '',
  ADD COLUMN distance text NOT NULL DEFAULT '',
  ADD COLUMN level text NOT NULL DEFAULT '';
