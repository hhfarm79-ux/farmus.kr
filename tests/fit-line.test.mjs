import test from "node:test";
import assert from "node:assert/strict";
import { fitLine } from "../src/lib/youtube.ts";

const s = { wide: false };
const w = { wide: true };

test("한 줄 채우기: 자리가 없는 가로 영상은 건너뛰고 세로 영상 5칸을 채운다", () => {
  assert.deepEqual(fitLine([s, s, s, s, w, w, s, s], 5), [0, 1, 2, 3, 6]);
  assert.deepEqual(fitLine([s, w, s, s], 5), [0, 1, 2]);
});

test("한 줄 채우기: 고정한 영상은 칸이 넘쳐도 보인다", () => {
  assert.deepEqual(fitLine([{ wide: true, pinned: true }, { wide: true, pinned: true }, s], 5), [0, 1]);
});
