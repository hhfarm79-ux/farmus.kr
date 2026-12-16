/**
 * Refresh the latest @farmuskr uploads at build time.
 * If the network is unavailable, the committed src/data/youtube.json stays as-is.
 * 사이트가 열려 있는 동안에는 /api/youtube 가 같은 피드를 다시 읽어 새 영상을 붙입니다.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fetchLatestVideos } from "../server/youtube.mjs";

const file = path.resolve(import.meta.dirname, "../src/data/youtube.json");

try {
  const { videos } = await fetchLatestVideos(process.env);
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
