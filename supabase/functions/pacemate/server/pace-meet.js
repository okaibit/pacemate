import { isPaceMeetCountry } from '../pace-meet-countries.js';
import { EVENT_KINDS, canonCity } from '../options.js';

export class PaceMeetError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function text(value, max, label, min = 1) {
  const cleaned = typeof value === 'string' ? value.trim() : '';
  if (cleaned.length < min || cleaned.length > max) {
    throw new PaceMeetError(422, `${label} must be ${min}–${max} characters.`);
  }
  return cleaned;
}

export function cityName(value) {
  return canonCity(text(value, 60, 'City').replace(/\s+/g, ' '));
}

export function countryCode(value) {
  if (!isPaceMeetCountry(value)) throw new PaceMeetError(422, 'Choose a country.');
  return value;
}

export function activityName(value) {
  if (!EVENT_KINDS.includes(value)) throw new PaceMeetError(422, 'Choose an activity.');
  return value;
}

export function timeRange(start, end) {
  if (typeof start !== 'string' || typeof end !== 'string') throw new PaceMeetError(422, 'Choose a time.');
  const startsAt = new Date(start);
  const endsAt = new Date(end);
  if (!Number.isFinite(+startsAt) || !Number.isFinite(+endsAt) || endsAt <= startsAt ||
      +endsAt - +startsAt > 36 * 3600_000) throw new PaceMeetError(422, 'Choose a valid time window.');
  return [startsAt.toISOString(), endsAt.toISOString()];
}

export function planInput(body, now = Date.now()) {
  const { mode } = body;
  if (mode !== 'group' && mode !== 'partner') throw new PaceMeetError(422, 'Choose group or partner.');
  const [startsAt, endsAt] = timeRange(body.startsAt, body.endsAt);
  if (Date.parse(endsAt) <= now || Date.parse(startsAt) < now - 2 * 3600_000 ||
      Date.parse(startsAt) > now + 30 * 86400_000) throw new PaceMeetError(422, 'Choose an upcoming time.');
  return [mode, cityName(body.city), activityName(body.activity), text(body.title, 80, 'Title'),
    mode === 'group' ? text(body.place, 120, 'Meeting place') : '', text(body.note, 500, 'Details', 0),
    startsAt, endsAt, countryCode(body.country)];
}

export function guestToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function tokenHash(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) return null;
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}
