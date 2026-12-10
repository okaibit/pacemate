import worker from "./worker.js";

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);

    // Make the standalone PaceMeet experience the entry point for this Worker.
    if (url.pathname === "/" || url.pathname === "") {
      url.pathname = "/pace-meet";
      return Response.redirect(url, 302);
    }

    return worker.fetch(request, env, context);
  },
};
