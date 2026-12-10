import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../worker.js";

const env = {
  PRODUCTION_HOSTNAME: "pacemate.example",
  ASSETS: { fetch: () => Response.redirect("https://pacemate.example/sessions", 302) },
};

test("the production hostname receives the original asset response", async () => {
  const result = await worker.fetch(new Request("https://pacemate.example/sessions"), env);
  assert.equal(result.headers.get("X-Robots-Tag"), null);
  assert.equal(result.status, 302);
});

test("preview and unconfigured hostnames receive a noindex header", async () => {
  for (const [host, production] of [["preview.pacemate.example", env.PRODUCTION_HOSTNAME], ["pacemate.example", undefined]]) {
    const result = await worker.fetch(new Request(`https://${host}/sessions`), { ...env, PRODUCTION_HOSTNAME: production });
    assert.equal(result.headers.get("X-Robots-Tag"), "noindex, nofollow");
    assert.equal(result.headers.get("Location"), "https://pacemate.example/sessions");
    assert.equal(result.status, 302);
  }
});

test("Wrangler invokes the Worker first for static assets", () => {
  const config = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
  assert.equal(config.main, "worker.js");
  assert.equal(config.assets.binding, "ASSETS");
  assert.equal(config.assets.run_worker_first, true);
});

test("PaceMeet IP suggestion returns only city and country and does not cache it", async () => {
  const request = new Request("https://pacemate.example/pace-meet-location");
  request.cf = { city: "Lagos", country: "NG", latitude: "6.5", longitude: "3.3" };
  const response = await worker.fetch(request, env);
  assert.deepEqual(await response.json(), { city: "Lagos", country: "NG" });
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  const noCity = await worker.fetch(new Request("https://pacemate.example/pace-meet-location"), env);
  assert.deepEqual(await noCity.json(), { city: null, country: null });
});
