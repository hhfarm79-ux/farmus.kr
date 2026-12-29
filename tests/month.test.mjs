import test from "node:test";
import assert from "node:assert/strict";
import { monthHtml } from "../server/page-edits.mjs";

test("연혁: 월 서식이 사라져도 월과 내용을 나눈다", () => {
  assert.equal(monthHtml("12월건강한 먹거리"), "<span>12월</span>건강한 먹거리");
  assert.equal(monthHtml("10월    유기농 명인"), "<span>10월</span>유기농 명인");
  assert.equal(monthHtml("04월&nbsp;\u00a0팜어스<br>둘째 줄"), "<span>04월</span>팜어스<br>둘째 줄");
  assert.equal(monthHtml("<span>10월 청년여수</span> 시작"), "<span>10월</span>청년여수 시작");
});

test("연혁: 이미 맞거나 월이 없으면 그대로 둔다", () => {
  assert.equal(monthHtml("<span>10월</span>청년여수"), "<span>10월</span>청년여수");
  assert.equal(monthHtml("제주에서 서울까지"), "제주에서 서울까지");
  assert.equal(monthHtml("2014년 10월 시작"), "2014년 10월 시작");
});
