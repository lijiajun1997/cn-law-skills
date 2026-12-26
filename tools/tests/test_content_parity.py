#!/usr/bin/env python3
"""知识层结构完整性回归校验（开发期工具，不随技能包分发）。

检查知识层的**结构契约**是否仍然成立 —— 这些是脚本与文档之间的接口，
一旦破坏，场景 skill 里的导航就会指向不存在的东西：

    1. 头部形状      —— 每个知识文件以 3 行头部（等级 / 法域 / 核验要求）起始
    2. 条款 ID 集合  —— 条款库的 72 个 ID 齐全、无重复
    3. 条款四段结构  —— 每个条款都有 问题版 / 推荐措辞 / 法律依据 / 实务提示
    4. 风险关键词映射 —— 65 条「关键词→条款ID」全部指向存在的条款 ID
    5. 交叉引用      —— 文档里提到的 references/ 路径真实存在
    6. 案由卡        —— 30 件齐备，且头部完整

    python test_content_parity.py            # 全量
    python test_content_parity.py --offline  # 仅本地结构，不联网

退出码 0 = 通过。
"""

from __future__ import annotations

import argparse
import io
import os
import re
import sys
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
PKG = os.path.join(ROOT, "assets", "cn-law-practice")
REFS = os.path.join(PKG, "references")
CL = os.path.join(REFS, "clause-library")

CLAUSE_FILES = ["payment.md", "liability.md", "termination.md", "dispute-resolution.md",
                "notice.md", "quality.md", "subject.md",
                "term.md", "ip.md", "confidentiality.md"]

HEADER_KEYS = ["等级", "法域", "核验要求"]
CASE_TYPE_COUNT = 30


def read(p: str) -> str:
    return io.open(p, encoding="utf-8-sig").read()


def check_headers() -> list[str]:
    errs = []
    for dp, dn, fns in os.walk(REFS):
        dn[:] = [d for d in dn if d != "__pycache__"]
        for fn in sorted(fns):
            if not fn.endswith(".md"):
                continue
            p = os.path.join(dp, fn)
            head = "\n".join(read(p).splitlines()[:6])
            missing = [k for k in HEADER_KEYS if f"**{k}**" not in head]
            if missing:
                errs.append(f"{os.path.relpath(p, ROOT)}: 头部缺 {missing}")
    return errs


def clause_ids() -> dict[str, list[dict]]:
    """每个条款文件的 ID 与其「类别 + 适用立场」字段。"""
    out = {}
    for fn in CLAUSE_FILES:
        p = os.path.join(CL, fn)
        if not os.path.exists(p):
            continue
        t = read(p)
        items = []
        # 条款以四级标题给出：#### CL-PAY-01 价款/报酬确定条款
        for m in re.finditer(
                r"^####\s+(CL-[A-Z]{3}-\d+)\s*(.*?)\n(.*?)(?=^####\s+CL-[A-Z]{3}-\d+|\Z)",
                t, re.M | re.S):
            cid, title, body = m.group(1), m.group(2).strip(), m.group(3)
            cat = re.search(r"^-?\s*类别[：:]\s*(.+?)\s*\|", body, re.M)
            pos = re.search(r"适用立场[：:]\s*(.+)$", body, re.M)
            items.append({
                "id": cid,
                "title": title,
                "category": cat.group(1).strip() if cat else "",
                "position": pos.group(1).strip() if pos else "",
                "body": body,
            })
        out[fn] = items
    return out


def check_clauses() -> list[str]:
    errs = []
    data = clause_ids()
    all_ids = []
    for fn, items in data.items():
        if not items:
            errs.append(f"clause-library/{fn}: 未找到条款 ID")
            continue
        for it in items:
            all_ids.append(it["id"])
            if not it["category"]:
                errs.append(f"clause-library/{fn}: {it['id']} 缺「类别」")
            if not it["position"]:
                errs.append(f"clause-library/{fn}: {it['id']} 缺「适用立场」")
    dup = sorted({i for i in all_ids if all_ids.count(i) > 1})
    if dup:
        errs.append(f"条款 ID 重复: {dup}")
    if len(all_ids) != 72:
        errs.append(f"条款 ID 总数应为 72，实为 {len(all_ids)}")
    return errs


def check_four_part() -> list[str]:
    """每个条款必须有四段：问题版 / 推荐措辞 / 法律依据 / 实务提示。"""
    errs = []
    required = ["问题版", "推荐措辞", "法律依据", "实务提示"]
    for fn, items in clause_ids().items():
        for it in items:
            for part in required:
                if part not in it["body"]:
                    errs.append(f"clause-library/{fn}: {it['id']} 缺「{part}」")
    return errs


def check_keyword_map() -> list[str]:
    errs = []
    idx = os.path.join(CL, "_index.md")
    if not os.path.exists(idx):
        return ["clause-library/_index.md 缺失"]
    t = read(idx)
    valid = set()
    for items in clause_ids().values():
        valid.update(it["id"] for it in items)
    pairs = re.findall(r"CL-[A-Z]{3}-\d+", t)
    bad = sorted({x for x in pairs if x not in valid})
    if bad:
        errs.append(f"索引指向不存在的条款 ID: {bad}")
    if len(pairs) < 60:
        errs.append(f"风险关键词映射过少：{len(pairs)} 条")
    return errs


def check_cross_refs() -> list[str]:
    errs = []
    for dp, dn, fns in os.walk(PKG):
        dn[:] = [d for d in dn if d not in {"__pycache__", "data"}]
        for fn in sorted(fns):
            if not fn.endswith(".md"):
                continue
            p = os.path.join(dp, fn)
            t = read(p)
            for m in re.finditer(r"`(references/[A-Za-z0-9_./\-]+\.md)`", t):
                tgt = os.path.join(PKG, m.group(1).replace("/", os.sep))
                if not os.path.exists(tgt):
                    errs.append(f"{os.path.relpath(p, ROOT)}: 交叉引用不存在 → {m.group(1)}")
            for m in re.finditer(r"`(case-types/[A-Za-z0-9_.\-]+\.md)`", t):
                tgt = os.path.join(REFS, m.group(1).replace("/", os.sep))
                if not os.path.exists(tgt):
                    errs.append(f"{os.path.relpath(p, ROOT)}: 案由引用不存在 → {m.group(1)}")
    return errs


def check_case_types() -> list[str]:
    errs = []
    d = os.path.join(REFS, "case-types")
    files = [f for f in os.listdir(d) if f.endswith(".md")]
    if len(files) != CASE_TYPE_COUNT:
        errs.append(f"案由卡应为 {CASE_TYPE_COUNT} 件，实为 {len(files)}")
    for fn in files:
        t = read(os.path.join(d, fn))
        if "人民法院案例库" not in t and "入库编号" not in t:
            errs.append(f"case-types/{fn}: 缺入库编号线索")
    return errs


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="知识层结构完整性校验")
    ap.add_argument("--offline", action="store_true", help="仅本地检查（默认行为）")
    args = ap.parse_args(argv)

    checks = [
        ("头部形状", check_headers),
        ("条款 ID 与字段", check_clauses),
        ("条款四段结构", check_four_part),
        ("风险关键词映射", check_keyword_map),
        ("交叉引用", check_cross_refs),
        ("案由卡", check_case_types),
    ]
    all_errs = []
    for name, fn in checks:
        errs = fn()
        status = "✅" if not errs else "❌"
        print(f"{status} {name}" + (f" —— {len(errs)} 处问题" if errs else ""))
        all_errs.extend(errs)

    print()
    if all_errs:
        for e in all_errs:
            print("  " + e)
        print(f"\nFAIL：{len(all_errs)} 处")
        return 1
    print("PASS：知识层结构完整")
    return 0


if __name__ == "__main__":
    sys.exit(main())
