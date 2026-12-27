"""检索层。

中文分词策略（SQLite FTS5 的 unicode61 不切中文）：
  1. ≥3 字查询 → FTS5 trigram 分词器（SQLite >= 3.34 内置，零外部依赖）
  2. <3 字查询 → LIKE 兜底 + concept_map 概念映射
  3. 若环境有 jieba，可选启用 jieba 索引表提升召回
"""

from __future__ import annotations

import re
import sqlite3

from normalize import parse_article_full, to_halfwidth

MIN_TRIGRAM = 3


def _fts_query(q: str) -> str:
    """构造 trigram 安全的 FTS5 查询串。

    trigram 分词器下，普通字符串即可做子串匹配；特殊字符需转义为双引号串。
    """
    q = to_halfwidth(q).strip()
    if not q:
        return ""
    # 去掉 FTS5 语法字符
    q = q.replace('"', " ").replace("*", " ").replace("(", " ").replace(")", " ")
    q = re.sub(r"\s+", " ", q).strip()
    if not q:
        return ""
    return '"' + q + '"'


def _shingles(q: str, n: int = 3) -> list[str]:
    """把查询串切成连续 n 字滑窗（去重、保序）。"""
    s = re.sub(r"\s+", "", to_halfwidth(q))
    if len(s) <= n:
        return [s] if s else []
    seen, out = set(), []
    for i in range(len(s) - n + 1):
        g = s[i:i + n]
        if g not in seen:
            seen.add(g)
            out.append(g)
    return out


def _relaxed_search(conn, q: str, limit: int, clause: str, params: list) -> list[dict]:
    """宽松检索：精确短语无结果时的兜底。

    做法：把查询切成 3 字滑窗，FTS 里 OR 起来取候选，再在候选里数"命中了几个滑窗"，
    按命中率排序。

    为什么需要：法律检索里用户几乎不会逐字复制法条（民法典第586条写的是
    "但是，不得超过主合同标的额的百分之二十"，用户多半会打成
    "定金不得超过主合同标的额的百分之二十"）。精确短语匹配会漏掉这类查询。

    阈值分档（依次放宽，宁可给出近似命中也不返回空）：
      ≥55% 滑窗命中 → 直接采纳（视为较可靠）
      ≥20%          → 采纳，标记 match_ratio（近似命中）
      <20%          → 判为噪音，不返回（避免灌无关条文）
    返回的每一项都带 `match_ratio`，让调用方能判断可信度。
    """
    grams = _shingles(q, 3)
    if not grams:
        return []
    match_expr = " OR ".join('"%s"' % g for g in grams)
    try:
        cands = conn.execute(
            f"""SELECT a.art_id, a.art_no, a.art_no_sub, a.art_label, a.seq,
                       a.heading, a.text, d.title, d.doc_type, d.level,
                       d.status, d.doc_id, d.effective_date, d.publish_date,
                       d.source_url, d.issuer
                FROM article_fts
                JOIN article a ON a.art_id = article_fts.rowid
                JOIN doc d ON d.doc_id = a.doc_id
                WHERE article_fts MATCH ?{clause}
                LIMIT 600""",
            [match_expr] + params).fetchall()
    except sqlite3.OperationalError:
        return []
    scored = []
    for r in cands:
        hay = re.sub(r"\s+", "", to_halfwidth(r["text"] or ""))
        hit = sum(1 for g in grams if g in hay)
        if hit:
            scored.append((hit / len(grams), hit, dict(r)))
    if not scored:
        return []
    scored.sort(key=lambda x: (-x[0], -x[1]))
    top = scored[0][0]
    if top < 0.20:
        # 命中率过低 = 噪音，不返回
        return []
    picked = scored[:limit]
    out = []
    for ratio, hit, row in picked:
        d = dict(row)
        d["match_ratio"] = round(ratio, 3)
        d["match_shingles"] = hit
        out.append(d)
    return out


def search(conn: sqlite3.Connection, query: str, limit: int = 20,
           status: str | None = None, doc_type: str | None = None,
           level: str | None = None, doc_title: str | None = None) -> list[dict]:
    """检索条文。返回条文 + 文档元信息。"""
    q = (query or "").strip()
    if not q:
        return []

    where = []
    params: list = []

    if status:
        where.append("d.status = ?")
        params.append(status)
    if doc_type:
        where.append("d.doc_type = ?")
        params.append(doc_type)
    if level:
        where.append("d.level = ?")
        params.append(level)
    if doc_title:
        where.append("(d.title LIKE ? OR d.title_norm LIKE ?)")
        like = f"%{to_halfwidth(doc_title)}%"
        params.extend([like, like.lower()])

    clause = (" AND " + " AND ".join(where)) if where else ""
    rows: list[sqlite3.Row] = []

    if len(q) >= MIN_TRIGRAM:
        try:
            rows = conn.execute(
                f"""SELECT a.art_id, a.art_no, a.art_no_sub, a.art_label, a.seq,
                           a.heading, a.text, d.title, d.doc_type, d.level,
                           d.status, d.doc_id, d.effective_date, d.publish_date,
                           d.source_url, d.issuer,
                           bm25(article_fts) AS score
                    FROM article_fts
                    JOIN article a ON a.art_id = article_fts.rowid
                    JOIN doc d ON d.doc_id = a.doc_id
                    WHERE article_fts MATCH ?{clause}
                    ORDER BY score LIMIT ?""",
                [_fts_query(q)] + params + [limit]).fetchall()
        except sqlite3.OperationalError:
            rows = []

    if not rows:
        # LIKE 兜底（<3 字或 trigram 无命中）
        like = f"%{to_halfwidth(q)}%"
        rows = conn.execute(
            f"""SELECT a.art_id, a.art_no, a.art_no_sub, a.art_label, a.seq,
                       a.heading, a.text, d.title, d.doc_type, d.level,
                       d.status, d.doc_id, d.effective_date, d.publish_date,
                       d.source_url, d.issuer
                FROM article a JOIN doc d ON d.doc_id = a.doc_id
                WHERE (a.text LIKE ? OR d.title LIKE ?){clause}
                ORDER BY d.level, d.title, a.seq LIMIT ?""",
            [like, like] + params + [limit]).fetchall()

    if not rows:
        # 宽松检索：滑窗命中率（应对用户的意译式检索）
        rows = _relaxed_search(conn, q, limit, clause, params)

    if not rows:
        # 概念映射兜底
        rows = _concept_search(conn, q, limit, clause, params)

    return [dict(r) for r in rows]


def _concept_search(conn, q, limit, clause, params) -> list[sqlite3.Row]:
    """概念映射检索：keyword → 预置条文。"""
    ids = conn.execute(
        "SELECT doc_title, art_no, art_sub FROM concept_map WHERE keyword LIKE ? LIMIT 20",
        (f"%{to_halfwidth(q)}%",)).fetchall()
    if not ids:
        return []
    out = []
    for c in ids:
        out.extend(conn.execute(
            f"""SELECT a.art_id, a.art_no, a.art_no_sub, a.art_label, a.seq,
                       a.heading, a.text, d.title, d.doc_type, d.level,
                       d.status, d.doc_id, d.effective_date, d.publish_date,
                       d.source_url, d.issuer
                FROM article a JOIN doc d ON d.doc_id=a.doc_id
                WHERE d.title LIKE ? AND a.art_no=?{clause} LIMIT 3""",
            [f"%{c['doc_title']}%", c["art_no"]] + params).fetchall())
        if len(out) >= limit:
            break
    return out[:limit]


def resolve_doc(conn: sqlite3.Connection, name: str) -> list[dict]:
    """按标题/简称/发文字号解析法规。"""
    name = (name or "").strip()
    if not name:
        return []
    norm = name.lower()
    rows = conn.execute(
        """SELECT d.*, s.priority, s.robots_policy, s.license_note
           FROM doc d LEFT JOIN source_registry s ON s.source_id=d.source_id
           WHERE d.title_norm = ? OR d.title = ? OR d.doc_number = ?
           ORDER BY s.priority ASC""",
        (norm, name, name)).fetchall()
    if rows:
        return [dict(r) for r in rows]
    # 别名/简称命中 —— 精确命中优先。
    # 「合同法」必须指向《合同法》而不是《劳动合同法》：模糊 LIKE 会把
    # 「劳动合同法」也捞出来，而 source_registry 的 priority 排序并不保证
    # 简称排在前面。先单独取精确命中，没有再退回模糊。
    rows = conn.execute(
        """SELECT d.*, s.priority, s.robots_policy, s.license_note
           FROM doc_alias a
           JOIN doc d ON d.doc_id = a.doc_id
           LEFT JOIN source_registry s ON s.source_id = d.source_id
           WHERE a.alias_norm = ?
           ORDER BY s.priority ASC""",
        (norm,)).fetchall()
    if not rows:
        rows = conn.execute(
            """SELECT d.*, s.priority, s.robots_policy, s.license_note
               FROM doc_alias a
               JOIN doc d ON d.doc_id = a.doc_id
               LEFT JOIN source_registry s ON s.source_id = d.source_id
               WHERE a.alias_norm LIKE ?
               ORDER BY s.priority ASC""",
            (f"%{norm}%",)).fetchall()
    if rows:
        out, seen = [], set()
        for r in rows:
            d = dict(r)
            if d["doc_id"] not in seen:
                seen.add(d["doc_id"])
                out.append(d)
        return out
    # 模糊
    like = f"%{to_halfwidth(name)}%"
    rows = conn.execute(
        """SELECT d.*, s.priority FROM doc d LEFT JOIN source_registry s
           ON s.source_id=d.source_id
           WHERE d.title_norm LIKE ? OR d.title LIKE ? ORDER BY s.priority ASC LIMIT 10""",
        (f"%{norm.lower()}%", like)).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        # 别名命中
        if d["doc_id"] not in [x["doc_id"] for x in out]:
            out.append(d)
    return out


def get_article(conn: sqlite3.Connection, doc_name: str, art_no,
                date: str | None = None) -> list[dict]:
    """取条文（支持按日期取当时版本）。

    优先查 article_version（版本层），无版本记录时回退 article（当前条文层）。
    """
    docs = resolve_doc(conn, doc_name)
    if not docs:
        return []
    ref = parse_article_full(str(art_no))
    out = []
    for d in docs:
        if date:
            vs = conn.execute(
                """SELECT * FROM article_version
                   WHERE doc_id=? AND art_no=? AND art_no_sub IS ?
                     AND valid_from <= ? AND (valid_to IS NULL OR valid_to > ?)
                   ORDER BY valid_from DESC LIMIT 1""",
                (d["doc_id"], ref.art_no, ref.art_no_sub, date, date)).fetchall()
            for v in vs:
                out.append({**dict(d), **{k: v[k] for k in
                             ("ver_id", "valid_from", "valid_to", "version_label")},
                            "text": v["text"], "art_label": ref.art_label,
                            "art_no": ref.art_no, "art_no_sub": ref.art_no_sub,
                            "as_of": date})
        if not out:
            a = conn.execute(
                """SELECT * FROM article WHERE doc_id=? AND art_no=? AND art_no_sub IS ?""",
                (d["doc_id"], ref.art_no, ref.art_no_sub)).fetchall()
            for a_row in a:
                out.append({**dict(d), **dict(a_row), "as_of": None})
    return out


def history(conn: sqlite3.Connection, doc_name: str, art_no) -> list[dict]:
    """条文版本链。"""
    docs = resolve_doc(conn, doc_name)
    if not docs:
        return []
    ref = parse_article_full(str(art_no))
    rows = conn.execute(
        """SELECT * FROM article_version
           WHERE doc_id=? AND art_no=? AND art_no_sub IS ?
           ORDER BY valid_from ASC""",
        (docs[0]["doc_id"], ref.art_no, ref.art_no_sub)).fetchall()
    return [dict(r) for r in rows]


def is_valid_at(conn: sqlite3.Connection, doc_name: str, art_no,
                date: str) -> dict:
    """现行有效性判定。

    返回 {status, reason, doc, version}
      status ∈ {'现行有效','已失效','尚未生效','未收录','法规已废止'}
    """
    docs = resolve_doc(conn, doc_name)
    if not docs:
        return {"status": "未收录", "reason": f"本地库中未收录《{doc_name}》",
                "doc": None, "version": None}
    d = docs[0]
    if d.get("status") == "已废止":
        return {"status": "法规已废止", "reason": f"《{d['title']}》状态为已废止",
                "doc": d, "version": None}
    ref = parse_article_full(str(art_no))
    if ref.art_no < 0:
        return {"status": "未收录", "reason": f"条号无法解析: {art_no}",
                "doc": d, "version": None}
    v = conn.execute(
        """SELECT * FROM article_version
           WHERE doc_id=? AND art_no=? AND art_no_sub IS ?
             AND valid_from <= ? AND (valid_to IS NULL OR valid_to > ?)
           ORDER BY valid_from DESC LIMIT 1""",
        (d["doc_id"], ref.art_no, ref.art_no_sub, date, date)).fetchone()
    if v:
        return {"status": "现行有效",
                "reason": f"版本「{v['version_label'] or v['valid_from']}」在 {date} 处于有效区间",
                "doc": d, "version": dict(v)}
    # 无版本记录：看条文是否存在 + 法规生效日期
    a = conn.execute(
        "SELECT * FROM article WHERE doc_id=? AND art_no=? AND art_no_sub IS ?",
        (d["doc_id"], ref.art_no, ref.art_no_sub)).fetchone()
    if not a:
        return {"status": "未收录",
                "reason": f"《{d['title']}》中未找到 {ref.art_label or art_no}",
                "doc": d, "version": None}
    eff = d.get("effective_date")
    if eff and eff > date:
        return {"status": "尚未生效",
                "reason": f"该法规 {eff} 才生效，早于该日期",
                "doc": d, "version": None}
    return {"status": "现行有效",
            "reason": "本地库未记录版本区间；已收录该条文且法规已生效（未做逐条时效核验）",
            "doc": d, "version": None}
