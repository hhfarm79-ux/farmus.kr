/**
 * @farmuskr 유튜브 최근 영상.
 *
 * 2026-12 장애 정리: 유튜브의 공개 RSS 피드(feeds/videos.xml)는 데이터센터(Cloudflare 등)에서 읽으면
 * 404·500을 자주 돌려줍니다. 예전 코드는 방문자가 올 때마다 그 피드를 읽고, 실패하면 "배포할 때 받아 둔 목록"으로
 * 되돌아가서 새 영상이 멈춘 것처럼 보였습니다.
 *
 * 지금은 이렇게 동작합니다.
 * 1. Worker 예약 작업(wrangler.toml [triggers])이 1분마다 영상을 새로 받아 D1(youtube_cache)에 저장합니다.
 *    (API 키가 없어 RSS만 쓸 때는 유튜브를 몰아치지 않도록 10분에 한 번만 받습니다. shouldRefresh 참고)
 * 2. 받는 순서: YouTube Data API(YOUTUBE_API_KEY 비밀이 있으면) → RSS(채널) → RSS(업로드 재생목록). 한 곳이 막혀도 다음으로 넘어갑니다.
 * 3. /api/youtube 는 D1에 저장된 "마지막으로 성공한 목록"을 돌려줍니다. 유튜브가 잠깐 막혀도 화면은 최신 목록을 유지합니다.
 * 4. 저장된 목록이 오래됐으면(3분 이상, 예약 작업이 멈춘 경우) 방문 때도 한 번 더 새로 받습니다.
 * 5. 한 시간에 한 번 채널 전체를 훑어 D1(youtube_archive)에 따로 보관하고, 최근 목록 뒤에 붙여 내보냅니다.
 *    2026-12-30: 최근 15개만 받아서, 새 영상이 올라올 때마다 청년여수 영상이 화면에서 밀려나던 문제를 고쳤습니다.
 * 6. 응답 머리글 x-youtube-updated / x-youtube-source / x-youtube-error 로 언제·어디서 받았는지 확인할 수 있습니다.
 */
export const CHANNEL_ID = "UCR1hyY0qsjYuBlv8gH3cf6w";
const UPLOADS_PLAYLIST = `UU${CHANNEL_ID.slice(2)}`;
export const FEED_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`;
const FEED_URLS = [FEED_URL, `https://www.youtube.com/feeds/videos.xml?playlist_id=${UPLOADS_PLAYLIST}`];
const PAGE_SIZE = 50; // Data API 한 번에 받는 최대 개수. 15개든 50개든 할당량은 같습니다.
const ARCHIVE_PAGES = 20; // 채널 전체를 훑을 때 최대 쪽수 (영상 1,000개)
const ARCHIVE_INTERVAL_MS = 60 * 60 * 1000;
/** 화면에서 제목으로 골라 보여 주는 영상. 아무리 오래돼도 목록에 남깁니다 (src/lib/story.ts 의 YEOSU_RE, AIROM_RE 와 같은 말). */
const KEEP_RE = /청년여수|[Aa][Ii][Rr][Oo][Mm]|에어롬|에어하우스/;
// 2026-12-23: 새 영상이 다른 사이트보다 늦게 붙던 문제. 예전엔 15분 예약 + 가장자리 5분 보관이라 최대 20분 늦었습니다.
// 지금은 1분 예약 + 가장자리 1분 보관이라 새 영상은 보통 2분 안에 화면에 붙습니다.
// Data API 할당량: 1번에 2(목록 1 + 상세 1) × 하루 1,440번 = 2,880, 채널 전체 훑기는 한 시간에 쪽마다 2. 무료 10,000.
const EDGE_CACHE_SECONDS = 60;
const STALE_MS = 3 * 60 * 1000;
const RSS_ONLY_INTERVAL_MS = 10 * 60 * 1000;
const CACHE_VERSION = "3";
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const unescape = (s) =>
  s
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");

/*
 * ---------- 쇼츠(세로) / 가로 영상 구분 ----------
 *
 * 2026-12 재발 정리: 예전에는 Data API 경로에서 "youtube.com/shorts/<id> 를 HEAD로 열어 보고 넘어가면(3xx) 가로"로
 * 판단했습니다. 그런데 Cloudflare 같은 데이터센터에서 열면 유튜브가 동의·로봇 확인 페이지로 넘겨 버려서(3xx)
 * 모든 쇼츠가 가로(short:false)로 저장됐고, 화면에 쇼츠가 16:9 넓은 칸 + 흐린 양옆으로 나왔습니다.
 *
 * 지금은 유튜브가 직접 알려 주는 값만 믿습니다.
 *  1. Data API 의 플레이어 크기(embedWidth/embedHeight): 세로가 더 길면 쇼츠, 가로가 더 길면 가로 영상.
 *  2. Data API 의 길이: 3분이 넘으면 쇼츠가 될 수 없으므로 가로 영상.
 *  3. RSS 피드의 링크: /shorts/ 면 쇼츠, watch?v= 면 가로 영상.
 *  4. 아무것도 모르면 쇼츠(이 채널은 대부분 쇼츠)로 둡니다. 모르는 영상을 넓은 칸으로 만들지 않습니다.
 * 그리고 마지막 안전장치(guardShorts): 목록 전체가 가로로 나오면 구분이 고장 난 것으로 보고,
 * 플레이어 크기·길이로 확인된 것만 가로로 남기고 나머지는 쇼츠로 되돌립니다.
 */
const SHORTS_MAX_SECONDS = 180;

/** 영상 하나의 신호들로 쇼츠 여부와 근거를 정합니다. 순수 함수(테스트용). */
export function classify({ width, height, duration, link } = {}) {
  if (width > 0 && height > 0 && width !== height) return { short: height > width, by: "size" };
  if (duration > SHORTS_MAX_SECONDS) return { short: false, by: "length" };
  if (link?.includes("/shorts/")) return { short: true, by: "rss" };
  if (link?.includes("watch?v=")) return { short: false, by: "rss" };
  return { short: true, by: "default" };
}

/**
 * 안전장치: 영상이 5개 이상인데 전부 가로로 나왔다면 구분이 고장 난 것입니다(이 채널은 대부분 쇼츠).
 * 플레이어 크기·길이로 확인된 가로 영상만 남기고 나머지는 쇼츠로 되돌립니다.
 * 돌려주는 값: { videos, warning }
 */
export function guardShorts(videos, by = new Map()) {
  if (videos.length < 5 || videos.some((v) => v.short !== false)) return { videos, warning: "" };
  const fixed = videos.map((v) => (["size", "length"].includes(by.get(v.id)) ? v : { ...v, short: true }));
  const reset = fixed.filter((v) => v.short).length;
  return { videos: fixed, warning: reset ? `all ${videos.length} videos were wide; reset ${reset} to short` : "" };
}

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
    const { short, by } = classify({ link });
    videos.push({ id, title: unescape(title), published, short, by });
  }
  return videos;
}

/**
 * 최근 목록 뒤에 보관해 둔 지난 영상을 붙입니다. 순수 함수(테스트용).
 * - 최근 목록의 기간 안인데 최근 목록에 없는 영상은 채널에서 지웠거나 비공개로 바꾼 것이므로 뺍니다.
 * - 전체는 최근 PAGE_SIZE개까지, 청년여수·에어롬 영상(KEEP_RE)은 개수와 관계없이 모두 남깁니다.
 */
export function mergeVideos(recent, archive = []) {
  if (!recent.length) return archive;
  const ids = new Set(recent.map((v) => v.id));
  const oldest = recent.reduce((min, v) => (v.published < min ? v.published : min), recent[0].published);
  const older = archive.filter((v) => !ids.has(v.id) && v.published <= oldest);
  return [...recent, ...older]
    .sort((a, b) => b.published.localeCompare(a.published))
    .filter((v, i) => i < PAGE_SIZE || KEEP_RE.test(v.title));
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

/** 업로드 목록 한 쪽(최대 50개). 돌려주는 값: { videos, next } */
async function apiPage(key, pageToken = "") {
  const api = "https://www.googleapis.com/youtube/v3";
  const list = await fetchWithTimeout(
    `${api}/playlistItems?part=snippet&maxResults=${PAGE_SIZE}&playlistId=${UPLOADS_PLAYLIST}&key=${encodeURIComponent(key)}${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`,
  );
  if (!list.ok) throw new Error(`api ${list.status}`);
  const page = await list.json();
  const items = page.items || [];
  const ids = items.map((it) => it.snippet?.resourceId?.videoId).filter(Boolean);
  if (!ids.length) throw new Error("api empty");
  // player + maxWidth 를 주면 embedWidth/embedHeight 가 영상의 실제 가로세로 비율로 옵니다.
  const [detail, rss] = await Promise.all([
    fetchWithTimeout(`${api}/videos?part=contentDetails,snippet,player&maxWidth=400&id=${ids.join(",")}&key=${encodeURIComponent(key)}`),
    pageToken ? [] : fromRss(FEED_URL).catch(() => []), // RSS에는 최근 15개만 있습니다.
  ]);
  const info = new Map(detail.ok ? ((await detail.json()).items || []).map((v) => [v.id, v]) : []);
  const links = new Map(rss.map((v) => [v.id, v.short ? `/shorts/${v.id}` : `watch?v=${v.id}`]));
  const videos = items.map((it) => {
    const id = it.snippet?.resourceId?.videoId;
    const v = info.get(id);
    if (!id || it.snippet?.title === "Private video" || it.snippet?.title === "Deleted video") return null;
    const { short, by } = classify({
      width: Number(v?.player?.embedWidth) || 0,
      height: Number(v?.player?.embedHeight) || 0,
      duration: seconds(v?.contentDetails?.duration),
      link: links.get(id),
    });
    const published = (v?.snippet?.publishedAt || it.contentDetails?.videoPublishedAt || it.snippet?.publishedAt || "").slice(0, 10);
    return { id, title: v?.snippet?.title || it.snippet.title, published, short, by };
  });
  return { videos: videos.filter(Boolean).sort((a, b) => b.published.localeCompare(a.published)), next: page.nextPageToken || "" };
}

const fromDataApi = async (key) => (await apiPage(key)).videos;

/** 채널에 올라온 영상 전체. 한 쪽이라도 실패하면 던져서, 일부만 받은 목록을 저장하지 않습니다. */
export async function fetchAllVideos(key) {
  const all = [];
  let token = "";
  for (let i = 0; i < ARCHIVE_PAGES; i++) {
    const { videos, next } = await apiPage(key, token);
    all.push(...videos.map(({ by: _, ...v }) => v));
    if (!next) break;
    token = next;
  }
  return all;
}

/** 여러 경로를 차례로 시도해서 최신 목록을 받습니다. 모두 실패하면 이유를 모아 던집니다. */
export async function fetchLatestVideos(env = {}) {
  const errors = [];
  const sources = [];
  if (env.YOUTUBE_API_KEY) sources.push(["api", () => fromDataApi(env.YOUTUBE_API_KEY)]);
  FEED_URLS.forEach((url, i) => sources.push([i ? "rss-playlist" : "rss", () => fromRss(url)]));
  for (const [name, load] of sources) {
    try {
      const loaded = await load();
      if (!loaded.length) continue;
      const by = new Map(loaded.map((v) => [v.id, v.by]));
      const { videos, warning } = guardShorts(loaded.map(({ by: _, ...v }) => v), by);
      if (warning) console.error("youtube shorts guard:", warning);
      return { videos, source: name, warning };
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

async function readArchive(db) {
  if (!db) return null;
  try {
    await db.prepare("CREATE TABLE IF NOT EXISTS youtube_archive (id INTEGER PRIMARY KEY CHECK (id = 1), videos TEXT NOT NULL, scanned_at INTEGER NOT NULL)").run();
    const row = await db.prepare("SELECT videos, scanned_at FROM youtube_archive WHERE id = 1").first();
    return row ? { videos: JSON.parse(row.videos), scannedAt: row.scanned_at } : null;
  } catch {
    return null;
  }
}

/** 지난 영상 보관 목록. 한 시간이 지났으면 새로 훑고, 실패하면 이전 보관 목록을 그대로 씁니다. */
async function loadArchive(env) {
  const stored = await readArchive(env.DB);
  const fresh = stored && Date.now() - stored.scannedAt < ARCHIVE_INTERVAL_MS;
  if (!env.DB || !env.YOUTUBE_API_KEY || fresh) return stored?.videos || [];
  try {
    const videos = await fetchAllVideos(env.YOUTUBE_API_KEY);
    await env.DB
      .prepare("INSERT INTO youtube_archive (id, videos, scanned_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET videos = excluded.videos, scanned_at = excluded.scanned_at")
      .bind(JSON.stringify(videos), Date.now())
      .run();
    return videos;
  } catch (error) {
    console.error("youtube archive failed:", error?.message || error);
    return stored?.videos || [];
  }
}

/** 예약 작업이 이번에 새로 받을지. API 키가 있으면 매번, RSS만 쓰면 10분에 한 번. */
export async function shouldRefresh(env = {}, now = Date.now()) {
  if (env.YOUTUBE_API_KEY) return true;
  const stored = await readStored(env.DB);
  return !stored || now - Math.max(stored.fetchedAt || 0, stored.errorAt || 0) >= RSS_ONLY_INTERVAL_MS - 30 * 1000;
}

/**
 * 새로 받아서 저장합니다. 실패하면 이전 목록은 그대로 두고 실패 이유만 기록합니다.
 * 돌려주는 값은 화면에 쓸 목록(새것 또는 이전 것)입니다.
 */
export async function refreshVideos(env = {}) {
  const db = env.DB;
  try {
    const { videos: recent, source, warning } = await fetchLatestVideos(env);
    const videos = mergeVideos(recent, await loadArchive(env));
    if (db) {
      await ensureTable(db);
      await db
        .prepare("INSERT INTO youtube_cache (id, videos, source, fetched_at, error, error_at) VALUES (1, ?, ?, ?, NULL, NULL) ON CONFLICT(id) DO UPDATE SET videos = excluded.videos, source = excluded.source, fetched_at = excluded.fetched_at, error = NULL, error_at = NULL")
        .bind(JSON.stringify(videos), source, Date.now())
        .run();
    }
    return { videos, source, warning, fetchedAt: Date.now() };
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
    // 브라우저(특히 휴대폰)는 매번 새로 확인하고(max-age=0), 보관은 Cloudflare 가장자리에서만(s-maxage) 합니다.
    // 예전엔 휴대폰 브라우저가 옛 목록을 몇 분씩 들고 있어서 PC와 화면이 달랐습니다.
    "cache-control": `public, max-age=0, must-revalidate, s-maxage=${ttl}`,
    "x-youtube-source": data.source || "",
    "x-youtube-updated": data.fetchedAt ? new Date(data.fetchedAt).toISOString() : "",
  };
  const shorts = data.videos.filter((v) => v.short !== false).length;
  headers["x-youtube-shorts"] = `${shorts}/${data.videos.length}`;
  if (data.warning) headers["x-youtube-warning"] = data.warning.slice(0, 300);
  if (data.error) headers["x-youtube-error"] = data.error.replace(/[^\x20-\x7e]/g, "?").slice(0, 300);
  return new Response(JSON.stringify(data.videos), { headers });
}

/** GET /api/youtube : 최근 영상 목록(JSON 배열). */
export async function handleYouTube(request, env = {}, ctx) {
  const cache = typeof caches !== "undefined" ? caches.default : null;
  // 판정 방식이 바뀌면 CACHE_VERSION 을 올려서, 가장자리에 남은 옛 목록을 바로 버립니다.
  const key = new Request(new URL(`/api/youtube?cache=${CACHE_VERSION}`, request.url).toString());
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
  // 예전에 잘못 저장된 목록(전부 가로)도 바로 바로잡아서 내보냅니다.
  const guarded = guardShorts(data.videos);
  if (guarded.warning) data = { ...data, videos: guarded.videos, warning: data.warning || guarded.warning };
  const res = respond(data);
  if (cache) ctx?.waitUntil?.(cache.put(key, res.clone()));
  return res;
}
