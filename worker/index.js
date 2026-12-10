// Cloudflare Worker entry. Static pages come from ./dist (ASSETS);
// the board API, Instagram and post pages run here with the D1 database (DB).
import { onRequest as api } from "../functions/api/[[path]].js";
import { onRequest as instagram } from "../functions/api/instagram.js";
import { renderPostPage } from "../server/post-page.mjs";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    const base = { request, env, waitUntil: (p) => ctx.waitUntil(p) };

    if (path === "/api/instagram") return instagram({ ...base, params: {} });
    if (path.startsWith("/api/")) {
      const rest = path.slice("/api/".length).split("/").filter(Boolean);
      return api({ ...base, params: { path: rest } });
    }
    const post = path.match(/^\/story\/(p|n)\/([^/]+)\/?$/);
    if (post) {
      return renderPostPage({ ...base, params: { slug: post[2] } }, post[1] === "n" ? "notice" : "story");
    }
    return env.ASSETS.fetch(request);
  },
};
