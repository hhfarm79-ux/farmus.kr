-- 방문 기록: 페이지를 한 번 볼 때마다 한 줄. /edit/stats 화면에서 통계로 보여 줍니다.
-- IP 주소는 저장하지 않습니다. visitor 는 날마다 바뀌는 암호값이라 누구인지 알 수 없고, 같은 날 같은 사람만 구분합니다.
-- country 는 나라 코드(KR 등)입니다. 2026-12-30 이전에 만든 표에는 server/visits.mjs 가 이 칸을 직접 더합니다.
-- 표가 없으면 server/visits.mjs 가 직접 만들기도 합니다.
CREATE TABLE IF NOT EXISTS visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,
  at INTEGER NOT NULL,
  visitor TEXT NOT NULL,
  path TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  ref TEXT NOT NULL DEFAULT '',
  device TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_visits_day ON visits (day, visitor);
