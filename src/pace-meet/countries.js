import { isPaceMeetCountry, paceMeetCountries } from '../../supabase/functions/pacemate/pace-meet-countries.js';

const names = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames('en', { type: 'region' }) : null;
export function countryLabel(code) {
  return isPaceMeetCountry(code) ? (names?.of(code) || code) : '';
}

export const countryOptions = paceMeetCountries
  .map(code => ({ code, name: countryLabel(code) }))
  .sort((a, b) => a.name.localeCompare(b.name, 'en'));
