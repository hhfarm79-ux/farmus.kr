/**
 * @farmuskr 유튜브 최근 영상.
 *
 * 2026-12 장애 정리: 유튜브의 공개 RSS 피드(feeds/videos.xml)는 데이터센터(Cloudflare 등)에서 읽으면
 * 404·500을 자주 돌려줍니다. 예전 코드는 방문자가 올 때마다 그 피드를 읽고, 실패하면 "배포할 때 받아 둔 목록"으로
 * 되돌아가서 새 영상이 멈춘 것처럼 보였습니다.
 *
 * 지금은 이렇게 동작합니다.
 * 1. Worker 예약 작업(wrangler.toml [triggers])이 15분마다 영상을 새로 받아 D1(youtube_cache)에 저장합니다.
 * 2. 받는 순서: YouTube Data API(YOUTUBE_API_KEY 비밀이 있으면) → RSS(채널) → RSS(업로드 재생목록). 한 곳이 막혀도 다음으로 넘어갑니다.
 * 3. /api/youtube 는 D1에 저장된 "마지막으로 성공한 목록"을 돌려줍니다. 유튜브가 잠깐 막혀도 화면은 최신 목록을 유지합니다.
 * 4. 저장된 목록이 오래됐으면(20분 이상) 방문 때도 한 번 더 새로 받습니다.
 * 5. 응답 머리글 x-youtube-updated / x-youtube-source / x-youtube-error 로 언제·어디서 받았는지 확인할 수 있습니다.
 */
export const CHANNEL_ID = "UCR1hyY0qsjYuBlv8gH3cf6w";
const UPLOADS_PLAYLIST = `UU${CHANNEL_ID.slice(2)}`;
export const FEED_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`;
const FEED_URLS = [FEED_URL, `https://www.youtube.com/feeds/videos.xml?playlist_id=${UPLOADS_PLAYLIST}`];
const MAX_VIDEOS = 15;
const EDGE_CACHE_SECONDS = 5 * 60;
const STALE_MS = 20 * 60 * 1000;
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const unescape = (s) =>
  s
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");

export function parseFeed(xml) {
  const videos = [];
  for (const entry of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const block = entry[1];
    const id = block.match(/<yt:videoId>([^<]+)/)?.[1];
    const title = block.match(/<title>([^<]+)/)?.[1];
    const published = block.match(/<published>([^<]+)/)?.[1]?.slice(0, 10) || "";
    // 피드의 링크가 /shorts/ 이면 세로(9:16) 쇼츠, watch?v= 이면 가로(16:9) 일반 영상입니다.
    const link = block.match(/<link rel="alternate" href="([^"]+)"/)?.[1] || "";
    if (!id || !title) continue;
    videos.push({ id, title: unescape(title), published, short: !link || link.includes("/shorts/") });
  }
  return videos.slice(0, MAX_VIDEOS);
}

async function fetchWithTimeout(url, init = {}, ms = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fromRss(url) {
  let last = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchWithTimeout(url, {
        headers: { "user-agent": BROWSER_UA, "accept-language": "ko-KR,ko;q=0.9", accept: "application/atom+xml,application/xml,text/xml" },
        cf: { cacheTtl: 0 },
      });
      if (!res.ok) throw new Error(`rss ${res.status}`);
      const videos = parseFeed(await res.text());
      if (!videos.length) throw new Error("rss empty");
      return videos;
    } catch (error) {
      last = String(error?.message || error);
    }
  }
  throw new Error(last);
}

/** ISO 8601 길이(PT1M5S)를 초로 */
function seconds(duration = "") {
  const m = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
}

/** 쇼츠 주소가 그대로 열리면(200) 쇼츠, 일반 영상 주소로 넘기면(303) 가로 영상입니다. */
async function isShortUrl(id) {
  try {
    const res = await fetchWithTimeout(`https://www.youtube.com/shorts/${id}`, { method: "HEAD", redirect: "manual", headers: { "user-agent": BROWSER_UA } }, 4000);
    if (res.status === 200) return true;
    if (res.status >= 300 && res.status < 400) return false;
  } catch {
    /* 확인 못 하면 길이로 판단 */
  }
  return null;
}

async function fromDataApi(key) {
  const api = "https://www.googleapis.com/youtube/v3";
  const list = await fetchWithTimeout(`${api}/playlistItems?part=snippet&maxResults=${MAX_VIDEOS}&playlistId=${UPLOADS_PLAYLIST}&key=${encodeURIComponent(key)}`);
  if (!list.ok) throw new Error(`api ${list.status}`);
  const items = (await list.json()).items || [];
  const ids = items.map((it) => it.snippet?.resourceId?.videoId).filter(Boolean);
  if (!ids.length) throw new Error("api empty");
  const detail = await fetchWithTimeout(`${api}/videos?part=contentDetails,snippet&id=${ids.join(",")}&key=${encodeURIComponent(key)}`);
  const info = new Map(detail.ok ? ((await detail.json()).items || []).map((v) => [v.id, v]) : []);
  const videos = await Promise.all(
    items.map(async (it) => {
      const id = it.snippet?.resourceId?.videoId;
      const v = info.get(id);
      if (!id || it.snippet?.title === "Private video" || it.snippet?.title === "Deleted video") return null;
      const length = seconds(v?.contentDetails?.duration);
      const short = (await isShortUrl(id)) ?? (length > 0 && length <= 180);
      const published = (v?.snippet?.publishedAt || it.contentDetails?.videoPublishedAt || it.snippet?.publishedAt || "").slice(0, 10);
      return { id, title: v?.snippet?.title || it.snippet.title, published, short };
    }),
  );
  return videos.filter(Boolean).sort((a, b) => b.published.localeCompare(a.published));
}

/** 여러 경로를 차례로 시도해서 최신 목록을 받습니다. 모두 실패하면 이유를 모아 던집니다. */
export async function fetchLatestVideos(env = {}) {
  const errors = [];
  const sources = [];
  if (env.YOUTUBE_API_KEY) sources.push(["api", () => fromDataApi(env.YOUTUBE_API_KEY)]);
  FEED_URLS.forEach((url, i) => sources.push([i ? "rss-playlist" : "rss", () => fromRss(url)]));
  for (const [name, load] of sources) {
    try {
      const videos = await load();
      if (videos.length) return { videos, source: name };
    } catch (error) {
      errors.push(`${name}: ${error?.message || error}`);
    }
  }
  throw new Error(errors.join("; ") || "no source");
}

/* ---------- D1 저장소: 마지막으로 성공한 목록 ---------- */

async function ensureTable(db) {
  await db
    .prepare("CREATE TABLE IF NOT EXISTS youtube_cache (id INTEGER PRIMARY KEY CHECK (id = 1), videos TEXT NOT NULL, source TEXT, fetched_at INTEGER NOT NULL, error TEXT, error_at INTEGER)")
    .run();
}

export async function readStored(db) {
  if (!db) return null;
  try {
    await ensureTable(db);
    const row = await db.prepare("SELECT videos, source, fetched_at, error, error_at FROM youtube_cache WHERE id = 1").first();
    if (!row) return null;
    return { videos: JSON.parse(row.videos), source: row.source, fetchedAt: row.fetched_at, error: row.error, errorAt: row.error_at };
  } catch {
    return null;
  }
}

/**
 * 새로 받아서 저장합니다. 실패하면 이전 목록은 그대로 두고 실패 이유만 기록합니다.
 * 돌려주는 값은 화면에 쓸 목록(새것 또는 이전 것)입니다.
 */
export async function refreshVideos(env = {}) {
  const db = env.DB;
  try {
    const { videos, source } = await fetchLatestVideos(env);
    if (db) {
      await ensureTable(db);
      await db
        .prepare("INSERT INTO youtube_cache (id, videos, source, fetched_at, error, error_at) VALUES (1, ?, ?, ?, NULL, NULL) ON CONFLICT(id) DO UPDATE SET videos = excluded.videos, source = excluded.source, fetched_at = excluded.fetched_at, error = NULL, error_at = NULL")
        .bind(JSON.stringify(videos), source, Date.now())
        .run();
    }
    return { videos, source, fetchedAt: Date.now() };
  } catch (error) {
    const message = String(error?.message || error).slice(0, 500);
    console.error("youtube refresh failed:", message);
    if (db) {
      try {
        await ensureTable(db);
        await db.prepare("UPDATE youtube_cache SET error = ?, error_at = ? WHERE id = 1").bind(message, Date.now()).run();
      } catch {
        /* 기록 실패는 무시 */
      }
    }
    const stored = await readStored(db);
    if (stored) return { ...stored, error: message };
    throw new Error(message);
  }
}

function respond(data) {
  // 새로 받기에 실패한 응답은 1분만 보관해서, 곧 다시 시도하되 유튜브를 몰아치지 않게 합니다.
  const ttl = data.error ? 60 : EDGE_CACHE_SECONDS;
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": `public, max-age=${ttl}`,
    "x-youtube-source": data.source || "",
    "x-youtube-updated": data.fetchedAt ? new Date(data.fetchedAt).toISOString() : "",
  };
  if (data.error) headers["x-youtube-error"] = data.error.replace(/[^\x20-\x7e]/g, "?").slice(0, 300);
  return new Response(JSON.stringify(data.videos), { headers });
}

/** GET /api/youtube : 최근 영상 목록(JSON 배열). */
export async function handleYouTube(request, env = {}, ctx) {
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const key = new Request(new URL("/api/youtube", request.url).toString());
  const hit = await cache?.match(key);
  if (hit) return hit;

  let data = await readStored(env.DB);
  if (!data || Date.now() - data.fetchedAt > STALE_MS) {
    try {
      data = await refreshVideos(env);
    } catch (error) {
      // 저장된 목록도, 새 목록도 없으면 화면은 빌드 때 받아 둔 목록을 그대로 둡니다.
      return new Response(JSON.stringify({ error: String(error?.message || error) }), {
        status: 502,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      });
    }
  }
  const res = respond(data);
  if (cache) ctx?.waitUntil?.(cache.put(key, res.clone()));
  return res;
}
