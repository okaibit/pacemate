import { rows } from './feature-db.ts';

// Seeded centres work without a provider. An optional provider fills gaps in
// the country-scoped cache using city-level lookups only.
export async function cachePaceMeetCentre(city: string, country: string) {
  const provider = Deno.env.get('PACEMATE_GEOCODING_URL');
  if (!provider) return;

  try {
    const key = city.toLowerCase();
    const [known] = await rows(`SELECT 1 FROM public.pace_meet_city_centres
      WHERE country_code=$1 AND city_key=$2`, [country, key]);
    if (known) return;

    const lease = await rows(`INSERT INTO public.feature_limits(key,hits,updated_at) VALUES('provider:geocoding',1,now())
      ON CONFLICT(key) DO UPDATE SET updated_at=now()
      WHERE feature_limits.updated_at<now()-interval '1 second' RETURNING key`);
    if (!lease.length) return;

    const url = new URL(provider);
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('limit', '1');
    url.searchParams.set('city', city);
    url.searchParams.set('countrycodes', country.toLowerCase());
    url.searchParams.set('addressdetails', '1');
    const response = await fetch(url, {
      headers: { 'User-Agent': 'Pacemate/1.0 (trypacemate@gmail.com)' },
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) return;
    const [place] = await response.json();
    if (place?.address?.country_code?.toUpperCase() !== country || place.lat == null || place.lon == null) return;
    const latitude = Number(place.lat), longitude = Number(place.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return;
    await rows(`INSERT INTO public.pace_meet_city_centres(country_code,city_key,latitude,longitude)
      VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`, [country, key, latitude, longitude]);
  } catch {
    // Plans in the selected city still work when distance data is unavailable.
  }
}
