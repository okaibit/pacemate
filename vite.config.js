import { defineConfig, loadEnv } from "vite";
import vue from "@vitejs/plugin-vue";
import { FAQ, DEFAULT_TITLE, DEFAULT_DESCRIPTION, structuredData } from "./src/seo.js";
import prerenderPages from "./scripts/prerender-pages.mjs";

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Adds JSON-LD and a plain-HTML summary inside #app. Vue replaces the summary
// on load; crawlers and AI bots that don't run JavaScript still read it.
function seo() {
  return {
    name: "pacemate-seo",
    transformIndexHtml(html) {
      const json = JSON.stringify(structuredData()).replace(/</g, "\\u003c");
      const faq = FAQ.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join("");
      const fallback = `<main class="prerender"><h1>${esc(DEFAULT_TITLE)}</h1><p>${esc(DEFAULT_DESCRIPTION)}</p>` +
        `<p><a href="/signup">Join free</a> · <a href="/login">Log in</a> · <a href="/safety">Safety</a> · <a href="/help">Help</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></p>` +
        `<h2>Frequently asked questions</h2>${faq}</main>`;
      return html
        .replace("</head>", `<script type="application/ld+json">${json}</script>\n</head>`)
        .replace('<div id="app"></div>', `<div id="app">${fallback}</div>`);
    },
  };
}

export default defineConfig(({ command, mode }) => {
  const config = { plugins: [vue(), seo(), prerenderPages()] };
  if (command !== "serve") return config;

  const env = loadEnv(mode, process.cwd(), "VITE_");
  const upstream = env.VITE_API_URL || (env.VITE_SUPABASE_URL && new URL(
    "/functions/v1/pacemate", env.VITE_SUPABASE_URL,
  ).href);
  if (!upstream) return config;

  const endpoint = new URL(upstream);
  const prefix = "/_pacemate-api";
  const upstreamPath = endpoint.pathname.replace(/\/$/, "");
  return {
    ...config,
    define: { "import.meta.env.VITE_PACEMATE_DEV_PROXY": JSON.stringify(prefix) },
    server: {
      proxy: {
        [`^${prefix}/api/`]: {
          target: endpoint.origin,
          changeOrigin: true,
          rewrite: path => upstreamPath + path.slice(prefix.length),
          configure(proxy) {
            // A same-origin browser request is forwarded as a server-to-server call.
            proxy.on("proxyReq", request => request.removeHeader("origin"));
          },
        },
      },
    },
  };
});
