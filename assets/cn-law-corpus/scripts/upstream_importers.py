"""上游格式专用导入器。

四个目标上游各有自己的落盘格式，`import_path` 的通用格式覆盖不了它们的
特有字段。本模块提供**精确的格式适配**，把各上游的原生字段映射到
本套件的统一 schema（L0 源层 / L1 文档层 / L2 条文层 / L3 版本层）。

适配器：

  lexifina   → lexifina_git        git 历史式：目录=法规，文件=条文；配 versions.json 做时间旅行
  whthomas   → whthomas_markdown   每法一 Markdown，YAML frontmatter + 正文分条
  tlgzs      → tlgzs_sqlite        SQLite（law_versions + law_articles），含版本/废止链
  thuboran   → thuboran_jsonl      JSONL，每行一条文，字段扁平

**四个适配器都只读本地文件，不联网。** 上游镜像需要用户自行取得
（见 references/acquisition.md）。
"""

from __future__ import annotations

import json
import os
import re
import sqlite3

from normalize import parse_article_full, sha256_text
from store import now_iso, upsert_articles, upsert_doc, upsert_versions

# ── 通用小工具 ──────────────────────────────────────────────────────────

# 「法律」/「行政法规」/「司法解释」… → (doc_type, level)
_TYPE_MAP = {
    "法律": ("法律", "法律"),
    "宪法": ("宪法", "宪法"),
    "行政法规": ("行政法规", "行政"),
    "司法解释": ("司法解释", "司法"),
    "部门规章": ("部门规章", "部门"),
    "地方政府规章": ("地方政府规章", "地方"),
    "地方性法规": ("地方性法规", "地方"),
    "法律解释": ("法律解释", "行政"),
    "立法解释": ("法律解释", "行政"),
    "监察法规": ("监察法规", "行政"),
    "党内法规": ("党内法规", "党内"),
    "修改决定": ("修改决定", "行政"),
    "修改、废止的决定": ("修改决定", "行政"),
    "有关法律问题的决定": ("有关法律问题的决定", "行政"),
    "有关法律问题和重大问题的决定": ("有关法律问题的决定", "行政"),
    "法规性决定": ("法规性决定", "行政"),
    "修正案": ("修正案", "行政"),
    "规范性文件": ("规范性文件", "行政"),
}

# 状态值归一：本套件用 中文 状态
_STATUS_MAP = {
    "有效": "有效", "effective": "有效", "现行有效": "有效", "施行": "有效",
    "已修改": "已修改", "已被修改": "已修改", "modified": "已修改",
    "已废止": "已废止", "repealed": "已废止", "废止": "已废止",
    "尚未生效": "尚未生效", "pending": "尚未生效", "未生效": "尚未生效",
    "历史版本": "已废止", "historical": "已废止",
    "7": "未知", "": "未知", "未知": "未知",
}


def _map_type(raw: str | None) -> tuple[str, str]:
    if not raw:
        return ("未分类", "其他")
    s = str(raw).strip()
    if s in _TYPE_MAP:
        return _TYPE_MAP[s]
    for k, v in _TYPE_MAP.items():
        if k in s:
            return v
    return ("未分类", "其他")


def _map_status(raw: str | None) -> str:
    if raw is None:
        return "未知"
    return _STATUS_MAP.get(str(raw).strip(), "未知")


def _norm_date(raw) -> str | None:
    """把各种日期写法归一为 YYYY-MM-DD。"""
    if not raw:
        return None
    s = str(raw).strip()
    m = re.match(r"^(\d{4})[-/年]?(\d{1,2})?[-/月]?(\d{1,2})?", s)
    if not m:
        return None
    y = m.group(1)
    mo = m.group(2) or "1"
    d = m.group(3) or "1"
    try:
        return f"{int(y):04d}-{int(mo):02d}-{int(d):02d}"
    except ValueError:
        return None


def _rel_to_source_dir(path: str, root: str) -> str:
    try:
        return os.path.relpath(path, root).replace("\\", "/")
    except ValueError:
        return path


# 「条目一」「全文」「前言」等**非编号条文块**标记。
# 刑法修正案这类文件没有"第N条"结构，整篇是一个文本块。
_NONART_RE = re.compile(
    r"^\s*(?:条目\s*[0-9零〇一二三四五六七八九十]+|全文|前言|序言|目录|附则|说明)"
    r"\s*[、.．:：]?\s*$")


def _is_non_article(raw: str) -> bool:
    """判断条号字段是否为"非编号文本块"标记。"""
    if not raw:
        return True
    return bool(_NONART_RE.match(str(raw)))


# ═══════════════════════════════════════════════════════════════════════
# 1) lexifina/china-law —— git 历史式
# ═══════════════════════════════════════════════════════════════════════

# 布局：法律/<名称>/第NNN条.md、第NNN条之K.md；宪法/；地方/ 等
_LEX_CAT_RE = re.compile(r"^(宪法|法律|行政法规|司法解释|部门规章|地方性法规|"
                         r"地方政府规章|法律解释|党内法规|规范性文件|公报|条约|案例|"
                         r"修改和废止|法律文书|行政复议决定|决定|监察法规)/")


def _lex_article_from_filename(fname: str) -> str | None:
    """第NNN条.md → 「第NNN条」；第NNN条之K.md → 「第NNN条之K」。"""
    m = re.match(r"^第(\d+)条(?:之([一二三四五六七八九十]+))?\.md$", fname)
    if m:
        return m.group(0)[:-3]
    m = re.match(r"^第([0-9零〇一二三四五六七八九十百千]+)条(?:之([一二三四五六七八九十]+))?\.md$",
                 fname)
    if m:
        return m.group(0)[:-3]
    return None


def import_lexifina(conn, root: str, source_id: str = "lexifina-china-law") -> dict:
    """从 lexifina/china-law 的工作树导入。

    目录结构即法规：`<类别>/<法规名>/第N条.md`。
    `data/versions.json` 提供版本区间（in_force / until），用于 L3 时间旅行。
    """
    stats = _blank_stats()
    versions_map = _load_lex_versions(root)

    acts = 0
    for cat_dir in sorted(_listdirs(root)):
        if not _LEX_CAT_RE.match(cat_dir + "/"):
            continue
        cat_path = os.path.join(root, cat_dir)
        for act_dir in sorted(_listdirs(cat_path)):
            act_path = os.path.join(cat_path, act_dir)
            art_files = sorted(
                f for f in os.listdir(act_path)
                if f.endswith(".md") and _lex_article_from_filename(f))
            if not art_files:
                continue
            doc_type, level = _map_type(cat_dir)
            title = _lex_title(act_dir, cat_dir, versions_map)
            arts = []
            for f in art_files:
                raw_no = _lex_article_from_filename(f)
                text = _read_text(os.path.join(act_path, f))
                arts.append({
                    "art_no_raw": raw_no,
                    "text": text,
                    "heading": None,
                })
            arts.sort(key=lambda a: (parse_article_full(a["art_no_raw"]).art_no,
                                     parse_article_full(a["art_no_raw"]).art_no_sub or ""))
            d = {
                "title": title,
                "doc_type": doc_type,
                "level": level,
                "status": "有效",
                "source_id": source_id,
                "source_doc_id": f"{cat_dir}/{act_dir}",
                "source_url": "https://github.com/lexifina/china-law",
                "retrieved_at": now_iso(),
                "articles": arts,
            }
            _ingest(conn, d, stats)
            acts += 1

            # L3 版本：把 versions.json 的版本区间灌进去
            vlist = versions_map.get(title) or versions_map.get(act_dir)
            if vlist:
                vs = _lex_versions_to_rows(vlist, arts)
                if vs:
                    upsert_versions(conn, _last_doc_id(conn, d), vs)

    stats["notes"] = f"lexifina: 导入法规 {acts} 部"
    return stats


def _lex_title(act_dir: str, cat_dir: str, versions_map: dict) -> str:
    """目录名可能省略「中华人民共和国」前缀，需还原全称。"""
    if act_dir in versions_map:
        return act_dir
    if cat_dir == "宪法" and not act_dir.startswith("中华人民共和国"):
        return "中华人民共和国" + act_dir
    if cat_dir in ("法律", "行政法规", "司法解释", "部门规章") \
            and not act_dir.startswith("中华人民共和国"):
        return "中华人民共和国" + act_dir
    return act_dir


def _load_lex_versions(root: str) -> dict:
    """读 data/versions.json → {法规名: [version, ...]}。"""
    p = os.path.join(root, "data", "versions.json")
    if not os.path.exists(p):
        p = os.path.join(root, "versions.json")
    if not os.path.exists(p):
        return {}
    try:
        with open(p, encoding="utf-8-sig") as fh:
            data = json.load(fh)
    except Exception:
        return {}
    out = {}
    if isinstance(data, dict):
        if "act" in data and "versions" in data:
            out[data["act"]] = data["versions"]
        else:
            for k, v in data.items():
                if isinstance(v, list):
                    out[k] = v
    elif isinstance(data, list):
        for item in data:
            if isinstance(item, dict) and "act" in item:
                out[item["act"]] = item.get("versions", [])
    return out


def _lex_versions_to_rows(vlist: list, arts: list) -> list[dict]:
    """把 lexifina 的版本记录转成本套件的 L3 行。

    lexifina 的每条 version 有 in_force（生效日）与 until（失效日，缺省=现行）
    以及 affecting（该版本涉及的条文列表）。本套件按版本区间 + 涉及条文落行。
    """
    rows = []
    for v in vlist:
        if not isinstance(v, dict):
            continue
        vf = _norm_date(v.get("in_force"))
        vt = _norm_date(v.get("until"))
        label = v.get("kind") or ""
        affecting = v.get("affecting") or []
        if not vf:
            continue
        if not affecting:
            # 无条文清单：视为该法规整体生效
            rows.append({"art_no": -1, "valid_from": vf, "valid_to": vt,
                         "version_label": label, "text": ""})
            continue
        for item in affecting:
            ref = parse_article_full(item)
            if ref.art_no < 0:
                continue
            rows.append({"art_no": ref.art_no, "art_no_sub": ref.art_no_sub,
                         "valid_from": vf, "valid_to": vt,
                         "version_label": label, "text": ""})
    return rows


# ═══════════════════════════════════════════════════════════════════════
# 2) whthomas/china-laws —— 每法一 Markdown + YAML frontmatter
# ═══════════════════════════════════════════════════════════════════════

_WT_FM = re.compile(r"^---\s*\n(.*?)\n---\s*\n", re.S)

# whthomas 的条文有两种写法，都要认：
#   ① 「## 第二十三条」          —— Markdown 标题式
#   ② 「第二十三条  为了规范…」  —— 段落起始式（正文里最常见）
# 章节标题：第一章 / 第一节 / 一、 之类
_WT_HEADING = re.compile(
    r"^#{0,4}\s*((?:第[一二三四五六七八九十百]+[章节编])|[一二三四五六七八九十]+、)\s*(.+?)\s*$")
_WT_ART = re.compile(
    r"^#{0,4}\s*第\s*([0-9零〇○一二三四五六七八九十百千万亿]+)\s*条"
    r"(?:\s*之\s*([一二三四五六七八九十]+))?\s*[、.．]?\s*(.*)$")

# 「条目一」「全文」「前言」「目录」等**非条文块**标记。
# 修正案这类文件没有"第N条"结构，整篇是一个文本块。
_WT_NONART = re.compile(
    r"^#{0,4}\s*(条目\s*[0-9零〇一二三四五六七八九十]+|全文|前言|序言|目录|附则|说明)\s*[、.．:：]?\s*(.*)$")


def _wt_parse_frontmatter(raw: str) -> dict:
    m = _WT_FM.match(raw)
    if not m:
        return {}, raw
    body = raw[m.end():]
    meta = {}
    for line in m.group(1).splitlines():
        if ":" not in line or line.strip().startswith("#"):
            continue
        k, v = line.split(":", 1)
        v = v.strip().strip('"').strip("'")
        if v.startswith("[") and v.endswith("]"):
            meta[k.strip()] = [x.strip().strip('"').strip("'")
                               for x in v[1:-1].split(",") if x.strip()]
        else:
            meta[k.strip()] = v
    return meta, body


def _wt_split_articles(body: str) -> list[dict]:
    """切分 whthomas 正文。

    关键：条号出现在**段落开头**（`第一条  为了规范…`），不是 Markdown 标题。
    只认 `## 第N条` 会漏掉 99% 的条文。
    """
    arts: list[dict] = []
    cur: dict | None = None
    heading: str | None = None

    for line in body.splitlines():
        if not line.strip():
            if cur is not None:
                cur["lines"].append("")
            continue

        m = _WT_ART.match(line)
        # 必须是条号行，且后面确实跟着正文或行尾（避免把「第十二章」类误判）
        if m and (m.group(3).strip() or line.rstrip().endswith(("条", "条之一", "条：", "条:"))):
            if cur:
                cur["text"] = "\n".join(cur["lines"]).strip()
                arts.append(cur)
            no_raw = ("第" + m.group(1) + "条"
                      + (f"之{m.group(2)}" if m.group(2) else ""))
            cur = {"art_no_raw": no_raw, "text": "", "lines": [],
                   "heading": heading, "seq": len(arts)}
            rest = m.group(3).strip()
            if rest:
                cur["lines"].append(rest)
            continue

        mn = _WT_NONART.match(line)
        if mn:
            if cur:
                cur["text"] = "\n".join(cur["lines"]).strip()
                arts.append(cur)
            # 非条文块：art_no_raw 以标记保留原文，art_no=-2 表示"非编号条文"
            cur = {"art_no_raw": mn.group(1).strip(), "text": "",
                   "lines": [mn.group(2)], "heading": heading,
                   "seq": len(arts), "non_article": True}
            continue

        h = _WT_HEADING.match(line)
        if h and cur is None:
            heading = f"{h.group(1)} {h.group(2).strip()}"
            continue

        if cur is not None:
            cur["lines"].append(line)

    if cur:
        cur["text"] = "\n".join(cur["lines"]).strip()
        arts.append(cur)
    for a in arts:
        a.pop("lines", None)
    return arts


def import_whthomas(conn, root: str, source_id: str = "whthomas-china-laws") -> dict:
    """从 whthomas/china-laws 的 markdown 树导入。

    目录结构：`markdown/<类别>/<法规名>.md`，YAML frontmatter 含
    id / title / office / publish / effective_date / type / status / url。
    """
    stats = _blank_stats()
    base = root
    md_root = os.path.join(root, "markdown")
    if os.path.isdir(md_root):
        base = md_root
    acts = 0
    for dp, _dn, fns in os.walk(base):
        for fn in sorted(fns):
            if not fn.lower().endswith(".md"):
                continue
            fp = os.path.join(dp, fn)
            raw = _read_text(fp)
            meta, body = _wt_parse_frontmatter(raw)
            title = meta.get("title") or os.path.splitext(fn)[0]
            doc_type, level = _map_type(meta.get("type"))
            arts = _wt_split_articles(body)
            if not arts and not meta.get("title"):
                continue
            d = {
                "title": title,
                "doc_type": doc_type,
                "level": level,
                "issuer": meta.get("office"),
                "publish_date": _norm_date(meta.get("publish")),
                "effective_date": _norm_date(meta.get("effective_date")),
                "status": _map_status(meta.get("status")),
                "source_id": source_id,
                "source_doc_id": meta.get("id") or sha256_text(title)[:16],
                "source_url": meta.get("url") or meta.get("source_url"),
                "retrieved_at": now_iso(),
                "content_sha256": sha256_text(raw),
                "articles": arts,
            }
            _ingest(conn, d, stats)
            acts += 1
    stats["notes"] = f"whthomas: 导入法规 {acts} 部"
    return stats


# ═══════════════════════════════════════════════════════════════════════
# 3) tlgzs/china-law-search —— SQLite（版本 + 条文 + 废止链）
# ═══════════════════════════════════════════════════════════════════════

def import_tlgzs(conn, db_path: str, source_id: str = "tlgzs-china-law-search") -> dict:
    """从 tlgzs 的 SQLite 库导入。

    库含 `law_versions`（法规版本，含 status/superseded_by/superseded_at/
    repeal_date/replaced_by/source_file/source_sha256）与
    `law_articles`（条文，含 article_number/article_suffix/content/content_hash）。
    废止链（repealed_by / replaced_by / superseded_by）映射到 L1 的
    amended_by / repealed_by 与 L3 的 valid_to。
    """
    stats = _blank_stats()
    if not os.path.exists(db_path):
        raise SystemExit(f"找不到 SQLite 库: {db_path}")
    src = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    src.row_factory = sqlite3.Row

    if not _table_exists(src, "law_versions"):
        raise SystemExit(
            f"{db_path} 缺 law_versions 表 —— 不是 tlgzs/china-law-search 格式。\n"
            f"该上游的库在 GitHub Release 里下载（~1.3GB）。")
    if not _table_exists(src, "law_articles"):
        raise SystemExit(f"{db_path} 缺 law_articles 表")

    versions = {r["id"]: dict(r) for r in src.execute("SELECT * FROM law_versions")}
    # 按 law_name 归组条文
    grouped: dict[int, list] = {}
    for r in src.execute("SELECT * FROM law_articles ORDER BY id"):
        grouped.setdefault(r["version_id"], []).append(dict(r))

    acts = 0
    for vid, v in versions.items():
        arts_rows = grouped.get(vid, [])
        if not arts_rows and v.get("article_count", 0) == 0:
            continue
        doc_type, level = _map_type(v.get("law_type_label") or v.get("law_type"))
        arts = []
        for a in arts_rows:
            no = (a.get("article_number") or "").strip()
            suffix = (a.get("article_suffix") or "").strip()
            raw_no = no + (suffix if suffix else "")
            arts.append({
                "art_no_raw": raw_no,
                "text": a.get("content") or a.get("article") or "",
                "heading": a.get("chapter") or a.get("section"),
            })
        arts.sort(key=lambda a: parse_article_full(a["art_no_raw"]).art_no)
        d = {
            "title": v.get("law_name"),
            "doc_type": doc_type,
            "level": level,
            "issuer": v.get("issuing_authority"),
            "publish_date": _norm_date(v.get("publish_date")),
            "effective_date": _norm_date(v.get("effective_date")),
            "status": _map_status(v.get("status")),
            "source_id": source_id,
            "source_doc_id": str(vid),
            "source_url": v.get("source_url"),
            "retrieved_at": now_iso(),
            "articles": arts,
        }
        # 废止 / 被取代关系
        sup = v.get("superseded_by")
        if sup and sup in versions:
            d["repealed_by"] = json.dumps(
                [versions[sup].get("law_name")], ensure_ascii=False)
            # L3：旧版本的失效日
            vt = _norm_date(v.get("superseded_at"))
            if vt:
                upsert_versions(conn, _last_doc_id(conn, d), [{
                    "art_no": -1, "valid_from": d["effective_date"] or vt,
                    "valid_to": vt,
                    "version_label": f"被 {versions[sup].get('law_name')} 取代",
                    "text": "",
                }])
        rep = v.get("replaced_by")
        if rep:
            d["amended_by"] = json.dumps([rep], ensure_ascii=False)
        _ingest(conn, d, stats)
        acts += 1
    src.close()
    stats["notes"] = f"tlgzs: 导入法规 {acts} 部"
    return stats


def _table_exists(conn, name: str) -> bool:
    r = conn.execute(
        "SELECT count(*) c FROM sqlite_master WHERE type='table' AND name=?",
        (name,)).fetchone()
    return bool(r and r[0])


# ═══════════════════════════════════════════════════════════════════════
# 4) THUboran/china-law-mcp —— JSONL（每行一条文）
# ═══════════════════════════════════════════════════════════════════════

def import_thuboran_sqlite(conn, db_path: str,
                            source_id: str = "thuboran-china-law-mcp") -> dict:
    """从 THUboran 的 SQLite 语料库导入。

    库含 `laws`（378 部：law_id / law_name / doc_type / level / issuing_body /
    publish_date / effective_date / version_date / status / law_department）
    与 `articles`（26,196 条：chapter / section / article_no / article_no_arabic /
    article_text）。
    """
    stats = _blank_stats()
    if not os.path.exists(db_path):
        raise SystemExit(f"找不到 SQLite 库: {db_path}")
    src = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    src.row_factory = sqlite3.Row
    if not _table_exists(src, "laws"):
        raise SystemExit(f"{db_path} 缺 laws 表 —— 不是 THUboran/china-law-mcp 格式")

    grouped: dict[str, list] = {}
    for r in src.execute("SELECT * FROM articles ORDER BY id"):
        grouped.setdefault(r["law_id"], []).append(dict(r))

    acts = 0
    for law in src.execute("SELECT * FROM laws ORDER BY law_name"):
        law = dict(law)
        arts = []
        for a in grouped.get(law["law_id"], []):
            raw_no = (a.get("article_no") or "").strip()
            arts.append({
                "art_no_raw": raw_no,
                "text": a.get("article_text") or "",
                "heading": a.get("chapter") or a.get("section"),
                "non_article": _is_non_article(raw_no),
            })
        arts.sort(key=lambda a: parse_article_full(a["art_no_raw"]).art_no)
        doc_type, level = _map_type(law.get("doc_type"))
        d = {
            "title": law.get("law_name"),
            "doc_type": doc_type,
            "level": level or law.get("level") or "其他",
            "issuer": law.get("issuing_body"),
            "publish_date": _norm_date(law.get("publish_date")),
            "effective_date": _norm_date(law.get("effective_date")),
            "status": _map_status(law.get("status")),
            "source_id": source_id,
            "source_doc_id": law.get("law_id"),
            "retrieved_at": now_iso(),
            "articles": arts,
        }
        vd = _norm_date(law.get("version_date")) or d["effective_date"]
        if vd:
            upsert_versions(conn, _last_doc_id(conn, d), [{
                "art_no": -1, "valid_from": vd, "valid_to": None,
                "version_label": "现行", "text": "",
            }])
        _ingest(conn, d, stats)
        acts += 1
    src.close()
    stats["notes"] = f"thuboran: 导入法规 {acts} 部"
    return stats


def import_thuboran(conn, jsonl_path: str, source_id: str = "thuboran-china-law-mcp") -> dict:
    """从 THUboran 的 JSONL 语料导入。

    每行含 law_id / law_name / article_no / article_text，
    可选 doc_type / level / issuing_body / publish_date / effective_date /
    version_date / status / chapter / section / article_no_arabic / law_department。
    """
    stats = _blank_stats()
    if not os.path.exists(jsonl_path):
        raise SystemExit(f"找不到 JSONL: {jsonl_path}")
    grouped: dict[str, dict] = {}
    with open(jsonl_path, encoding="utf-8-sig") as fh:
        for line in fh:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            try:
                rec = json.loads(line)
            except Exception as e:
                stats["errors"] += 1
                stats["notes"] += f"JSON 解析失败: {e}; "
                continue
            law_id = rec.get("law_id") or rec.get("law_name")
            g = grouped.setdefault(law_id, {"meta": rec, "arts": []})
            g["arts"].append({
                "art_no_raw": rec.get("article_no") or "",
                "text": rec.get("article_text") or rec.get("text") or "",
                "heading": rec.get("chapter") or rec.get("section"),
                "non_article": _is_non_article(rec.get("article_no") or ""),
            })
    for law_id, g in grouped.items():
        m = g["meta"]
        doc_type, level = _map_type(m.get("doc_type"))
        arts = g["arts"]
        arts.sort(key=lambda a: parse_article_full(a["art_no_raw"]).art_no)
        d = {
            "title": m.get("law_name"),
            "doc_type": doc_type,
            "level": level,
            "issuer": m.get("issuing_body"),
            "publish_date": _norm_date(m.get("publish_date")),
            "effective_date": _norm_date(m.get("effective_date")),
            "status": _map_status(m.get("status")),
            "source_id": source_id,
            "source_doc_id": str(law_id),
            "retrieved_at": now_iso(),
            "articles": arts,
        }
        # L3：单版本法规
        vd = _norm_date(m.get("version_date")) or d["effective_date"]
        if vd:
            upsert_versions(conn, _last_doc_id(conn, d), [{
                "art_no": -1, "valid_from": vd, "valid_to": None,
                "version_label": "现行", "text": "",
            }])
        _ingest(conn, d, stats)
    stats["notes"] = f"thuboran: 导入法规 {len(grouped)} 部"
    return stats


# ── 共用小工具 ──────────────────────────────────────────────────────────

def _blank_stats() -> dict:
    return {"docs_added": 0, "docs_updated": 0, "docs_skipped": 0,
            "arts_added": 0, "arts_updated": 0, "errors": 0,
            "started_at": now_iso(), "finished_at": now_iso(), "notes": ""}


def _read_text(path: str) -> str:
    with open(path, encoding="utf-8-sig", errors="replace") as fh:
        return fh.read()


def _listdirs(path: str) -> list[str]:
    try:
        return sorted(d for d in os.listdir(path)
                      if os.path.isdir(os.path.join(path, d)) and d != ".git")
    except Exception:
        return []


def _ingest(conn, d: dict, stats: dict) -> None:
    try:
        doc_id, action = upsert_doc(conn, d)
    except Exception as e:
        stats["errors"] += 1
        stats["notes"] += f"文档写入失败 {d.get('title')!r}: {e}; "
        return
    if action == "added":
        stats["docs_added"] += 1
    else:
        stats["docs_updated"] += 1
    a, u = upsert_articles(conn, doc_id, d.get("articles") or [])
    stats["arts_added"] += a
    stats["arts_updated"] += u
    d["_doc_id"] = doc_id


def _last_doc_id(conn, d: dict) -> str:
    if "_doc_id" in d:
        return d["_doc_id"]
    r = conn.execute(
        "SELECT doc_id FROM doc WHERE source_id=? AND source_doc_id=?",
        (d.get("source_id"), d.get("source_doc_id"))).fetchone()
    return r["doc_id"] if r else ""
