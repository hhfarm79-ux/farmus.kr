import test from "node:test";
import assert from "node:assert/strict";
import { parseRange, withRange } from "../server/video-range.mjs";

const file = () => new Response("0123456789", { headers: { "content-type": "video/mp4" } });
const ask = (range) => withRange(new Request("https://x/video/a.mp4", range ? { headers: { range } } : {}), file());

test("구간 읽기", () => {
  assert.deepEqual(parseRange("bytes=0-1", 10), { start: 0, end: 1 });
  assert.deepEqual(parseRange("bytes=4-", 10), { start: 4, end: 9 });
  assert.deepEqual(parseRange("bytes=-3", 10), { start: 7, end: 9 });
  assert.deepEqual(parseRange("bytes=5-99", 10), { start: 5, end: 9 });
  assert.equal(parseRange("bytes=10-", 10), "unsatisfiable");
  for (const bad of [null, "", "bytes=-", "bytes=0-1,3-4", "bytes=5-2"]) assert.equal(parseRange(bad, 10), null);
});

test("영상은 요청한 구간만 206으로 보냅니다", async () => {
  const part = await ask("bytes=2-4");
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), "bytes 2-4/10");
  assert.equal(await part.text(), "234");
  const whole = await ask();
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get("accept-ranges"), "bytes");
  assert.equal(await whole.text(), "0123456789");
  assert.equal((await ask("bytes=50-")).status, 416);
});
