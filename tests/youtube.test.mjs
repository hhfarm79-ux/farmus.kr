// 쇼츠/가로 영상 구분이 다시 고장 나지 않게 지키는 테스트입니다. 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, guardShorts, parseFeed } from "../server/youtube.mjs";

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
