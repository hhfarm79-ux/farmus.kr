-- 게시판 설정. key='story': 이야기 > 전체 화면의 메뉴 순서(order)와 줄마다 고정한 글(pins), JSON.
-- 관리자가 처음 저장할 때 표가 없으면 API가 직접 만들기도 합니다.
CREATE TABLE IF NOT EXISTS board_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
