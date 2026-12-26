"""导入器 —— 从用户本地已取得的文件导入。

支持格式：
  jsonl        每行一个 JSON：{"title":..., "doc_type":..., "articles":[{"art_no_raw":..., "text":...}]}
  markdown-dir 每部法规一个 .md，文件头 frontmatter 携带元数据，正文用「## 第N条」分条
  docx-dir     每部法规一个 .docx（需要 python-docx，可选依赖）
  legal-data-docx  lawtext 镜像目录结构：按目录层级推断法规类型

**不提供网络抓取。** flk.npc.gov.cn 的 robots.txt 明确禁止自动化访问，
所有数据必须由用户人工从官方页面下载后导入本地。
"""

from __future__ import annotations

import datetime as _dt
import json
import os
import re

from normalize import parse_article_full, sha256_file, sha256_text
from store import now_iso, upsert_articles, upsert_doc, upsert_versions

# markdown 分条：## 第二十三条  /  ## 第23条  /  ## 第二十三条之一
_MD_ART = re.compile(
    r"^#{1,4}\s*第?\s*([0-9零〇一二三四五六七八九十百千万亿]+)\s*条"
    r"(?:\s*之\s*([一二三四五六七八九十]+))?\s*[、.．]?\s*(.*)$"
)

_MD_FM = re.compile(r"^---\s*\n(.*?)\n---\s*\n", re.S)


def _fm(text: str) -> tuple[dict, str]:
    """解析 YAML frontmatter（极简实现，只支持 key: value 与 key: [a, b]）。"""
    m = _MD_FM.match(text)
    if not m:
        return {}, text
    raw, body = m.group(1), text[m.end():]
    out = {}
    for line in raw.splitlines():
        if ":" not in line or line.strip().startswith("#"):
            continue
        k, v = line.split(":", 1)
        k = k.strip()
        v = v.strip().strip('"').strip("'")
        if v.startswith("[") and v.endswith("]"):
            out[k] = [x.strip().strip('"').strip("'")
                      for x in v[1:-1].split(",") if x.strip()]
        else:
            out[k] = v
    return out, body


def _split_articles(body: str) -> list[dict]:
    """把法规正文切成条文。"""
    arts = []
    cur = None
    heading = None
    for line in body.splitlines():
        h = re.match(r"^#{1,3}\s+(.+?)\s*$", line)
        if h and not _MD_ART.match(line):
            heading = h.group(1)
            continue
        m = _MD_ART.match(line)
        if m:
            if cur:
                cur["text"] = "\n".join(cur["lines"]).strip()
                arts.append(cur)
            no_raw = m.group(1) + "条" + (f"之{m.group(2)}" if m.group(2) else "")
            ref = parse_article_full(no_raw)
            cur = {"art_no_raw": m.group(1) + "条" + (f"之{m.group(2)}" if m.group(2) else ""),
                   "text": "", "lines": [], "heading": heading,
                   "seq": len(arts)}
        elif cur is not None:
            cur["lines"].append(line)
    if cur:
        cur["text"] = "\n".join(cur["lines"]).strip()
        arts.append(cur)
    for a in arts:
        a.pop("lines", None)
        if not a.get("heading"):
            a["heading"] = None
    return arts


def _walk(path: str):
    if os.path.isfile(path):
        yield path
        return
    for root, _dirs, files in os.walk(path):
        for f in sorted(files):
            yield os.path.join(root, f)


def _infer_doc_type(rel_path: str, source_id: str) -> tuple[str, str]:
    """从目录结构推断法规类型与层级。返回 (doc_type, level)。"""
    p = rel_path.replace("\\", "/")
    mapping = [
        ("宪法", ("宪法", "宪法")),
        ("法律", ("法律", "法律")),
        ("行政法规", ("行政法规", "行政")),
        ("司法解释", ("司法解释", "司法")),
        ("部门规章", ("部门规章", "部门")),
        ("地方性法规", ("地方性法规", "地方")),
        ("地方政府规章", ("地方政府规章", "地方")),
        ("法律解释", ("法律解释", "行政")),
        ("党内法规", ("党内法规", "党内")),
    ]
    for key, val in mapping:
        if f"/{key}/" in p or p.endswith(f"/{key}") or f"/{key}" in p:
            return val
    return ("未分类", "其他")


def _import_jsonl(conn, path, source_id, stats):
    # utf-8-sig：容忍 Windows 写入的 BOM（上游镜像的 jsonl 常带 BOM）
    with open(path, encoding="utf-8-sig") as fh:
        for line in fh:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            try:
                d = json.loads(line)
            except Exception as e:
                stats["errors"] += 1
                stats.setdefault("notes", "")
                stats["notes"] += f"JSON 解析失败: {e}; "
                continue
            _ingest_doc(conn, d, source_id, stats)


def _import_markdown(conn, path, source_id, stats):
    for fp in _walk(path):
        if not fp.lower().endswith((".md", ".markdown", ".txt")):
            continue
        with open(fp, encoding="utf-8", errors="replace") as fh:
            raw = fh.read()
        if raw.startswith("\ufeff"):
            raw = raw[1:]
        meta, body = _fm(raw)
        if not meta.get("title"):
            # 无 frontmatter：用文件名，并把正文首行 # 标题当标题
            base = os.path.splitext(os.path.basename(fp))[0]
            first = ""
            for line in body.splitlines():
                if line.strip():
                    first = line.strip().lstrip("#").strip()
                    break
            meta["title"] = meta.get("title") or (first or base)
        rel = os.path.relpath(fp, path if os.path.isdir(path) else os.path.dirname(path))
        d = dict(meta)
        d.setdefault("source_doc_id", sha256_file(fp)[:16])
        d.setdefault("source_url", meta.get("source_url"))
        d.setdefault("retrieved_at", now_iso())
        d.setdefault("content_sha256", sha256_text(raw))
        d["articles"] = _split_articles(body)
        _ingest_doc(conn, d, source_id, stats)


def _import_docx(conn, path, source_id, stats):
    try:
        import docx  # type: ignore
    except ImportError:
        stats["errors"] += 1
        stats.setdefault("notes", "")
        stats["notes"] += ("docx 导入需要 python-docx（pip install python-docx）；"
                           "或先转换为 markdown/jsonl 再导入。")
        return
    for fp in _walk(path):
        if not fp.lower().endswith(".docx"):
            continue
        try:
            document = docx.Document(fp)
        except Exception as e:
            stats["errors"] += 1
            stats.setdefault("notes", "")
            stats["notes"] += f"docx 打开失败 {os.path.basename(fp)}: {e}; "
            continue
        paras = [p.text for p in document.paragraphs]
        body = "\n".join(paras)
        # 标题取首个非空段落
        title = next((p.strip() for p in paras if p.strip()), "")
        rel = os.path.relpath(fp, path if os.path.isdir(path) else os.path.dirname(path))
        dt, lv = _infer_doc_type(rel, source_id)
        d = {
            "title": title,
            "doc_type": dt,
            "level": lv,
            "status": "未知",
            "source_doc_id": sha256_file(fp)[:16],
            "retrieved_at": now_iso(),
            "content_sha256": sha256_file(fp),
            "articles": _split_articles(body),
        }
        _ingest_doc(conn, d, source_id, stats)


def _ingest_doc(conn, d: dict, source_id: str, stats: dict) -> None:
    d = dict(d)
    d["source_id"] = source_id
    d.setdefault("status", "未知")
    try:
        doc_id, action = upsert_doc(conn, d)
    except Exception as e:
        stats["errors"] += 1
        stats.setdefault("notes", "")
        stats["notes"] += f"文档写入失败 {d.get('title')!r}: {e}; "
        return
    if action == "added":
        stats["docs_added"] += 1
    else:
        stats["docs_updated"] += 1

    arts = d.get("articles") or []
    a, u = upsert_articles(conn, doc_id, arts)
    stats["arts_added"] += a
    stats["arts_updated"] += u

    vs = d.get("versions") or []
    if vs:
        upsert_versions(conn, doc_id, vs)


def import_path(conn, source_id: str, path: str, fmt: str = "auto") -> dict:
    """导入入口。返回统计。"""
    stats = {"docs_added": 0, "docs_updated": 0, "docs_skipped": 0,
             "arts_added": 0, "arts_updated": 0, "errors": 0,
             "started_at": now_iso(), "finished_at": now_iso(), "notes": ""}
    if not os.path.exists(path):
        raise SystemExit(f"路径不存在: {path}")

    if fmt == "auto":
        if os.path.isfile(path) and path.lower().endswith(".jsonl"):
            fmt = "jsonl"
        elif os.path.isfile(path) and path.lower().endswith(".docx"):
            fmt = "docx-dir"
        else:
            fmt = "markdown-dir"

    if fmt == "jsonl":
        _import_jsonl(conn, path, source_id, stats)
    elif fmt == "markdown-dir":
        _import_markdown(conn, path, source_id, stats)
    elif fmt in ("docx-dir", "legal-data-docx"):
        _import_docx(conn, path, source_id, stats)

    stats["finished_at"] = now_iso()
    return stats
