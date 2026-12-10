-- 화면 편집(/edit)으로 고친 글·사진. 원래 페이지 위에 덮어써서 보여 줍니다.
-- path: 페이지 주소(예: /about), 모든 페이지 공통 칸은 '*'
-- key:  빌드 때 붙인 data-e 열쇠
-- kind: text(글, 허용된 HTML) 또는 img(사진 주소)
CREATE TABLE IF NOT EXISTS page_edits (
  path TEXT NOT NULL,
  key TEXT NOT NULL,
  kind TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (path, key)
);
