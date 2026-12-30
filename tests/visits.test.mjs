import assert from "node:assert/strict";
import { test } from "node:test";
import { countryOf, deviceOf, isBot, kstDay, refOf } from "../server/visits.mjs";

test("날짜는 한국 시간 자정에 바뀐다", () => {
  assert.equal(kstDay(Date.parse("2026-12-25T14:59:59Z")), "2026-12-25");
  assert.equal(kstDay(Date.parse("2026-12-25T15:00:00Z")), "2026-12-26");
});

test("들어온 경로: 직접·내부·외부", () => {
  assert.equal(refOf("", "www.farmus.kr"), "");
  assert.equal(refOf("엉뚱한 값", "www.farmus.kr"), "");
  assert.equal(refOf("https://farmus.kr/about", "www.farmus.kr"), "internal");
  assert.equal(refOf("https://m.search.naver.com/search?query=a", "www.farmus.kr"), "search.naver.com");
});

test("로봇과 기기 구분", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 KAKAOTALK 11.0";
  const pc = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36";
  assert.equal(isBot("Mozilla/5.0 (compatible; Yeti/1.1; +http://naver.me/spd)"), true);
  assert.equal(isBot("Mozilla/5.0 (compatible; Googlebot/2.1)"), true);
  assert.equal(isBot(""), true);
  assert.equal(isBot(iphone), false);
  assert.equal(isBot(pc), false);
  assert.equal(deviceOf(iphone), "mobile");
  assert.equal(deviceOf(pc), "pc");
  assert.equal(deviceOf("Mozilla/5.0 (Linux; Android 14; SM-X710) Chrome/131.0 Safari/537.36"), "tablet");
});

test("접속 국가 코드", () => {
  const req = (cf, header) => ({ cf, headers: new Headers(header ? { "cf-ipcountry": header } : {}) });
  assert.equal(countryOf(req({ country: "KR" })), "KR");
  assert.equal(countryOf(req(undefined, "us")), "US");
  assert.equal(countryOf(req({ country: "T1" })), "T1");
  assert.equal(countryOf(req(undefined)), "XX");
  assert.equal(countryOf(req({ country: "<b>" })), "XX");
});
