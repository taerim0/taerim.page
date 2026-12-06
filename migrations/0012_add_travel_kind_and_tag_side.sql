-- 0012: Tech / Life 나누기 1단계 (설계 27)
-- 1) 글 종류에 여행(travel)을 더한다. SQLite는 CHECK를 고칠 수 없어서 posts 표를 새로 만들어 옮기고,
--    새 표에서는 kind의 CHECK를 뺀다 (허용 종류는 코드 POST_KINDS에서만 확인 → 다음 종류 때 또 안 만들게)
-- 2) 태그에 쪽(side) 칸: tech / life. 지금 태그는 모두 tech. CHECK 없이 코드에서 확인
--
-- posts를 가리키는 표 4개(post_drafts, post_tags, post_translations, post_translation_drafts)는 모두
-- ON DELETE CASCADE라서, 외래 키가 켜진 채로 posts를 지우면 같이 지워진다 (DROP TABLE도 지우기로 침).
-- 그래서 먼저 임시 표에 복사해 두고, 새 posts를 만든 뒤 되돌려 넣는다. 외래 키가 꺼져 있어도 같은 결과가 되게
-- 되돌리기 전에 4개 표를 비운다.
-- AUTOINCREMENT 마지막 번호(sqlite_sequence)도 옮긴다: 안 옮기면 완전 삭제한 글 번호를 다시 쓸 수 있음

CREATE TABLE keep_0012_post_drafts AS SELECT * FROM post_drafts;
CREATE TABLE keep_0012_post_tags AS SELECT * FROM post_tags;
CREATE TABLE keep_0012_post_translations AS SELECT * FROM post_translations;
CREATE TABLE keep_0012_post_translation_drafts AS SELECT * FROM post_translation_drafts;
CREATE TABLE keep_0012_seq AS SELECT seq FROM sqlite_sequence WHERE name = 'posts';

CREATE TABLE posts_0012 (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT    NOT NULL,
  body         TEXT    NOT NULL,
  summary      TEXT,
  thumbnail    TEXT,
  status       TEXT    NOT NULL CHECK (status IN ('draft', 'published')),
  created_at   TEXT    NOT NULL,
  updated_at   TEXT    NOT NULL,
  published_at TEXT,
  deleted_at   TEXT,
  kind         TEXT    NOT NULL DEFAULT 'post'   -- post / note / travel (코드에서 확인)
);

INSERT INTO posts_0012 (id, title, body, summary, thumbnail, status, created_at, updated_at, published_at, deleted_at, kind)
  SELECT id, title, body, summary, thumbnail, status, created_at, updated_at, published_at, deleted_at, kind FROM posts;

DROP TABLE posts;
ALTER TABLE posts_0012 RENAME TO posts;

CREATE INDEX idx_posts_by_updated   ON posts (deleted_at, updated_at DESC, id DESC);
CREATE INDEX idx_posts_by_published ON posts (deleted_at, status, published_at DESC, id DESC);
CREATE INDEX idx_posts_trash        ON posts (deleted_at DESC, id DESC) WHERE deleted_at IS NOT NULL;
CREATE INDEX posts_kind             ON posts (kind);

DELETE FROM post_drafts;
DELETE FROM post_tags;
DELETE FROM post_translations;
DELETE FROM post_translation_drafts;
INSERT INTO post_drafts (post_id, title, body, summary, thumbnail, tags, updated_at)
  SELECT post_id, title, body, summary, thumbnail, tags, updated_at FROM keep_0012_post_drafts;
INSERT INTO post_tags (post_id, tag_id)
  SELECT post_id, tag_id FROM keep_0012_post_tags;
INSERT INTO post_translations (post_id, lang, title, summary, body, source_hash, published_at, updated_at)
  SELECT post_id, lang, title, summary, body, source_hash, published_at, updated_at FROM keep_0012_post_translations;
INSERT INTO post_translation_drafts (post_id, lang, title, summary, body, source_hash, model, updated_at)
  SELECT post_id, lang, title, summary, body, source_hash, model, updated_at FROM keep_0012_post_translation_drafts;

-- 번호 이어 가기: 옮긴 뒤 번호가 예전 마지막 번호보다 작으면 예전 것으로
UPDATE sqlite_sequence SET seq = (SELECT seq FROM keep_0012_seq)
  WHERE name = 'posts' AND (SELECT seq FROM keep_0012_seq) > seq;
INSERT INTO sqlite_sequence (name, seq)
  SELECT 'posts', seq FROM keep_0012_seq WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = 'posts');

DROP TABLE keep_0012_post_drafts;
DROP TABLE keep_0012_post_tags;
DROP TABLE keep_0012_post_translations;
DROP TABLE keep_0012_post_translation_drafts;
DROP TABLE keep_0012_seq;

ALTER TABLE tags ADD COLUMN side TEXT NOT NULL DEFAULT 'tech';
