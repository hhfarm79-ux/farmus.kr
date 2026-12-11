/**
 * Refresh the latest @farmuskr uploads at build time.
 * If the network is unavailable, the committed src/data/youtube.json stays as-is.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const file = path.resolve(import.meta.dirname, "../src/data/youtube.json");
const endpoint = "https://www.youtube.com/feeds/videos.xml?channel_id=UCR1hyY0qsjYuBlv8gH3cf6w";

try {
  const res = await fetch(endpoint, { headers: { "user-agent": "FarmusSite/1.0" } });
  if (!res.ok) throw new Error(String(res.status));
  const xml = await res.text();
  const videos = [];
  for (const entry of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const block = entry[1];
    const id = block.match(/<yt:videoId>([^<]+)/)?.[1];
    const title = block.match(/<title>([^<]+)/)?.[1];
    const published = block.match(/<published>([^<]+)/)?.[1]?.slice(0, 10) || "";
    // 피드의 링크가 /shorts/ 이면 세로(9:16) 쇼츠, watch?v= 이면 가로(16:9) 일반 영상입니다.
    const link = block.match(/<link rel="alternate" href="([^"]+)"/)?.[1] || "";
    if (!id || !title) continue;
    videos.push({
      id,
      title: title
        .replaceAll("&quot;", '"')
        .replaceAll("&amp;", "&")
        .replaceAll("&#39;", "'")
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">"),
      published,
      short: !link || link.includes("/shorts/"),
    });
  }
  if (videos.length === 0) throw new Error("empty feed");
  await writeFile(file, JSON.stringify(videos.slice(0, 15), null, 2) + "\n");
  console.log(`youtube: ${videos.length} videos`);
} catch (error) {
  try {
    JSON.parse(await readFile(file, "utf8"));
    console.log(`youtube: kept existing file (${error.message})`);
  } catch {
    console.error("youtube: no feed and no fallback");
    process.exit(1);
  }
}
