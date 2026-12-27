#!/usr/bin/env python3
"""cnlaw —— 中国法律法规本地检索 CLI。

    cnlaw init                          建库
    cnlaw sources                       查看数据源注册表（robots/许可状态）
    cnlaw import --source S --from DIR  从本地文件导入
    cnlaw stats                         统计与覆盖度
    cnlaw search <query>                检索条文
    cnlaw get <doc> <art_no>            取条文（--date 支持历史版本）
    cnlaw history <doc> <art_no>        版本链
    cnlaw valid <doc> <art_no> --date D 现行有效判定
    cnlaw verify --text FILE|-          引用核验
    cnlaw doctor                        自检

零第三方依赖，仅需 Python 3.9+。
"""

from __future__ import annotations

import argparse
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import aliases as A          # noqa: E402
import query as Q            # noqa: E402
import store as S            # noqa: E402
import verify as V           # noqa: E402
from importer import import_path  # noqa: E402
from store import now_iso  # noqa: E402
from upstream_importers import (  # noqa: E402
    import_lexifina,
    import_thuboran,
    import_thuboran_sqlite,
    import_tlgzs,
    import_whthomas,
)


def _db(args) -> str:
    return os.path.abspath(args.db) if args.db else S.DEFAULT_DB


def _conn(args):
    conn = S.init_db(_db(args))
    S.load_sources(_db(args))
    return conn


def _out(obj, as_json: bool, text_fn=None) -> None:
    if as_json:
        print(json.dumps(obj, ensure_ascii=False, indent=2))
    elif text_fn:
        text_fn(obj)
    else:
        print(json.dumps(obj, ensure_ascii=False, indent=2))


# ── 子命令实现 ──────────────────────────────────────────────────────────

def cmd_init(args):
    conn = S.init_db(_db(args))
    S.load_sources(_db(args))
    print(f"已初始化: {_db(args)}")
    print(f"数据源注册表已同步: {len(S.load_sources(_db(args)))} 个源")
    return 0


def cmd_sources(args):
    conn = _conn(args)
    rows = conn.execute(
        "SELECT * FROM source_registry ORDER BY priority ASC").fetchall()
    data = [dict(r) for r in rows]
    if args.json:
        _out(data, True)
        return 0
    print(f"{'source_id':<20} {'robots':<16} {'access':<16} {'pri':<4} 说明")
    print("-" * 100)
    for d in data:
        print(f"{d['source_id']:<20} {d['robots_policy']:<16} "
              f"{d['access_method']:<16} {d['priority']:<4} {d['name']}")
    print()
    print("提示: robots_policy = blocked / mirror / unknown 的源禁止自动抓取，")
    print("      只能由你人工下载后用 `cnlaw import` 导入本地文件。")
    return 0


def cmd_import(args):
    conn = _conn(args)
    S.assert_source_usable(conn, args.source, mode="import")
    if args.format == "auto":
        args.format = _detect_upstream_format(args.source, args.path)
    if args.format == "lexifina_git":
        stats = import_lexifina(conn, args.path)
    elif args.format == "whthomas_markdown":
        stats = import_whthomas(conn, args.path)
    elif args.format == "tlgzs_sqlite":
        stats = import_tlgzs(conn, args.path)
    elif args.format == "thuboran_jsonl":
        stats = import_thuboran(conn, args.path)
    elif args.format == "thuboran_sqlite":
        stats = import_thuboran_sqlite(conn, args.path)
    else:
        stats = import_path(conn, args.source, args.path, args.format)
    S.rebuild_fts(conn)
    S.log_import(conn, args.source, stats)
    print(f"导入完成: 文档 +{stats['docs_added']} / ~{stats['docs_updated']}，"
          f"条文 +{stats['arts_added']} / ~{stats['arts_updated']}，"
          f"错误 {stats['errors']}")
    if stats.get("notes"):
        print("备注:", stats["notes"])
    return 0


def _detect_upstream_format(source_id: str, path: str) -> str:
    """按路径特征与 source_id 判断应走哪个适配器。

    **先看文件本身**：.db / .sqlite 的实际表结构比 source_id 更可信
    （同一上游既可能发 SQLite 也可能发 JSONL）。
    """
    sid = (source_id or "").lower()
    p = path.lower()

    # 1) SQLite：按真实表结构判定
    if os.path.isfile(path) and (p.endswith(".db") or p.endswith(".sqlite")):
        try:
            import sqlite3 as _s3
            _c = _s3.connect(f"file:{path}?mode=ro", uri=True)
            _names = {r[0] for r in _c.execute(
                "SELECT name FROM sqlite_master WHERE type='table'")}
            _c.close()
            if "law_versions" in _names:
                return "tlgzs_sqlite"
            if "laws" in _names and "articles" in _names:
                return "thuboran_sqlite"
        except Exception:
            pass
        return "thuboran_sqlite"

    # 2) JSONL
    if p.endswith(".jsonl"):
        if "thuboran" in sid:
            return "thuboran_jsonl"
        return "jsonl"

    # 3) 目录型
    if "lexifina" in sid or (os.path.isdir(path)
                             and os.path.exists(os.path.join(path, "data", "paths.json"))):
        return "lexifina_git"
    if "whthomas" in sid or "china-laws" in sid:
        return "whthomas_markdown"
    if "tlgzs" in sid or "china-law-search" in sid:
        return "tlgzs_sqlite"
    if "thuboran" in sid or "china-law-mcp" in sid:
        return "thuboran_jsonl"

    if p.endswith(".docx"):
        return "docx-dir"
    return "markdown-dir"


def cmd_seed(args) -> int:
    """从随包 seed 数据构建语料库。

    seed 数据放在 <skill>/data/seed/ 下：
      seed/thuboran_laws.db      MIT 语料库（法律 + 宪法 + 立法解释 + 修正案）
      seed/whthomas_md/          MIT Markdown 镜像（行政法规 / 司法解释 / 部门规章）

    **seed 不随 npm 包分发**（55.7 MB），只有从 GitHub 仓库安装才有。
    缺 seed 时给出可执行的替代路径，而不是一句"找不到"。
    """
    seed_dir = os.path.join(os.path.dirname(HERE), "data", "seed")
    if not os.path.isdir(seed_dir):
        print(
            "本安装包不含随包 seed 语料（npm 包为控制体积不携带 55.7 MB 语料）。\n"
            "\n"
            "三条替代路径，任选其一：\n"
            "\n"
            "① 从 GitHub 仓库安装（推荐，含完整语料）：\n"
            "     git clone https://github.com/lijiajun1997/cn-law-skills\n"
            "     dsh plugin install ./cn-law-skills\n"
            "\n"
            "② 从公开镜像导入（需联网）：\n"
            "     python scripts/cnlaw.py import --source thuboran-china-law-mcp \\\n"
            "         --from ./thuboran_laws.db\n"
            "     python scripts/cnlaw.py import --source whthomas-china-laws \\\n"
            "         --from ./whthomas_md\n"
            "\n"
            "③ 人工从国家法律法规数据库下载后导入：\n"
            "     python scripts/cnlaw.py import --source flk --from <下载目录>\n"
            "\n"
            "详见 references/acquisition.md。",
            file=sys.stderr,
        )
        return 2
    conn = _conn(args)
    total = {"docs": 0, "arts": 0}

    thu = os.path.join(seed_dir, "thuboran_laws.db")
    if os.path.exists(thu):
        stats = import_thuboran_sqlite(conn, thu)
        print(f"✓ 核心法律库: 法规 +{stats['docs_added']}，条文 +{stats['arts_added']}")
        total["docs"] += stats["docs_added"]
        total["arts"] += stats["arts_added"]

    md = os.path.join(seed_dir, "whthomas_md")
    if os.path.isdir(md):
        stats = import_whthomas(conn, md)
        print(f"✓ 行政法规/司法解释/部门规章: 法规 +{stats['docs_added']}，"
              f"条文 +{stats['arts_added']}")
        total["docs"] += stats["docs_added"]
        total["arts"] += stats["arts_added"]

    filled = S.enrich_source_urls(conn)
    if filled:
        print(f"✓ 补全 source_url: {filled} 部")

    # 常用简称别名（民诉法、刑诉法、证据规定…）—— 律师口语里的简称要能查到
    aliased = A.apply_aliases(conn, verbose=False)
    if aliased:
        print(f"✓ 常用简称别名: +{aliased} 条")

    S.rebuild_fts(conn)
    S.log_import(conn, "seed", {
        "started_at": now_iso(), "finished_at": now_iso(),
        "docs_added": total["docs"], "arts_added": total["arts"],
        "notes": "seed 导入",
    })
    print(f"\n语料库就绪: {total['docs']} 部法规 / {total['arts']} 条条文")
    print(f"  {args.db or S.DEFAULT_DB}")
    return 0


def cmd_stats(args):
    conn = _conn(args)
    d = conn.execute("SELECT count(*) c FROM doc").fetchone()["c"]
    a = conn.execute("SELECT count(*) c FROM article").fetchone()["c"]
    v = conn.execute("SELECT count(*) c FROM article_version").fetchone()["c"]
    f = conn.execute("SELECT count(*) c FROM article_fts").fetchone()["c"]
    by_type = conn.execute(
        "SELECT doc_type, count(*) c FROM doc GROUP BY doc_type ORDER BY c DESC").fetchall()
    by_status = conn.execute(
        "SELECT status, count(*) c FROM doc GROUP BY status ORDER BY c DESC").fetchall()
    by_src = conn.execute(
        "SELECT s.source_id, s.robots_policy, count(d.doc_id) c "
        "FROM source_registry s LEFT JOIN doc d ON d.source_id=s.source_id "
        "GROUP BY s.source_id ORDER BY s.priority").fetchall()
    out = {
        "docs": d, "articles": a, "versions": v, "fts_rows": f,
        "by_type": {r["doc_type"]: r["c"] for r in by_type},
        "by_status": {r["status"]: r["c"] for r in by_status},
        "by_source": [{"source_id": r["source_id"], "robots_policy": r["robots_policy"],
                       "docs": r["c"]} for r in by_src],
    }
    if args.json:
        _out(out, True)
        return 0
    print(f"文档 {d} · 条文 {a} · 版本 {v} · 索引 {f}")
    print("\n按类型:", out["by_type"])
    print("按状态:", out["by_status"])
    print("按来源:")
    for r in out["by_source"]:
        print(f"   {r['source_id']:<20} robots={r['robots_policy']:<16} docs={r['docs']}")
    return 0


def cmd_search(args):
    conn = _conn(args)
    rows = Q.search(conn, args.query, limit=args.limit, status=args.status,
                     doc_type=args.type, level=args.level, doc_title=args.doc)
    if args.json:
        _out(rows, True)
        return 0
    if not rows:
        print("无命中。")
        return 0
    for r in rows:
        st = f"[{r['status']}]" if r.get("status") else ""
        mr = r.get("match_ratio")
        tag = f"  ≈匹配度 {mr:.0%}" if mr is not None and mr < 0.55 else ""
        print(f"\n{r.get('title')} {r.get('art_label')} {st}{tag}")
        if r.get("heading"):
            print(f"  章节: {r['heading']}")
        print(f"  路径: {r.get('doc_type')} / {r.get('level') or '-'}"
              f" / 生效 {r.get('effective_date') or '-'}")
        txt = (r.get("text") or "").replace("\n", " ").strip()
        print(f"  原文: {txt[:220]}{'…' if len(txt) > 220 else ''}")
        if r.get("source_url"):
            print(f"  来源: {r['source_url']}")
    approx = [r for r in rows if r.get("match_ratio") is not None
              and r["match_ratio"] < 0.55]
    if approx:
        print(f"\n注：{len(approx)}/{len(rows)} 条为近似命中（按 3 字滑窗命中率排序，"
              f"最高 {max(r['match_ratio'] for r in approx):.0%}），"
              "请核对原文是否确实支持你的问题。")
    print(f"\n共 {len(rows)} 条")
    return 0


def cmd_get(args):
    conn = _conn(args)
    rows = Q.get_article(conn, args.doc, args.art_no, date=args.date)
    if args.json:
        _out(rows, True)
        return 0
    if not rows:
        print(f"未找到《{args.doc}》{args.art_no} 条。")
        return 1
    for r in rows:
        print(f"\n《{r['title']}》{r.get('art_label') or args.art_no}")
        meta = [f"类型 {r.get('doc_type')}", f"状态 {r.get('status')}"]
        if r.get("effective_date"):
            meta.append(f"生效 {r['effective_date']}")
        if r.get("issuer"):
            meta.append(f"发布 {r['issuer']}")
        if r.get("as_of"):
            meta.append(f"版本基准日 {r['as_of']}")
        if r.get("version_label"):
            meta.append(f"版本 {r['version_label']}")
        print("  " + " · ".join(meta))
        if r.get("source_url"):
            print(f"  来源: {r['source_url']}")
        print()
        print(r.get("text", ""))
    return 0


def cmd_history(args):
    conn = _conn(args)
    rows = Q.history(conn, args.doc, args.art_no)
    if args.json:
        _out(rows, True)
        return 0
    if not rows:
        print("本地库未记录该条的版本区间（可能只导入了当前条文层）。")
        return 1
    for v in rows:
        print(f"\n{v['valid_from']} → {v.get('valid_to') or '现行'}"
              f"   {v.get('version_label') or ''}")
        print("  " + (v["text"][:200].replace("\n", " ") + "…"))
    return 0


def cmd_valid(args):
    conn = _conn(args)
    r = Q.is_valid_at(conn, args.doc, args.art_no, args.date)
    if args.json:
        _out(r, True)
        return 0
    print(f"{r['status']}  —  {r['reason']}")
    return 0 if r["status"] == "现行有效" else 1


def cmd_verify(args):
    conn = _conn(args)
    if args.text == "-":
        # 管道输入要按 UTF-8 解码：Windows 下 sys.stdin 默认用控制台代码页
        # （GBK），中文文本会解码失败。PYTHONIOENCODING 对已被重定向的管道
        # 不生效，所以在读之前自己重新取一次 UTF-8 流。
        try:
            sys.stdin.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass
        text = sys.stdin.read()
    else:
        with open(args.text, encoding="utf-8") as fh:
            text = fh.read()
    r = V.verify_text(conn, text, as_of=args.as_of)
    if args.json:
        _out(r, True)
        return 0
    print(f"引用 {r['citations_found']} 处 · 法律断言 {r['assertions_found']} 处 · "
          f"缺陷 {r['defects']} 项 (P0 {r['p0']} / P1 {r['p1']})")
    print(f"  引用缺陷率 {r['citation_defect_rate']:.1%} · "
          f"断言缺引用率 {r['claim_defect_rate']:.1%}")
    for f in r["findings"]:
        loc = f" @{f['pos']}"
        print(f"  [{f['level']}] {f['type']}{loc}")
        print(f"        {f['detail']}")
    return 0 if r["p0"] == 0 else 1


def cmd_doctor(args):
    conn = _conn(args)
    problems = []

    d = conn.execute("SELECT count(*) c FROM doc").fetchone()["c"]
    a = conn.execute("SELECT count(*) c FROM article").fetchone()["c"]
    f = conn.execute("SELECT count(*) c FROM article_fts").fetchone()["c"]
    if a != f:
        problems.append(f"索引与正文不同步: article={a} article_fts={f}（运行 cnlaw init 或重建索引）")

    bad = conn.execute(
        "SELECT count(*) c FROM article WHERE art_no = -1").fetchone()["c"]
    if bad:
        problems.append(f"{bad} 条条文条号解析失败（art_no=-1），需人工核对源文件")

    nonart = conn.execute(
        "SELECT count(*) c FROM article WHERE art_no = -2").fetchone()["c"]
    if nonart:
        print(f"  注：{nonart} 个非编号文本块（修正案的「条目一/全文」等，正常）")

    orphan = conn.execute(
        """SELECT count(*) c FROM article a
           LEFT JOIN doc d ON d.doc_id=a.doc_id WHERE d.doc_id IS NULL""").fetchone()["c"]
    if orphan:
        problems.append(f"{orphan} 条孤立条文（父文档缺失）")

    noprov = conn.execute(
        """SELECT count(*) c FROM doc
           WHERE source_url IS NULL OR source_url='' OR retrieved_at IS NULL""").fetchone()["c"]
    if noprov:
        problems.append(f"{noprov} 部法规缺少 source_url / retrieved_at（provenance 不完整）")

    conflict = conn.execute("SELECT count(*) c FROM doc_conflict").fetchone()["c"]
    if conflict:
        problems.append(f"{conflict} 组跨源冲突待复核（cnlaw 不自动合并冲突内容）")

    if args.json:
        _out({"docs": d, "articles": a, "fts_rows": f, "problems": problems}, True)
        return 0
    print(f"文档 {d} · 条文 {a} · 索引 {f}")
    if not problems:
        print("自检通过，无异常。")
        return 0
    print(f"\n发现 {len(problems)} 个问题:")
    for p in problems:
        print("  - " + p)
    return 1


# ── 入口 ────────────────────────────────────────────────────────────────

def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="cnlaw", description="中国法律法规本地检索 CLI")
    p.add_argument("--db", help="数据库路径（默认 <skill>/data/corpus.db）")
    p.add_argument("--json", action="store_true", help="以 JSON 输出")
    sub = p.add_subparsers(dest="cmd", required=True)

    sp = sub.add_parser("init", help="建库")
    sp.set_defaults(fn=cmd_init)

    sp = sub.add_parser("seed", help="从随包 seed 数据构建语料库")
    sp.set_defaults(fn=cmd_seed)

    sp = sub.add_parser("sources", help="数据源注册表")
    sp.set_defaults(fn=cmd_sources)

    sp = sub.add_parser("import", help="从本地文件导入")
    sp.add_argument("--source", required=True, help="source_id")
    sp.add_argument("--from", dest="path", required=True, help="本地目录或文件")
    sp.add_argument("--format", default="auto",
                    choices=["auto", "jsonl", "markdown-dir", "docx-dir", "legal-data-docx"])
    sp.set_defaults(fn=cmd_import)

    sp = sub.add_parser("stats", help="统计")
    sp.set_defaults(fn=cmd_stats)

    sp = sub.add_parser("search", help="检索")
    sp.add_argument("query")
    sp.add_argument("--limit", type=int, default=20)
    sp.add_argument("--status", help="有效|已修改|已废止|尚未生效")
    sp.add_argument("--type", dest="type", help="文档类型，如 法律")
    sp.add_argument("--level", help="宪法|法律|行政|司法|部门|地方")
    sp.add_argument("--doc", help="限定法规标题")
    sp.set_defaults(fn=cmd_search)

    sp = sub.add_parser("get", help="取条文")
    sp.add_argument("doc")
    sp.add_argument("art_no")
    sp.add_argument("--date", help="按该日期取当时版本 YYYY-MM-DD")
    sp.set_defaults(fn=cmd_get)

    sp = sub.add_parser("history", help="版本链")
    sp.add_argument("doc")
    sp.add_argument("art_no")
    sp.set_defaults(fn=cmd_history)

    sp = sub.add_parser("valid", help="现行有效判定")
    sp.add_argument("doc")
    sp.add_argument("art_no")
    sp.add_argument("--date", required=True, help="基准日 YYYY-MM-DD")
    sp.set_defaults(fn=cmd_valid)

    sp = sub.add_parser("verify", help="引用核验")
    sp.add_argument("--text", required=True, help="待核验文本文件，或 - 表示 stdin")
    sp.add_argument("--as-of", help="基准日 YYYY-MM-DD，用于失效引用检查")
    sp.set_defaults(fn=cmd_verify)

    sp = sub.add_parser("doctor", help="自检")
    sp.set_defaults(fn=cmd_doctor)

    args = p.parse_args(argv)
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
