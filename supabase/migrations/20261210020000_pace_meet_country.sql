-- Existing plans cannot be safely assigned a country from the city name alone.
ALTER TABLE public.pace_meet_plans
  ADD COLUMN country_code text CHECK (country_code ~ '^[A-Z]{2}$');

ALTER TABLE public.pace_meet_guests
  ADD COLUMN country_code text CHECK (country_code ~ '^[A-Z]{2}$');

CREATE INDEX pace_meet_plans_country_city ON public.pace_meet_plans (country_code, lower(city), ends_at)
  WHERE cancelled_at IS NULL;
