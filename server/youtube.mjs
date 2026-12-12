/**
 * @farmuskr 유튜브 최근 영상 (공개 RSS 피드).
 * 빌드할 때(scripts/fetch-youtube.mjs)와 사이트가 열릴 때(/api/youtube) 둘 다 이 코드를 씁니다.
 * 그래서 사이트를 다시 올리지 않아도 새로 올린 쇼츠가 30분 안에 화면에 붙습니다.
 */
export const CHANNEL_ID = "UCR1hyY0qsjYuBlv8gH3cf6w";
export const FEED_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`;
const CACHE_SECONDS = 30 * 60;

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
  return videos.slice(0, 15);
}

export async function fetchLatestVideos() {
  const res = await fetch(FEED_URL, { headers: { "user-agent": "FarmusSite/1.0" } });
  if (!res.ok) throw new Error(String(res.status));
  const videos = parseFeed(await res.text());
  if (videos.length === 0) throw new Error("empty feed");
  return videos;
}

/** GET /api/youtube : 최근 영상 목록(JSON). Cloudflare 캐시에 30분 보관합니다. */
export async function handleYouTube(request, ctx) {
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const key = new Request(new URL("/api/youtube", request.url).toString());
  const hit = await cache?.match(key);
  if (hit) return hit;
  try {
    const videos = await fetchLatestVideos();
    const res = new Response(JSON.stringify(videos), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": `public, max-age=${CACHE_SECONDS}`,
      },
    });
    if (cache) ctx?.waitUntil?.(cache.put(key, res.clone()));
    return res;
  } catch (error) {
    // 피드를 못 읽으면 화면은 빌드 때 받아 둔 목록을 그대로 둡니다.
    return new Response(JSON.stringify({ error: String(error?.message || error) }), {
      status: 502,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });
  }
}
