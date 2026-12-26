"""引用核验 —— 检测假引法条、篡改引文、未标注断言、已失效引用。

检查项（继承 legal-hallu-guard 的三检查设计，改为主查本地库）：
  FABRICATED_CITATION  P0  引用的 (法规名, 条号) 在本地库中不存在
  MISQUOTED_TEXT       P0  引用的条文文字与本地库该条不一致
  UNCITED_CLAIM        P1  出现法律断言词但无任何引用
  OUTDATED_CITATION    P0  引用的条文在给定日期已失效
"""

from __future__ import annotations

import re
import sqlite3

from normalize import parse_article_full, to_halfwidth
from query import resolve_doc

# 法律断言词（闭集）：出现即视为一条法律断言，需有引用支撑
ASSERTION_TERMS = [
    "应当", "不得", "有权", "构成", "无效", "视为", "负责", "承担",
    "可以解除", "应当赔偿", "依法", "必须", "不得约定", "应当支付",
]

# 引用模式：《法规名》第N条 / 第N条《法规名》 / 法规名 第N条
CITE_PATTERNS = [
    re.compile(r"《([^》]{2,60})》\s*第\s*([0-9零〇一二三四五六七八九十百千万亿]+)\s*条"
               r"(?:\s*之\s*([一二三四五六七八九十]+))?"),
    re.compile(r"《([^》]{2,60})》\s*第([0-9]+)\s*条"),
    re.compile(r"《([^》]{2,60})》\s*([0-9]+)\s*条"),
]

# 引文块：引号/书名号内的连续文字，用于比对条文原文
QUOTE_PATTERNS = [
    re.compile(r"[“\"]([^”\"]{10,400})[”\"]"),
    re.compile(r"「([^」]{10,400})」"),
]


def _norm_for_compare(s: str) -> str:
    """比对用归一：去空白、去标点、全角转半角。"""
    s = to_halfwidth(s or "")
    s = re.sub(r"[\s　,，。.、;；:：!！?？'\"“”‘’()（）\[\]【】<>《》〈〉\-—–_]+", "", s)
    return s


# 句子边界：用于把断言归到「所在句」，从而判断该句是否已有引用支撑
_SENT_SPLIT = re.compile(r"(?<=[。！？；!?;\n])")


def _sentences(text: str) -> list[tuple[int, str]]:
    """返回 [(起始偏移, 句子文本)]。"""
    out = []
    pos = 0
    for part in _SENT_SPLIT.split(text):
        if part:
            out.append((pos, part))
        pos += len(part)
    return out


def _assertion_hits(sent: str, offset: int) -> list[tuple[int, str]]:
    """句内法律断言词命中，长词优先且不重叠。"""
    hits = []
    taken = []   # 已占用区间
    for term in sorted(ASSERTION_TERMS, key=len, reverse=True):
        start = 0
        while True:
            i = sent.find(term, start)
            if i < 0:
                break
            start = i + len(term)
            if any(i >= s and i < e for s, e in taken):
                continue
            taken.append((i, i + len(term)))
            hits.append((offset + i, term))
    return hits


def extract_citations(text: str) -> list[dict]:
    """抽取文本中的法条引用。"""
    cites = []
    seen = set()
    for pat in CITE_PATTERNS:
        for m in pat.finditer(text):
            law = m.group(1).strip()
            no_raw = m.group(2)
            sub = m.group(3) if m.lastindex and m.lastindex >= 3 else None
            if sub:
                no_raw = f"{no_raw}条之{sub}"
            ref = parse_article_full(f"{no_raw}条")
            key = (law, ref.art_no, ref.art_no_sub)
            if key in seen:
                continue
            seen.add(key)
            cites.append({
                "law": law,
                "art_no": ref.art_no,
                "art_no_sub": ref.art_no_sub,
                "art_label": ref.art_label,
                "pos": m.start(),
                "matched": m.group(0),
                "parsed": ref.art_no >= 0,
            })
    return cites


def verify_text(conn: sqlite3.Connection, text: str,
                as_of: str | None = None) -> dict:
    """核验一段文本中的法条引用。"""
    findings = []
    cites = extract_citations(text)

    for c in cites:
        if not c["parsed"]:
            findings.append({
                "level": "P0", "type": "UNPARSEABLE_CITATION",
                "law": c["law"], "art_no": c["matched"], "pos": c["pos"],
                "detail": f"条号无法解析: {c['matched']}",
            })
            continue

        docs = resolve_doc(conn, c["law"])
        if not docs:
            findings.append({
                "level": "P0", "type": "FABRICATED_CITATION",
                "law": c["law"], "art_no": c["art_label"], "pos": c["pos"],
                "detail": f"本地库中未收录《{c['law']}》",
            })
            continue

        d = docs[0]
        a = conn.execute(
            "SELECT * FROM article WHERE doc_id=? AND art_no=? AND art_no_sub IS ?",
            (d["doc_id"], c["art_no"], c["art_no_sub"])).fetchone()
        if a is None:
            findings.append({
                "level": "P0", "type": "FABRICATED_CITATION",
                "law": d["title"], "art_no": c["art_label"], "pos": c["pos"],
                "detail": f"《{d['title']}》中不存在 {c['art_label']}",
            })
            continue

        if as_of:
            # 只有在「该条存在版本记录」时才可能判定失效。
            # 没有版本数据 ≠ 已失效，只代表无法核验，不能误报。
            has_ver = conn.execute(
                "SELECT count(*) c FROM article_version WHERE doc_id=? AND art_no=? AND art_no_sub IS ?",
                (d["doc_id"], c["art_no"], c["art_no_sub"])).fetchone()["c"]
            if has_ver:
                v = conn.execute(
                    """SELECT * FROM article_version
                       WHERE doc_id=? AND art_no=? AND art_no_sub IS ?
                         AND valid_from <= ? AND (valid_to IS NULL OR valid_to > ?)
                       LIMIT 1""",
                    (d["doc_id"], c["art_no"], c["art_no_sub"], as_of, as_of)).fetchone()
                if v is None:
                    findings.append({
                        "level": "P0", "type": "OUTDATED_CITATION",
                        "law": d["title"], "art_no": c["art_label"], "pos": c["pos"],
                        "detail": f"该条在 {as_of} 不处于有效区间",
                    })

    # 未标注断言：按「句」判断该句是否已有引用支撑
    cited_spans = [(c["pos"], c["pos"] + len(c["matched"])) for c in cites]
    uniq_assertions = []
    for off, sent in _sentences(text):
        hits = _assertion_hits(sent, off)
        for pos, term in hits:
            uniq_assertions.append((pos, term))
        if not hits:
            continue
        # 该句是否有引用（引用位置落在句内）
        s_start, s_end = off, off + len(sent)
        has_cite = any(s_start <= cs < s_end for cs, _ in cited_spans)
        if has_cite:
            continue
        for pos, term in hits:
            findings.append({
                "level": "P1", "type": "UNCITED_CLAIM",
                "law": None, "art_no": None, "pos": pos,
                "detail": f"法律断言词「{term}」所在句没有引用支撑",
            })

    # 引文与原文比对
    for pat in QUOTE_PATTERNS:
        for m in pat.finditer(text):
            q = _norm_for_compare(m.group(1))
            if len(q) < 12:
                continue
            hit = False
            for row in conn.execute(
                    "SELECT a.text, d.title FROM article a JOIN doc d ON d.doc_id=a.doc_id"):
                if q in _norm_for_compare(row["text"]):
                    hit = True
                    break
            if not hit:
                findings.append({
                    "level": "P0", "type": "MISQUOTED_TEXT",
                    "law": None, "art_no": None, "pos": m.start(),
                    "detail": f"引文未能在本地库任何条文中逐字命中: {m.group(1)[:40]}…",
                })

    total_assertions = len(uniq_assertions)
    cite_defects = sum(1 for f in findings if f["level"] == "P0")
    claim_defects = sum(1 for f in findings if f["level"] == "P1")

    return {
        "citations_found": len(cites),
        "assertions_found": total_assertions,
        "defects": len(findings),
        "p0": cite_defects,
        "p1": claim_defects,
        "citation_defect_rate": round(cite_defects / max(1, len(cites)), 4),
        "claim_defect_rate": round(claim_defects / max(1, total_assertions), 4),
        "findings": sorted(findings, key=lambda f: (f["level"] != "P0", f["pos"])),
    }
