import {cityKey} from "../supabase/functions/pacemate/server/validation.js";
import timezoneCoordinates from "./session-timezones.json" with { type: "json" };

// IANA zone.tab gives representative coordinates when a timezone covers several cities.
export function defaultSessionCity(cities, cityDetails = [], timezone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const guess = cityKey(timezone.split("/").at(-1).replaceAll("_", " "));
  const exact = cities.find(city => cityKey(city) === guess);
  if (exact) return exact;

  const origin = timezoneCoordinates[timezone];
  if (!origin) return "";

  const radians = degrees => degrees * Math.PI / 180;
  const [lat, lon] = origin.map(radians);
  let nearest = "";
  let shortest = Infinity;
  for (const candidate of cityDetails) {
    if (!cities.includes(candidate.city)) continue;
    const point = candidate.coordinates ?? timezoneCoordinates[candidate.timezone];
    if (!point) continue;
    const [otherLat, otherLon] = point.map(radians);
    const distance = Math.sin((otherLat - lat) / 2) ** 2 +
      Math.cos(lat) * Math.cos(otherLat) * Math.sin((otherLon - lon) / 2) ** 2;
    if (distance < shortest) {
      shortest = distance;
      nearest = candidate.city;
    }
  }
  return nearest;
}

export const isExampleSession = session => session.isExample ?? !session.host;

export function sessionDetails(session) {
  if (isExampleSession(session)) return "";
  return [session.organiserName ?? session.host?.name, session.pace, session.distance, session.level]
    .map(value => value?.trim()).filter(Boolean).join(" · ");
}
