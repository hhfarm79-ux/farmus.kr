/**
 * 실제 사이트 점검: www.farmus.kr/api/youtube 가 쇼츠를 쇼츠로 내보내는지 유튜브 RSS와 맞춰 봅니다.
 * 유튜브 RSS 링크가 /shorts/ 인데 사이트가 short:false(넓은 칸)로 내보내면 실패합니다.
 * GitHub Actions(.github/workflows/youtube-shorts-check.yml)가 6시간마다 돌려서, 실패하면 메일로 알려 줍니다.
 * 직접 실행: node scripts/check-youtube-shorts.mjs
 */
import { FEED_URL, parseFeed } from "../server/youtube.mjs";

const SITE = process.env.SITE_URL || "https://www.farmus.kr";

const siteRes = await fetch(`${SITE}/api/youtube?check=${Date.now()}`);
if (!siteRes.ok) throw new Error(`site /api/youtube ${siteRes.status}`);
const site = await siteRes.json();
console.log(`site: ${site.length} videos, shorts ${siteRes.headers.get("x-youtube-shorts")}, source ${siteRes.headers.get("x-youtube-source")}`);
const warning = siteRes.headers.get("x-youtube-warning");
if (warning) console.log(`site warning: ${warning}`);

const feedRes = await fetch(FEED_URL);
if (!feedRes.ok) {
  console.log(`youtube rss ${feedRes.status}: 비교 생략`);
  process.exit(0);
}
const truth = new Map(parseFeed(await feedRes.text()).map((v) => [v.id, v.short]));

const wrong = site.filter((v) => truth.has(v.id) && truth.get(v.id) !== (v.short !== false));
for (const v of wrong) console.error(`틀림: ${v.id} "${v.title}" 사이트=${v.short === false ? "가로" : "쇼츠"} 유튜브=${truth.get(v.id) ? "쇼츠" : "가로"}`);
if (wrong.length) {
  console.error(`쇼츠/가로 구분이 ${wrong.length}개 틀렸습니다.`);
  process.exit(1);
}
console.log("ok: 쇼츠/가로 구분이 유튜브와 같습니다.");
