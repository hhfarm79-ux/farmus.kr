// Cloudflare Worker entry. Static pages come from ./dist (ASSETS);
// the board API, Instagram and post pages run here with the D1 database (DB).
// 화면 편집(/edit)으로 고친 글·사진은 페이지를 보낼 때 덮어씁니다 (server/page-edits.mjs).
import { onRequest as api } from "../functions/api/[[path]].js";
import { onRequest as instagram } from "../functions/api/instagram.js";
import { handleYouTube, refreshVideos, shouldRefresh } from "../server/youtube.mjs";
import { renderPostPage } from "../server/post-page.mjs";
import { readSession } from "../server/auth.mjs";
import { applyEdits, editLoginPage, loadEdits, pagePath } from "../server/page-edits.mjs";
import { pruneVisits, statsPage } from "../server/visits.mjs";
import { withRange } from "../server/video-range.mjs";

const NO_EDIT = /^\/(?:admin|edit-kit|_astro|media)(?:\/|$)/;

async function isAdmin(request, env) {
  const token = (request.headers.get("cookie") || "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("farmus_session="))
    ?.slice("farmus_session=".length);
  return Boolean(await readSession(env.SESSION_SECRET, token));
}

async function editPage(request, env, path) {
  const url = new URL(request.url);
  const target = path.slice("/edit".length) || "/";
  if (!(await isAdmin(request, env))) return editLoginPage(path + url.search);
  if (/^\/stats\/?$/.test(target)) return statsPage(); // 방문 통계
  if (/^\/story\/(p|n)\//.test(target) || NO_EDIT.test(target)) {
    return Response.redirect(new URL("/admin", url), 302); // 게시판 글은 /admin 에서 고칩니다.
  }
  const assetUrl = new URL(target, url);
  let res = await env.ASSETS.fetch(new Request(assetUrl));
  if (res.status >= 300 && res.status < 400) {
    const loc = res.headers.get("location");
    if (loc) {
      const to = new URL(loc, assetUrl);
      if (to.origin === url.origin) return Response.redirect(new URL("/edit" + to.pathname + to.search, url), 302);
    }
    return res;
  }
  const p = pagePath(target);
  return applyEdits(res, await loadEdits(env.DB, p), { editMode: true, path: p });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    const base = { request, env, waitUntil: (p) => ctx.waitUntil(p) };

    if (path === "/api/instagram") return instagram({ ...base, params: {} });
    if (path === "/api/youtube") return handleYouTube(request, env, ctx);
    if (path.startsWith("/api/")) {
      const rest = path.slice("/api/".length).split("/").filter(Boolean);
      return api({ ...base, params: { path: rest } });
    }
    const post = path.match(/^\/story\/(p|n)\/([^/]+)\/?$/);
    if (post) {
      return renderPostPage({ ...base, params: { slug: post[2] } }, post[1] === "n" ? "notice" : "story");
    }
    if ((path === "/edit" || path.startsWith("/edit/")) && request.method === "GET") {
      return editPage(request, env, path);
    }
    if (path.startsWith("/video/")) return withRange(request, await env.ASSETS.fetch(request));
    if (request.method !== "GET" || NO_EDIT.test(path)) return env.ASSETS.fetch(request);
    // 고친 내용이 바뀌어도 브라우저가 옛 페이지(304)를 쓰지 않도록 조건부 요청 머리글은 뺍니다.
    const headers = new Headers(request.headers);
    headers.delete("if-none-match");
    headers.delete("if-modified-since");
    const res = await env.ASSETS.fetch(new Request(request.url, { headers }));
    if (res.status !== 200) return res;
    if (!(res.headers.get("content-type") || "").includes("text/html")) return res;
    return applyEdits(res, await loadEdits(env.DB, pagePath(path)));
  },

  // 예약 작업(wrangler.toml [triggers]): 1분마다 유튜브 최근 영상을 새로 받아 D1에 저장합니다.
  // 방문자가 없어도 목록이 최신으로 유지되고, 유튜브가 잠깐 막혀도 마지막 성공 목록이 남습니다.
  // API 키 없이 RSS만 쓸 때는 shouldRefresh 가 10분에 한 번으로 줄입니다.
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(
      (async () => {
        if (await shouldRefresh(env)) await refreshVideos(env);
      })().catch((error) => console.error("youtube cron:", error?.message || error)),
    );
    // 하루 한 번(한국 시간 새벽 4시) 오래된 방문 기록을 지웁니다.
    const at = new Date(controller.scheduledTime);
    if (env.DB && at.getUTCHours() === 19 && at.getUTCMinutes() === 0) {
      ctx.waitUntil(pruneVisits(env.DB).catch((error) => console.error("visits prune:", error?.message || error)));
    }
  },
};
