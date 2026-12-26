-- cn-law-corpus schema (SQLite)
-- 分层：L0 源层 / L1 文档层 / L2 条文层 / L3 版本层 / L4 派生索引层
-- 所有数据记录必须携带 provenance（source_id / source_doc_id / source_url / retrieved_at / sha256）

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- ─────────────────────────── L0 源注册表 ───────────────────────────
CREATE TABLE IF NOT EXISTS source_registry (
  source_id      TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  homepage       TEXT,
  robots_policy  TEXT NOT NULL
    CHECK (robots_policy IN ('allow','human-download','mirror','blocked','unknown')),
  license_note   TEXT,
  access_method  TEXT NOT NULL
    CHECK (access_method IN ('bulk-download','mirror-clone','manual-export',
                             'human-download','api','none')),
  coverage       TEXT,
  priority       INTEGER NOT NULL DEFAULT 50,   -- 多源冲突时取值优先级，越小越优先
  enabled        INTEGER NOT NULL DEFAULT 1,
  checked_at     TEXT
);

-- ─────────────────────────── L1 文档层 ───────────────────────────
CREATE TABLE IF NOT EXISTS doc (
  doc_id         TEXT PRIMARY KEY,
  title          TEXT NOT NULL,
  title_norm     TEXT NOT NULL,       -- 归一化标题（去书名号/空白/全半角）
  aliases        TEXT,                -- JSON 数组：简称、旧称、曾用名
  doc_number     TEXT,                -- 发文字号
  doc_type       TEXT NOT NULL,
  level          TEXT,                -- 宪法|法律|行政|司法|部门|地方|党内|其他
  issuer         TEXT,
  publish_date   TEXT,
  effective_date TEXT,
  status         TEXT NOT NULL
    CHECK (status IN ('有效','已修改','已废止','尚未生效','未知')),
  amended_by     TEXT,                -- JSON: [doc_id...]
  repealed_by    TEXT,
  source_id      TEXT REFERENCES source_registry(source_id),
  source_doc_id  TEXT,
  source_url     TEXT,
  retrieved_at   TEXT,
  content_sha256 TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_doc_src ON doc(source_id, source_doc_id);
CREATE INDEX IF NOT EXISTS ix_doc_norm  ON doc(title_norm);
CREATE INDEX IF NOT EXISTS ix_doc_type  ON doc(doc_type);
CREATE INDEX IF NOT EXISTS ix_doc_status ON doc(status);
CREATE INDEX IF NOT EXISTS ix_doc_alias  ON doc(aliases);

-- ─────────────────────────── L2 条文层 ───────────────────────────
CREATE TABLE IF NOT EXISTS article (
  art_id      INTEGER PRIMARY KEY,
  doc_id      TEXT NOT NULL REFERENCES doc(doc_id) ON DELETE CASCADE,
  art_no_raw  TEXT NOT NULL,        -- 原始写法，如「第二十三条之一」
  art_no      INTEGER NOT NULL,     -- 规范化条号（-1 表示解析失败）
  art_no_sub  TEXT,                 -- 「之一」等后缀，NULL 表示无
  art_label   TEXT NOT NULL,        -- 规范显示名
  seq         INTEGER NOT NULL,     -- 文档内顺序
  heading     TEXT,                 -- 所属编/章/节标题
  text        TEXT NOT NULL,
  text_sha256 TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_art ON article(doc_id, art_no, art_no_sub);
CREATE INDEX IF NOT EXISTS ix_art_doc ON article(doc_id, seq);

-- ─────────────────────────── L3 版本层（时间旅行） ───────────────────────────
CREATE TABLE IF NOT EXISTS article_version (
  ver_id        INTEGER PRIMARY KEY,
  doc_id        TEXT NOT NULL,
  art_no        INTEGER NOT NULL,
  art_no_sub    TEXT,
  valid_from    TEXT NOT NULL,      -- 生效日 YYYY-MM-DD
  valid_to      TEXT,               -- NULL = 现行
  version_label TEXT,               -- 如「2021-01-01 修正」
  text          TEXT NOT NULL,
  text_sha256   TEXT,
  changed_from_ver INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_ver ON article_version(doc_id, art_no, art_no_sub, valid_from);
CREATE INDEX IF NOT EXISTS ix_ver_doc ON article_version(doc_id, art_no);

-- ─────────────────────────── 审计与冲突 ───────────────────────────
CREATE TABLE IF NOT EXISTS import_log (
  run_id        INTEGER PRIMARY KEY,
  source_id     TEXT,
  started_at    TEXT,
  finished_at   TEXT,
  docs_added    INTEGER DEFAULT 0,
  docs_updated  INTEGER DEFAULT 0,
  docs_skipped  INTEGER DEFAULT 0,
  arts_added    INTEGER DEFAULT 0,
  arts_updated  INTEGER DEFAULT 0,
  errors        INTEGER DEFAULT 0,
  notes         TEXT
);

CREATE TABLE IF NOT EXISTS doc_conflict (
  conflict_id INTEGER PRIMARY KEY,
  doc_key     TEXT NOT NULL,
  doc_id_a    TEXT,
  doc_id_b    TEXT,
  reason      TEXT,
  created_at  TEXT
);
CREATE INDEX IF NOT EXISTS ix_conflict_key ON doc_conflict(doc_key);

-- ─────────────────────────── L4 派生层（可重建） ───────────────────────────
-- trigram 分词器支持中文子串检索，且零外部依赖（SQLite >= 3.34）
CREATE VIRTUAL TABLE IF NOT EXISTS article_fts USING fts5(
  title,
  art_label,
  text,
  content='',
  tokenize='trigram'
);

-- 概念映射：关键词 → 条文（可由用户扩充）
CREATE TABLE IF NOT EXISTS concept_map (
  keyword   TEXT NOT NULL,
  doc_title TEXT NOT NULL,
  art_no    INTEGER,
  art_sub   TEXT,
  note      TEXT,
  PRIMARY KEY (keyword, doc_title, art_no)
);

-- 法规别名/简称归一
CREATE TABLE IF NOT EXISTS doc_alias (
  alias_norm TEXT NOT NULL,
  doc_id     TEXT NOT NULL REFERENCES doc(doc_id) ON DELETE CASCADE,
  alias_kind TEXT,                 -- short|former|full
  PRIMARY KEY (alias_norm, doc_id)
);
CREATE INDEX IF NOT EXISTS ix_alias ON doc_alias(alias_norm);

-- 导入运行期的工作表（不入库）
CREATE TABLE IF NOT EXISTS _meta (
  key   TEXT PRIMARY KEY,
  value TEXT
);
