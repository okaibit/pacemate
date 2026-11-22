export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);
    if (new URL(request.url).hostname === env.PRODUCTION_HOSTNAME?.trim().toLowerCase()) {
      return response;
    }

    const preview = new Response(response.body, response);
    preview.headers.set("X-Robots-Tag", "noindex, nofollow");
    return preview;
  },
};
