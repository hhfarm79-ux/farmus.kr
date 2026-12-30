/**
 * Refresh the latest @farmuskr uploads at build time.
 * If the network is unavailable, the committed src/data/youtube.json stays as-is.
 * 사이트가 열려 있는 동안에는 /api/youtube 가 같은 피드를 다시 읽어 새 영상을 붙입니다.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fetchLatestVideos, mergeVideos } from "../server/youtube.mjs";

const file = path.resolve(import.meta.dirname, "../src/data/youtube.json");

try {
  const { videos: recent } = await fetchLatestVideos(process.env);
  // API 키가 없으면 최근 15개만 오므로, 전에 받아 둔 지난 영상을 뒤에 이어 붙입니다.
  const before = await readFile(file, "utf8").then(JSON.parse).catch(() => []);
  const videos = mergeVideos(recent, before);
  await writeFile(file, JSON.stringify(videos, null, 2) + "\n");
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
