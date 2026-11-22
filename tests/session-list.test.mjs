import test from "node:test";
import assert from "node:assert/strict";
import { defaultSessionCity, isExampleSession, sessionDetails } from "../src/session-list.js";

const cities = [
  { city: "London", timezone: "Europe/London" },
  { city: "Dublin", timezone: "Europe/Dublin" },
  { city: "Paris", coordinates: [48.8566, 2.3522] },
];

test("session filters prefer the timezone city, then the nearest city with sessions", () => {
  const names = cities.map(item => item.city);
  assert.equal(defaultSessionCity(names, cities, "Europe/London"), "London");
  assert.equal(defaultSessionCity(["Dublin", "Paris"], cities, "Europe/London"), "Paris");
  assert.equal(defaultSessionCity(["Mexico City"], [], "America/Mexico_City"), "Mexico City");
});

test("session filters stay worldwide without enough location information", () => {
  assert.equal(defaultSessionCity(["Dublin"], cities, "UTC"), "");
  assert.equal(defaultSessionCity([], cities, "Europe/London"), "");
});

test("example sessions omit organiser details and real sessions omit blank fields", () => {
  const example = { host: null, pace: "Easy" };
  assert.equal(isExampleSession(example), true);
  assert.equal(sessionDetails(example), "");
  assert.equal(sessionDetails({ isExample: false, organiserName: "Jo", distance: "5 km", pace: "", level: "  " }), "Jo · 5 km");
  assert.equal(sessionDetails({ host: { name: "Jo" }, pace: "6 min/km", level: "Beginner" }), "Jo · 6 min/km · Beginner");
});
