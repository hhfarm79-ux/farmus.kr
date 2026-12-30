// 쇼츠/가로 영상 구분이 다시 고장 나지 않게 지키는 테스트입니다. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, fetchAllVideos, guardShorts, mergeVideos, parseFeed, refreshVideos } from "../server/youtube.mjs";

test("플레이어가 세로로 길면 쇼츠, 가로로 길면 가로 영상", () => {
  assert.equal(classify({ width: 225, height: 400 }).short, true);
  assert.equal(classify({ width: 400, height: 225 }).short, false);
});

test("3분 넘는 영상은 쇼츠가 아니다", () => {
  assert.equal(classify({ duration: 600 }).short, false);
});

test("플레이어 크기가 RSS 링크보다 우선", () => {
  assert.equal(classify({ width: 225, height: 400, link: "https://www.youtube.com/watch?v=x" }).short, true);
});

test("아무 정보도 없으면 쇼츠로 둔다 (넓은 칸으로 만들지 않음)", () => {
  assert.equal(classify({}).short, true);
  assert.equal(classify({ duration: 59 }).short, true);
});

test("RSS 링크로 구분", () => {
  const entry = (id, link) =>
    `<entry><yt:videoId>${id}</yt:videoId><title>t ${id}</title><link rel="alternate" href="${link}"/><published>2026-12-17T00:00:00+00:00</published></entry>`;
  const videos = parseFeed(`<feed>${entry("a", "https://www.youtube.com/shorts/a")}${entry("b", "https://www.youtube.com/watch?v=b")}</feed>`);
  assert.deepEqual(
    videos.map((v) => [v.id, v.short]),
    [["a", true], ["b", false]],
  );
});

test("안전장치: 전부 가로로 나오면 확인 안 된 것은 쇼츠로 되돌린다 (2026-12 재발 사례)", () => {
  const all = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, title: id, published: "", short: false }));
  const by = new Map([["f", "length"]]);
  const { videos, warning } = guardShorts(all, by);
  assert.ok(warning);
  assert.deepEqual(videos.map((v) => v.short), [true, true, true, true, true, false]);
});

test("안전장치: 쇼츠가 섞여 있으면 건드리지 않는다", () => {
  const list = ["a", "b", "c", "d", "e"].map((id, i) => ({ id, title: id, published: "", short: i === 0 }));
  assert.equal(guardShorts(list).videos, list);
});

const day = (n) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10);
const vid = (n, title = `t${n}`) => ({ id: `v${n}`, title, published: day(n), short: true });

test("지난 청년여수 영상은 새 영상이 많아도 밀려나지 않는다 (2026-12-30 사례)", () => {
  const recent = Array.from({ length: 50 }, (_, i) => vid(200 - i));
  const merged = mergeVideos(recent, [recent[0], vid(100, "옛 영상 #청년여수"), vid(99)]);
  assert.deepEqual(merged.map((v) => v.id), [...recent.map((v) => v.id), "v100"]);
});

test("최근 기간 안에서 사라진 영상은 지운 것으로 보고 뺀다", () => {
  const merged = mergeVideos([vid(10), vid(8)], [vid(9, "지운 영상 #청년여수"), vid(7)]);
  assert.deepEqual(merged.map((v) => v.id), ["v10", "v8", "v7"]);
});

function fakeYouTube(total, { failSecondPage = false } = {}) {
  const calls = [];
  const all = Array.from({ length: total }, (_, i) => vid(total - i, i === total - 1 ? "첫 영상 #청년여수" : `t${i}`));
  const mock = async (url) => {
    const u = new URL(url);
    calls.push(u.pathname);
    if (u.pathname.endsWith("/playlistItems")) {
      const at = Number(u.searchParams.get("pageToken") || 0);
      if (at && failSecondPage) return new Response("", { status: 500 });
      const items = all.slice(at, at + 50).map((v) => ({ snippet: { title: v.title, publishedAt: v.published, resourceId: { videoId: v.id } } }));
      return Response.json({ items, nextPageToken: at + 50 < total ? String(at + 50) : undefined });
    }
    if (u.pathname.endsWith("/videos")) return Response.json({ items: [] });
    return new Response("", { status: 404 });
  };
  return { mock, calls };
}

function fakeDb() {
  const rows = {};
  return {
    rows,
    prepare(sql) {
      const table = sql.match(/youtube_\w+/)[0];
      let args = [];
      return {
        bind(...a) { args = a; return this; },
        async run() { if (sql.startsWith("INSERT")) rows[table] = args; },
        async first() {
          const r = rows[table];
          if (!r) return null;
          return table === "youtube_archive" ? { videos: r[0], scanned_at: r[1] } : { videos: r[0], source: r[1], fetched_at: r[2] };
        },
      };
    },
  };
}

test("채널 전체를 쪽마다 받아 오래된 청년여수 영상까지 저장하고, 한 시간 안에는 다시 훑지 않는다", async (t) => {
  const { mock, calls } = fakeYouTube(120);
  t.mock.method(globalThis, "fetch", mock);
  assert.equal((await fetchAllVideos("k")).length, 120);
  const env = { YOUTUBE_API_KEY: "k", DB: fakeDb() };
  const first = await refreshVideos(env);
  assert.equal(first.videos.length, 51);
  assert.match(first.videos.at(-1).title, /청년여수/);
  calls.length = 0;
  assert.equal((await refreshVideos(env)).videos.length, 51);
  assert.equal(calls.filter((c) => c.endsWith("/playlistItems")).length, 1);
});

test("전체 훑기가 중간에 실패하면 최근 목록은 그대로 내보내고 반쪽 목록은 저장하지 않는다", async (t) => {
  t.mock.method(globalThis, "fetch", fakeYouTube(120, { failSecondPage: true }).mock);
  const env = { YOUTUBE_API_KEY: "k", DB: fakeDb() };
  assert.equal((await refreshVideos(env)).videos.length, 50);
  assert.equal(env.DB.rows.youtube_archive, undefined);
});

test("지난 에어롬 영상도 밀려나지 않는다", () => {
  const recent = Array.from({ length: 50 }, (_, i) => vid(200 - i));
  const merged = mergeVideos(recent, [vid(100, "에어하우스 시공과정 by AIROM"), vid(99)]);
  assert.deepEqual(merged.slice(50).map((v) => v.id), ["v100"]);
});
