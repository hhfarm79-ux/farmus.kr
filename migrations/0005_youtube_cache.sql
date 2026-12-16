-- 유튜브 최근 영상: 마지막으로 성공한 목록 한 줄(id=1). 15분마다 Worker 예약 작업이 갱신합니다.
-- 표가 없으면 server/youtube.mjs 가 직접 만들기도 합니다.
CREATE TABLE IF NOT EXISTS youtube_cache (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  videos TEXT NOT NULL,
  source TEXT,
  fetched_at INTEGER NOT NULL,
  error TEXT,
  error_at INTEGER
);
