// 방문 기록: 페이지가 열릴 때 /api/visit 로 한 줄씩 받아 D1(visits)에 저장하고, /edit/stats 에서 통계로 보여 줍니다.
//  - 쿠키를 쓰지 않고 IP 주소도 저장하지 않습니다. 같은 날 같은 사람만 구분하는, 날마다 바뀌는 암호값만 남깁니다.
//  - 검색 로봇, 관리자로 로그인한 브라우저, 미리보기 주소(*.workers.dev)의 방문은 세지 않습니다.
import { json } from "./posts.mjs";
import { pagePath } from "./page-edits.mjs";

const DAY_MS = 86400000;
const KST_MS = 9 * 3600000;
const KEEP_DAYS = 400;
const MAX_PER_DAY = 300; // 한 사람이 하루에 남길 수 있는 기록 수
export const RANGES = [7, 30, 90, 365];

const CREATE = [
  "CREATE TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL, at INTEGER NOT NULL, visitor TEXT NOT NULL, path TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', ref TEXT NOT NULL DEFAULT '', device TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '')",
  "CREATE INDEX IF NOT EXISTS idx_visits_day ON visits (day, visitor)",
];

// 모든 페이지에 들어가는 짧은 기록 코드. 편집 화면(/edit)에서는 보내지 않습니다.
export const VISIT_SCRIPT = `(()=>{if(/^\\/(edit|admin)(\\/|$)/.test(location.pathname)||navigator.webdriver||!navigator.sendBeacon)return;
const send=()=>navigator.sendBeacon("/api/visit",JSON.stringify({path:location.pathname,title:document.title,ref:document.referrer}));
document.prerendering?document.addEventListener("prerenderingchange",send,{once:true}):send()})()`;

// 한국 시간 날짜 (YYYY-MM-DD)
export const kstDay = (ms) => new Date(ms + KST_MS).toISOString().slice(0, 10);

export const isBot = (ua) =>
  !ua || /bot|crawl|spider|slurp|yeti|daum\/|facebookexternalhit|kakaotalk-scrap|preview|headless|lighthouse|python|curl|wget|axios|okhttp|go-http/i.test(ua);

export function deviceOf(ua) {
  if (/ipad|tablet|android(?!.*mobile)/i.test(ua)) return "tablet";
  return /mobi|iphone|android/i.test(ua) ? "mobile" : "pc";
}

const bareHost = (host) => host.toLowerCase().replace(/^(www|m)\./, "");

// 들어온 곳: '' = 직접 들어옴, 'internal' = 사이트 안에서 이동, 그 밖에는 사이트 주소(호스트)
export function refOf(referrer, host) {
  let url;
  try {
    url = new URL(String(referrer || ""));
  } catch {
    return "";
  }
  if (url.protocol === "android-app:") return url.hostname.slice(0, 100);
  if (!/^https?:$/.test(url.protocol)) return "";
  return bareHost(url.hostname) === bareHost(host) ? "internal" : bareHost(url.hostname).slice(0, 100);
}

async function visitorId(secret, day, ip, ua) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(`visit|${day}|${ip}|${ua}`));
  return [...new Uint8Array(sig).slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const noTable = (e) => /no such table/i.test(String(e?.message));

// 접속 국가(country) 칸이 생기기 전에 만든 표라면 칸을 더하고 한 번 더 합니다.
async function withCountry(db, run) {
  try {
    return await run();
  } catch (e) {
    if (!/no such column: "?country|no column named country/i.test(String(e?.message))) throw e;
  }
  try {
    await db.prepare("ALTER TABLE visits ADD COLUMN country TEXT NOT NULL DEFAULT ''").run();
  } catch (e) {
    if (!/duplicate column/i.test(String(e?.message))) throw e; // 동시에 온 다른 요청이 먼저 더했습니다.
  }
  return run();
}

// 접속한 나라: Cloudflare가 알려 주는 두 글자 코드. 'T1' = 토르(익명 접속), 'XX' = 알 수 없음
export function countryOf(request) {
  const code = String(request.cf?.country || request.headers.get("cf-ipcountry") || "").toUpperCase();
  return /^[A-Z][A-Z0-9]$/.test(code) ? code : "XX";
}

// POST /api/visit
export async function recordVisit(request, env, { admin, ip, now = Date.now() }) {
  const done = () => new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  const host = new URL(request.url).hostname;
  const ua = request.headers.get("user-agent") || "";
  if (admin || !env.SESSION_SECRET || host.endsWith(".workers.dev") || isBot(ua)) return done();
  const raw = await request.text();
  if (raw.length > 5000) return done();
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return done();
  }
  let path = String(body?.path || "");
  if (!path.startsWith("/") || path.startsWith("//")) return done();
  try {
    path = decodeURIComponent(path);
  } catch {
    // 풀 수 없는 주소는 그대로 둡니다.
  }
  path = pagePath(path).slice(0, 200);
  const title = String(body.title || "").split(" | 팜어스")[0].split(" — ")[0].trim().slice(0, 120);
  const day = kstDay(now);
  const visitor = await visitorId(env.SESSION_SECRET, day, ip, ua);
  const insert = () =>
    env.DB.prepare(
      "INSERT INTO visits (day, at, visitor, path, title, ref, device, country) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?9 WHERE (SELECT COUNT(*) FROM visits WHERE day = ?1 AND visitor = ?3) < ?8",
    )
      .bind(day, now, visitor, path, title, refOf(body.ref, host), deviceOf(ua), MAX_PER_DAY, countryOf(request))
      .run();
  try {
    await withCountry(env.DB, insert);
  } catch (e) {
    if (!noTable(e)) throw e;
    for (const sql of CREATE) await env.DB.prepare(sql).run();
    await insert();
  }
  return done();
}

// GET /api/admin/stats?days=30
// 방문자는 '하루에 한 사람 = 1명'으로 세고, 여러 날은 날마다의 방문자를 더합니다.
export async function visitStats(db, daysParam, now = Date.now()) {
  const days = RANGES.includes(Number(daysParam)) ? Number(daysParam) : 30;
  const today = kstDay(now);
  const from = kstDay(now - (days - 1) * DAY_MS);
  const prevFrom = kstDay(now - (2 * days - 1) * DAY_MS);
  const out = { ok: true, days, today, from, since: null, series: [], previous: null, pages: [], refs: [], devices: [], countries: [], countrySince: null, recent: [] };
  try {
    const q = (sql, ...args) => db.prepare(sql).bind(...args);
    const [first, series, prev, pages, refs, devices, recent, countries, countryFirst] = (
      await withCountry(db, () => db.batch([
        q("SELECT MIN(day) AS day FROM visits"),
        q("SELECT day, COUNT(*) AS views, COUNT(DISTINCT visitor) AS visitors FROM visits WHERE day >= ? GROUP BY day ORDER BY day", from),
        q("SELECT COUNT(*) AS views, COUNT(DISTINCT day || visitor) AS visitors FROM visits WHERE day >= ? AND day < ?", prevFrom, from),
        // MAX(at) 과 함께 고른 title 은 가장 최근 기록의 제목입니다 (SQLite).
        q("SELECT path, title, MAX(at) AS last, COUNT(*) AS views, COUNT(DISTINCT day || visitor) AS visitors FROM visits WHERE day >= ? GROUP BY path ORDER BY views DESC, path LIMIT 20", from),
        q("SELECT ref, COUNT(*) AS views FROM visits WHERE day >= ? AND ref <> 'internal' GROUP BY ref ORDER BY views DESC, ref LIMIT 200", from),
        q("SELECT device, COUNT(DISTINCT day || visitor) AS visitors FROM visits WHERE day >= ? GROUP BY device ORDER BY visitors DESC", from),
        q("SELECT at, path, title, ref, device FROM visits WHERE day >= ? ORDER BY id DESC LIMIT 50", from),
        // 국가를 기록하기 전의 방문(country = '')은 뺍니다.
        q("SELECT country, COUNT(DISTINCT day || visitor) AS visitors FROM visits WHERE day >= ? AND country <> '' GROUP BY country ORDER BY visitors DESC, country LIMIT 20", from),
        q("SELECT MIN(day) AS day FROM visits WHERE country <> ''"),
      ]))
    ).map((r) => r.results || []);
    out.since = first[0]?.day || null;
    // 지난 기간 전체에 기록이 있을 때만 비교합니다.
    if (out.since && out.since <= prevFrom) out.previous = prev[0];
    out.series = series;
    out.pages = pages.map(({ last, ...p }) => p);
    out.refs = refs;
    out.devices = devices;
    out.countries = countries;
    out.countrySince = countryFirst[0]?.day || null;
    out.recent = recent;
  } catch (e) {
    if (!noTable(e)) throw e; // 아직 방문 기록이 하나도 없으면 빈 통계를 보냅니다.
  }
  return json(out);
}

// 오래된 기록 지우기 (하루 한 번, worker/index.js scheduled)
export async function pruneVisits(db, now = Date.now()) {
  try {
    await db.prepare("DELETE FROM visits WHERE day < ?").bind(kstDay(now - KEEP_DAYS * DAY_MS)).run();
  } catch (e) {
    if (!noTable(e)) throw e;
  }
}

export function statsPage() {
  return new Response(
    `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>방문 통계 | 팜어스</title><link rel="icon" href="/favicon.png">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
<link rel="stylesheet" href="/edit-kit/stats.css"></head><body>
<header><h1>방문 통계</h1><nav><a href="/edit/">화면 편집</a><a href="/admin">게시판</a><a href="/">홈페이지</a></nav></header>
<main id="stats" aria-busy="true">
<div class="ranges" role="group" aria-label="기간">
<button type="button" data-days="7">7일</button><button type="button" data-days="30">30일</button><button type="button" data-days="90">90일</button><button type="button" data-days="365">1년</button>
</div>
<p id="note" role="status">불러오는 중…</p>
<div id="body" hidden>
<section class="tiles" id="tiles"></section>
<section class="card"><div class="card-head"><h2 id="chart-title">날짜별 방문자</h2>
<div class="ranges" role="group" aria-label="볼 숫자"><button type="button" data-metric="visitors">방문자</button><button type="button" data-metric="views">조회수</button></div></div>
<div id="chart"></div><details><summary>표로 보기</summary><div class="scroll"><table id="series"></table></div></details></section>
<div class="cols">
<section class="card"><h2>많이 본 페이지</h2><div id="pages"></div></section>
<div><section class="card"><h2>들어온 경로</h2><div id="refs"></div></section>
<section class="card"><h2>기기</h2><div id="devices"></div></section>
<section class="card"><h2>접속 국가</h2><div id="countries"></div><p id="country-note" class="card-note"></p></section></div>
</div>
<section class="card"><h2>최근 방문 기록</h2><div class="scroll"><table id="recent"></table></div></section>
<p class="foot">방문자는 하루에 한 사람을 1명으로 셉니다. 여러 날을 볼 때는 날마다의 방문자를 더한 수입니다. 검색 로봇과 관리자로 로그인한 방문은 빠집니다. IP 주소는 저장하지 않고, 기록은 ${KEEP_DAYS}일 뒤 지워집니다.</p>
</div></main><script src="/edit-kit/stats.js" defer></script></body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" } },
  );
}
