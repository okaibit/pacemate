CREATE TABLE public.pace_meet_guests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text UNIQUE NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 32),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.pace_meet_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.pace_meet_guests(id),
  mode text NOT NULL CHECK (mode IN ('group', 'partner')),
  city text NOT NULL,
  activity text NOT NULL,
  title text NOT NULL,
  place text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  created_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz
);
CREATE INDEX pace_meet_plans_location ON public.pace_meet_plans (lower(city), activity, ends_at) WHERE cancelled_at IS NULL;
CREATE INDEX pace_meet_plans_owner ON public.pace_meet_plans (owner_id, created_at DESC);

CREATE TABLE public.pace_meet_attendees (
  plan_id uuid NOT NULL REFERENCES public.pace_meet_plans(id),
  guest_id uuid NOT NULL REFERENCES public.pace_meet_guests(id),
  PRIMARY KEY (plan_id, guest_id)
);
CREATE INDEX pace_meet_attendees_guest ON public.pace_meet_attendees (guest_id);

CREATE TABLE public.pace_meet_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES public.pace_meet_plans(id),
  sender_id uuid NOT NULL REFERENCES public.pace_meet_guests(id),
  recipient_id uuid NOT NULL REFERENCES public.pace_meet_guests(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (sender_id <> recipient_id),
  UNIQUE (plan_id, sender_id)
);
CREATE INDEX pace_meet_requests_sender ON public.pace_meet_requests (sender_id, created_at DESC);
CREATE INDEX pace_meet_requests_recipient ON public.pace_meet_requests (recipient_id, created_at DESC);

CREATE TABLE public.pace_meet_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  plan_id uuid REFERENCES public.pace_meet_plans(id),
  request_id uuid REFERENCES public.pace_meet_requests(id),
  sender_id uuid NOT NULL REFERENCES public.pace_meet_guests(id),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((plan_id IS NULL) <> (request_id IS NULL))
);
CREATE INDEX pace_meet_messages_plan ON public.pace_meet_messages (plan_id, id DESC);
CREATE INDEX pace_meet_messages_request ON public.pace_meet_messages (request_id, id DESC);
CREATE INDEX pace_meet_messages_sender ON public.pace_meet_messages (sender_id, created_at DESC);

ALTER TABLE public.pace_meet_guests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pace_meet_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pace_meet_attendees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pace_meet_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pace_meet_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pace_meet_guests, public.pace_meet_plans, public.pace_meet_attendees,
  public.pace_meet_requests, public.pace_meet_messages FROM anon, authenticated;
