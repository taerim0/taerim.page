-- 0013: 시리즈 (설계 32): 이어지는 글·노트를 정한 순서로 묶음
-- 새 표 둘만 더함 → 이미 있는 표와 지금 코드에는 영향 없음 (합치기 전에 원격에 적용)
-- 나중에 posts를 다시 만들 일이 생기면(0012처럼) series_posts도 자식 표이므로 같이 옮겨야 함

CREATE TABLE series (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT NOT NULL,
  title_en   TEXT,               -- 없으면 영어 페이지에도 한국어 이름
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE series_posts (
  post_id   INTEGER PRIMARY KEY REFERENCES posts (id) ON DELETE CASCADE,  -- 글 하나는 시리즈 하나에만
  series_id INTEGER NOT NULL REFERENCES series (id) ON DELETE CASCADE,
  position  INTEGER NOT NULL     -- 작을수록 앞
);

CREATE INDEX series_posts_order ON series_posts (series_id, position, post_id);
