"""存储层：建库、写入、去重。

去重三层（见 references/dedupe.md）：
  1. 同源同 ID   (source_id, source_doc_id) —— 唯一索引，重复导入走 UPDATE
  2. 跨源文档   title_norm|doc_number —— 合并 doc_id，写 doc_conflict 留证
  3. 条文/版本   (doc_id, art_no, art_no_sub[, valid_from]) —— 唯一索引
"""

from __future__ import annotations

import datetime as _dt
import json
import os
import sqlite3

from normalize import (
    normalize_title,
    parse_article_full,
    sha256_text,
    title_key,
)

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DEFAULT_DB = os.path.join(ROOT, "data", "corpus.db")
SCHEMA_PATH = os.path.join(HERE, "schema.sql")


def now_iso() -> str:
    return _dt.datetime.now().isoformat(timespec="seconds")


def connect(db_path: str | None = None) -> sqlite3.Connection:
    path = db_path or DEFAULT_DB
    os.makedirs(os.path.dirname(path), exist_ok=True)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db(db_path: str | None = None) -> sqlite3.Connection:
    conn = connect(db_path)
    with open(SCHEMA_PATH, encoding="utf-8") as fh:
        conn.executescript(fh.read())
    conn.commit()
    return conn


# ── 源注册表 ────────────────────────────────────────────────────────────

def load_sources(db_path: str | None = None) -> list[dict]:
    """把 registry.json 同步进 source_registry 表。"""
    reg_path = os.path.join(ROOT, "sources", "registry.json")
    with open(reg_path, encoding="utf-8") as fh:
        reg = json.load(fh)
    conn = init_db(db_path)
    for s in reg["sources"]:
        conn.execute(
            """INSERT INTO source_registry
               (source_id,name,homepage,robots_policy,license_note,access_method,
                coverage,priority,enabled,checked_at)
               VALUES (?,?,?,?,?,?,?,?,1,?)
               ON CONFLICT(source_id) DO UPDATE SET
                 name=excluded.name, homepage=excluded.homepage,
                 robots_policy=excluded.robots_policy, license_note=excluded.license_note,
                 access_method=excluded.access_method, coverage=excluded.coverage,
                 priority=excluded.priority, checked_at=excluded.checked_at""",
            (s["source_id"], s["name"], s.get("homepage"), s["robots_policy"],
             s.get("license_note"), s["access_method"], s.get("coverage"),
             s.get("priority", 50), s.get("checked_at")),
        )
    conn.commit()
    return reg["sources"]


def get_source(conn: sqlite3.Connection, source_id: str) -> sqlite3.Row | None:
    return conn.execute(
        "SELECT * FROM source_registry WHERE source_id=?", (source_id,)
    ).fetchone()


def assert_source_usable(conn: sqlite3.Connection, source_id: str,
                          mode: str = "import") -> sqlite3.Row:
    """导入前合规校验。

    mode='fetch'  —— 准备自动抓取：robots_policy=blocked/mirror/unknown 一律拒绝
    mode='import' —— 导入用户已取得的本地文件：仅 blocked 源也允许（人工下载后导入）
    """
    row = get_source(conn, source_id)
    if row is None:
        raise SystemExit(f"未知数据源: {source_id}（用 `cnlaw sources` 查看）")
    policy = row["robots_policy"]
    if mode == "fetch" and policy in ("blocked", "mirror", "unknown"):
        raise SystemExit(
            f"拒绝自动抓取 {source_id}：robots_policy={policy}。"
            f"请改为人工下载后 `cnlaw import --source {source_id} --from <目录>`。"
        )
    return row


# ── 文档写入（含跨源去重） ──────────────────────────────────────────────

def _existing_doc_id(conn: sqlite3.Connection, key: str,
                     source_id: str, source_doc_id: str | None) -> str | None:
    """按优先级查找已存在的同一法规。"""
    # 1) 同源同 ID
    if source_doc_id:
        r = conn.execute(
            "SELECT doc_id FROM doc WHERE source_id=? AND source_doc_id=?",
            (source_id, source_doc_id)).fetchone()
        if r:
            return r["doc_id"]
    # 2) 跨源：先按发文字号，再按归一化标题
    r = conn.execute(
        "SELECT doc_id, source_id FROM doc WHERE title_norm=? "
        "ORDER BY (SELECT priority FROM source_registry s WHERE s.source_id=doc.source_id) ASC",
        (key.split(":", 1)[1],)).fetchone() if key.startswith("ti:") else None
    if r:
        return r["doc_id"]
    if key.startswith("no:"):
        num = key[3:]
        r = conn.execute(
            "SELECT doc_id FROM doc WHERE doc_number=? ORDER BY rowid ASC LIMIT 1",
            (num,)).fetchone()
        if r:
            return r["doc_id"]
    return None


def upsert_doc(conn: sqlite3.Connection, d: dict) -> tuple[str, str]:
    """写入/更新文档。返回 (doc_id, 'added'|'updated'|'skipped')。"""
    title = d.get("title") or ""
    if not title:
        raise ValueError("缺少 title")
    title_norm = normalize_title(title)
    key = title_key(title, d.get("doc_number"))

    src_id = d.get("source_id") or "local"
    src_doc_id = d.get("source_doc_id")
    doc_id = d.get("doc_id")
    action = "updated"

    existing = _existing_doc_id(conn, key, src_id, src_doc_id)
    if existing:
        doc_id = existing
        if src_doc_id:
            dup = conn.execute(
                "SELECT doc_id, source_id FROM doc WHERE source_id=? AND source_doc_id=?",
                (src_id, src_doc_id)).fetchone()
            if dup and dup["doc_id"] != doc_id:
                conn.execute(
                    "INSERT INTO doc_conflict(doc_key,doc_id_a,doc_id_b,reason,created_at) "
                    "VALUES (?,?,?,?,?)",
                    (key, doc_id, dup["doc_id"],
                     f"跨源同一法规（{src_id} vs {dup['source_id']}）", now_iso()))
    else:
        doc_id = doc_id or f"doc:{sha256_text(key)[:16]}"
        action = "added"

    aliases = d.get("aliases") or []
    if isinstance(aliases, str):
        try:
            aliases = json.loads(aliases)
        except Exception:
            aliases = [aliases]

    conn.execute(
        """INSERT INTO doc
           (doc_id,title,title_norm,aliases,doc_number,doc_type,level,issuer,
            publish_date,effective_date,status,amended_by,repealed_by,
            source_id,source_doc_id,source_url,retrieved_at,content_sha256)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT(doc_id) DO UPDATE SET
             title=excluded.title, title_norm=excluded.title_norm,
             aliases=excluded.aliases, doc_number=excluded.doc_number,
             doc_type=excluded.doc_type, level=excluded.level, issuer=excluded.issuer,
             publish_date=excluded.publish_date, effective_date=excluded.effective_date,
             status=excluded.status, amended_by=excluded.amended_by,
             repealed_by=excluded.repealed_by, source_url=excluded.source_url,
             retrieved_at=excluded.retrieved_at, content_sha256=excluded.content_sha256""",
        (doc_id, title, title_norm, json.dumps(aliases, ensure_ascii=False),
         d.get("doc_number"), d.get("doc_type") or "未分类", d.get("level"),
         d.get("issuer"), d.get("publish_date"), d.get("effective_date"),
         d.get("status") or "未知", d.get("amended_by"), d.get("repealed_by"),
         src_id, src_doc_id, d.get("source_url"), d.get("retrieved_at") or now_iso(),
         d.get("content_sha256") or sha256_text(title)),
    )

    # 别名
    for a in aliases:
        an = normalize_title(a)
        if an:
            conn.execute(
                "INSERT OR IGNORE INTO doc_alias(alias_norm,doc_id,alias_kind) VALUES (?,?,?)",
                (an, doc_id, d.get("alias_kind") or "short"))
    conn.execute(
        "INSERT OR IGNORE INTO doc_alias(alias_norm,doc_id,alias_kind) VALUES (?,?,?)",
        (title_norm, doc_id, "full"))

    return doc_id, action


def upsert_articles(conn: sqlite3.Connection, doc_id: str,
                    arts: list[dict]) -> tuple[int, int]:
    """写入条文。返回 (added, updated)。

    条号解析失败时 art_no=-1（需人工修）；
    非编号文本块（修正案的"条目一/全文"等）art_no=-2（正常，不算缺陷）。
    """
    added = updated = 0
    for i, a in enumerate(arts):
        raw_no = a.get("art_no_raw") or a.get("art_no") or ""
        if a.get("non_article"):
            art_no, sub = -2, None
            ref_label = raw_no
        else:
            ref = parse_article_full(raw_no)
            art_no = ref.art_no
            sub = ref.art_no_sub
            ref_label = ref.art_label
        text = a.get("text") or ""
        row = conn.execute(
            "SELECT art_id, text_sha256 FROM article WHERE doc_id=? AND art_no=? AND art_no_sub IS ?",
            (doc_id, art_no, sub)).fetchone()
        sha = sha256_text(text)
        if row:
            if row["text_sha256"] != sha:
                conn.execute(
                    "UPDATE article SET text=?, text_sha256=?, heading=?, seq=? WHERE art_id=?",
                    (text, sha, a.get("heading"), a.get("seq", i), row["art_id"]))
                updated += 1
        else:
            conn.execute(
                """INSERT INTO article
                   (doc_id,art_no_raw,art_no,art_no_sub,art_label,seq,heading,text,text_sha256)
                   VALUES (?,?,?,?,?,?,?,?,?)""",
                (doc_id, raw_no, art_no, sub, ref_label,
                 a.get("seq", i), a.get("heading"), text, sha))
            added += 1
    return added, updated


def upsert_versions(conn: sqlite3.Connection, doc_id: str,
                    versions: list[dict]) -> int:
    """写入版本（效力区间）。返回写入条数。"""
    n = 0
    for v in versions:
        art_no = v.get("art_no")
        if isinstance(art_no, str):
            art_no = parse_article_full(art_no).art_no
        conn.execute(
            """INSERT OR IGNORE INTO article_version
               (doc_id,art_no,art_no_sub,valid_from,valid_to,version_label,text,text_sha256)
               VALUES (?,?,?,?,?,?,?,?)""",
            (doc_id, art_no, v.get("art_no_sub"), v.get("valid_from"),
             v.get("valid_to"), v.get("version_label"), v.get("text") or "",
             sha256_text(v.get("text") or "")))
        n += 1
    return n


# ── 检索索引 ────────────────────────────────────────────────────────────

def rebuild_fts(conn: sqlite3.Connection) -> int:
    """重建 FTS5 索引（L4 派生层，可随时重建）。

    contentless FTS5 表不支持 DELETE；优先用 'delete-all' 命令，
    旧版本 SQLite 回退为 DROP + 重建。
    """
    try:
        conn.execute("INSERT INTO article_fts(article_fts) VALUES('delete-all')")
    except sqlite3.OperationalError:
        conn.execute("DROP TABLE IF EXISTS article_fts")
        conn.execute(
            """CREATE VIRTUAL TABLE article_fts USING fts5(
                   title, art_label, text, content='', tokenize='trigram')""")
    conn.execute(
        """INSERT INTO article_fts(rowid,title,art_label,text)
           SELECT a.art_id, d.title, a.art_label, a.text
           FROM article a JOIN doc d ON d.doc_id=a.doc_id""")
    conn.commit()
    return conn.execute("SELECT count(*) FROM article_fts").fetchone()[0]


def enrich_source_urls(conn: sqlite3.Connection) -> int:
    """补全缺失的 source_url。

    优先按**归一化标题**从已有带 URL 的法规借用（一手 flk 详情页链接）。
    借不到的回退到上游仓库地址。
    """
    filled = 0
    # 1) 按 title_norm 从有 URL 的法规借
    rows = conn.execute(
        """SELECT d.doc_id, d.title_norm, d.source_id, d.source_doc_id
           FROM doc d
           WHERE d.source_url IS NULL OR d.source_url = ''""").fetchall()
    for d in rows:
        donor = conn.execute(
            """SELECT source_url FROM doc
               WHERE title_norm = ? AND source_url IS NOT NULL AND source_url <> ''
               LIMIT 1""", (d["title_norm"],)).fetchone()
        if donor:
            conn.execute("UPDATE doc SET source_url=? WHERE doc_id=?",
                         (donor["source_url"], d["doc_id"]))
            filled += 1
    # 2) 仍没有的，回退到上游仓库地址
    fallback = {
        "thuboran-china-law-mcp": "https://github.com/THUboran/china-law-mcp",
        "whthomas-china-laws": "https://github.com/whthomas/china-laws",
        "lexifina-china-law": "https://github.com/lexifina/china-law",
        "tlgzs-china-law-search": "https://github.com/tlgzs/china-law-search",
    }
    for src, url in fallback.items():
        n = conn.execute(
            """UPDATE doc SET source_url = ?
               WHERE source_id = ? AND (source_url IS NULL OR source_url = '')""",
            (url, src)).rowcount
        filled += n or 0
    conn.commit()
    return filled


def log_import(conn: sqlite3.Connection, source_id: str, stats: dict) -> None:
    conn.execute(
        """INSERT INTO import_log
           (source_id,started_at,finished_at,docs_added,docs_updated,docs_skipped,
            arts_added,arts_updated,errors,notes)
           VALUES (?,?,?,?,?,?,?,?,?,?)""",
        (source_id, stats.get("started_at"), stats.get("finished_at"),
         stats.get("docs_added", 0), stats.get("docs_updated", 0),
         stats.get("docs_skipped", 0), stats.get("arts_added", 0),
         stats.get("arts_updated", 0), stats.get("errors", 0),
         stats.get("notes")))
    conn.commit()
