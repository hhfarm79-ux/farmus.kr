-- 유튜브 채널 전체 영상 보관(지난 청년여수 영상이 밀려나지 않게). 한 시간에 한 번 새로 받습니다.
-- 표가 없으면 server/youtube.mjs 가 직접 만들기도 합니다.
CREATE TABLE IF NOT EXISTS youtube_archive (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  videos TEXT NOT NULL,
  scanned_at INTEGER NOT NULL
);
