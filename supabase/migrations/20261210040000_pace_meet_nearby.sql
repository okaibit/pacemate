CREATE TABLE public.pace_meet_city_centres (
  country_code text NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  city_key text NOT NULL,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  PRIMARY KEY (country_code, city_key)
);

ALTER TABLE public.pace_meet_city_centres ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pace_meet_city_centres FROM anon, authenticated;

-- Only copy city centres with a known country. The main app's cache is keyed by city name alone.
INSERT INTO public.pace_meet_city_centres (country_code, city_key, latitude, longitude)
SELECT mapping.country_code, lower(c.display_name), c.latitude, c.longitude
FROM public.city_coordinates c JOIN (VALUES
  ('NG','lagos'),('NG','abuja'),('NG','port harcourt'),('GH','accra'),('KE','nairobi'),
  ('ZA','cape town'),('ZA','johannesburg'),('GB','london'),('FR','paris'),('DE','berlin'),
  ('PT','lisbon'),('PT','porto'),('ES','barcelona'),('ES','madrid'),('NL','amsterdam'),
  ('IT','rome'),('IE','dublin'),('TR','istanbul'),('AE','dubai'),('SG','singapore'),
  ('JP','tokyo'),('TH','bangkok'),('ID','bali'),('IN','mumbai'),('US','new york'),
  ('US','los angeles'),('CA','toronto'),('MX','mexico city'),('CO','medellin'),
  ('BR','sao paulo'),('AR','buenos aires'),('AU','sydney'),('AU','melbourne'),('NZ','auckland')
) AS mapping(country_code, city_key) USING (city_key)
ON CONFLICT DO NOTHING;

-- Approximate centres for the Lagos metro. Lekki uses the Lagos neighbourhood (Phase I).
-- https://mapcarta.com/N13235411954
-- https://en.wikipedia.org/wiki/Ikoyi
-- https://public-pages-files-2025.frontiersin.org/articles/1663269/file/data_sheet_1/1
INSERT INTO public.pace_meet_city_centres (country_code, city_key, latitude, longitude)
VALUES ('NG','lekki',6.4414,3.47047),('NG','lekki phase 1',6.4414,3.47047),
  ('NG','lekki phase i',6.4414,3.47047),('NG','ikoyi',6.450,3.433),
  ('NG','victoria island',6.43125,3.431438)
ON CONFLICT DO NOTHING;
