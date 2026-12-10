import { isPaceMeetCountry } from "./supabase/functions/pacemate/pace-meet-countries.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const response = url.pathname === "/pace-meet-location"
      ? Response.json({
        city: typeof request.cf?.city === "string" ? request.cf.city : null,
        country: isPaceMeetCountry(request.cf?.country) ? request.cf.country : null,
      }, {
        headers: { "Cache-Control": "private, no-store" },
      })
      : await env.ASSETS.fetch(request);
    if (url.hostname === env.PRODUCTION_HOSTNAME?.trim().toLowerCase()) {
      return response;
    }

    const preview = new Response(response.body, response);
    preview.headers.set("X-Robots-Tag", "noindex, nofollow");
    return preview;
  },
};
