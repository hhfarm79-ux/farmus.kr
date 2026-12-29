import test from "node:test";
import assert from "node:assert/strict";
import { cleanInlineStyle, cssOf, fluidText } from "../server/edit-style.mjs";

test("편집한 큰 글자: 공개 화면만 휴대폰에서 줄고, 편집 화면은 저장값 그대로", () => {
  assert.equal(cssOf({ size: 54 }, {}, false), "font-size:clamp(24px,10.00vw,54px)");
  assert.equal(cssOf({ size: 54 }, {}, true), "font-size:54px");
  assert.equal(cssOf({ size: 18 }, {}, false), "font-size:18px");
});

test("글 안의 큰 글자도 줄고, 색과 작은 글자는 그대로", () => {
  assert.equal(
    fluidText('<span style="color:red;font-size:54px">가</span><span style="font-size:16px">나</span> font-size:54px'),
    '<span style="color:red;font-size:clamp(24px,10.00vw,54px)">가</span><span style="font-size:16px">나</span> font-size:54px',
  );
});

test("칸 너비는 좁은 화면 규칙이 쓸 값을 함께 낸다", () => {
  assert.match(cssOf({ w: 910 }, {}, false), /--fe-w:910px;width:910px;max-width:100%/);
  assert.equal(cleanInlineStyle("font-size:54px"), "font-size:54px");
});
