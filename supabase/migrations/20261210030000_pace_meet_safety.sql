ALTER TABLE public.pace_meet_guests ADD COLUMN suspended_at timestamptz;

CREATE TABLE public.pace_meet_blocks (
  blocker_id uuid NOT NULL REFERENCES public.pace_meet_guests(id),
  blocked_id uuid NOT NULL REFERENCES public.pace_meet_guests(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX pace_meet_blocks_reverse ON public.pace_meet_blocks (blocked_id, blocker_id);

CREATE TABLE public.pace_meet_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES public.pace_meet_guests(id),
  reported_id uuid NOT NULL REFERENCES public.pace_meet_guests(id),
  plan_id uuid REFERENCES public.pace_meet_plans(id),
  request_id uuid REFERENCES public.pace_meet_requests(id),
  message_id bigint REFERENCES public.pace_meet_messages(id),
  reason text NOT NULL CHECK (reason IN ('Harassment', 'Spam or scam', 'Threats or safety', 'Inappropriate content', 'Other')),
  details text NOT NULL DEFAULT '' CHECK (char_length(details) <= 500),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed')),
  resolution text,
  reviewed_by text REFERENCES public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (reporter_id <> reported_id),
  CHECK ((plan_id IS NULL) <> (request_id IS NULL)),
  CHECK (plan_id IS NULL OR message_id IS NOT NULL)
);
CREATE INDEX pace_meet_reports_queue ON public.pace_meet_reports (status, created_at DESC);
CREATE INDEX pace_meet_reports_reporter ON public.pace_meet_reports (reporter_id, created_at DESC);
CREATE UNIQUE INDEX pace_meet_reports_message_once ON public.pace_meet_reports (reporter_id, message_id)
  WHERE message_id IS NOT NULL;
CREATE UNIQUE INDEX pace_meet_reports_thread_once ON public.pace_meet_reports (reporter_id, request_id)
  WHERE message_id IS NULL;

ALTER TABLE public.pace_meet_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pace_meet_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pace_meet_blocks, public.pace_meet_reports FROM anon, authenticated;
