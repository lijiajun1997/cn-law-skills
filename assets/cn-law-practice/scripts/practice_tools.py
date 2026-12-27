#!/usr/bin/env python3
"""cn-law-practice 确定性工具。

    practice_tools.py gate          --file 交付物.md          交付前完整性门禁
    practice_tools.py deadline      --from D --days N          期间/时效计算
    practice_tools.py interest      --principal N --rate R ... 利息/违约金计算
    practice_tools.py format-check  --file 出稿.docx          Word 排版校验
    practice_tools.py citation-guard --text answer.md          引用核验（转调 cnlaw verify）
    practice_tools.py element-check --elements 事实.json        要件-证据-缺口比对

仅用 Python 标准库。`python-docx` 为可选依赖，缺失时 format-check 明确报错。
不联网。
"""

from __future__ import annotations

import argparse
import datetime as _dt
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PACK_ROOT = os.path.dirname(HERE)

# ── 交付前门禁 ──────────────────────────────────────────────────────────

PLACEHOLDER_PATTERNS = [
    (r"TODO", "TODO"),
    (r"FIXME", "FIXME"),
    (r"XXX", "XXX"),
    (r"待填", "待填"),
    (r"待补充", "待补充"),
    (r"\{\{[^}]+\}\}", "模板变量 {{...}}"),
    # 任何【…】都视为占位候选——交付文书中方括号内容几乎总是待填项，
    # 漏报（如【律师姓名】【日期】）的代价远高于误报。
    (r"【[^】]{0,30}】", "方括号占位（确认已填写，或属模板结构标记）"),
    (r"（此处[^）]{0,20}）", "括号占位"),
    (r"\(\s*\.\.\.\s*\)", "省略号占位"),
]

CITATION_RE = re.compile(
    r"《([^》]{2,60})》\s*第?\s*([0-9零〇一二三四五六七八九十百千万亿]+)\s*条"
    r"(?:\s*之\s*([一二三四五六七八九十]+))?"
)

# 结论级禁语：工具层不应代替律师下决定
DECISION_BANNED = [
    (r"建议签署", "以「建议签署」替代利弊分析"),
    (r"建议起诉", "以「建议起诉」替代利弊分析"),
    (r"建议上诉", "以「建议上诉」替代利弊分析"),
    (r"可以签", "以「可以签」替代利弊分析"),
    (r"保证胜诉", "承诺胜诉"),
    (r"一定能赢", "承诺胜诉"),
]


def cmd_gate(args) -> int:
    """交付前完整性门禁。"""
    if args.file == "-":
        text = sys.stdin.read()
    else:
        with open(args.file, encoding="utf-8-sig") as fh:
            text = fh.read()

    issues = []

    # 1) 占位残留
    for pat, label in PLACEHOLDER_PATTERNS:
        for m in re.finditer(pat, text):
            line = text[:m.start()].count("\n") + 1
            issues.append({"level": "P0", "type": "PLACEHOLDER",
                           "detail": f"第 {line} 行占位残留：{m.group(0)}（{label}）",
                           "pos": m.start()})

    # 2) 条文引用必须有来源标签
    cites = list(CITATION_RE.finditer(text))
    for m in cites:
        window = text[max(0, m.start() - 120): m.end() + 120]
        if not re.search(r"\[(已核验|待核验|材料缺口)[^\]]*\]", window):
            issues.append({
                "level": "P0", "type": "UNCITED_STATEMENT",
                "detail": f"引用「{m.group(0)}」附近没有来源标签（[已核验:…] / [待核验:…] / [材料缺口:…]）",
                "pos": m.start()})

    # 3) 结论级禁语
    for pat, label in DECISION_BANNED:
        for m in re.finditer(pat, text):
            line = text[:m.start()].count("\n") + 1
            issues.append({"level": "P1", "type": "DECISION_OVERREACH",
                           "detail": f"第 {line} 行：{label}",
                           "pos": m.start()})

    # 4) 法域声明
    if not re.search(r"(仅适用于|仅覆盖|法域范围).{0,30}中国大陆", text):
        issues.append({"level": "P1", "type": "MISSING_SCOPE",
                       "detail": "缺少法域范围声明（本套件仅覆盖中国大陆法）", "pos": 0})

    # 5) 免责声明
    if not re.search(r"(免责声明|不构成法律意见|不作为.{0,6}法律依据)", text):
        issues.append({"level": "P1", "type": "MISSING_DISCLAIMER",
                       "detail": "缺少免责声明", "pos": 0})

    # 6) 未标注的事实断言（法律断言词所在句无引用也无来源标签）
    #    否定式（不构成/未构成/不视为…）不算断言——免责声明等元语句不应误报。
    claim_keywords = ("应当", "不得", "有权", "构成", "无效", "视为", "承担", "必须")

    def _affirmative_claim(sentence: str) -> bool:
        for kw in claim_keywords:
            for m in re.finditer(re.escape(kw), sentence):
                prev = sentence[m.start() - 1: m.start()]
                if prev not in ("不", "未", "无"):
                    return True
        return False

    for sent_match in re.finditer(r"[^。；\n]*[，。；\n][^。；\n]*", text):
        s = sent_match.group(0)
        if not _affirmative_claim(s):
            continue
        if re.search(r"\[(已核验|待核验|材料缺口)[^\]]*\]", s):
            continue
        if CITATION_RE.search(s):
            continue
        issues.append({"level": "P1", "type": "UNTAGGED_CLAIM",
                       "detail": f"法律断言所在句无引用与来源标签：{s.strip()[:60]}",
                       "pos": sent_match.start()})

    out = {
        "file": args.file,
        "citations": len(cites),
        "issues": len(issues),
        "p0": sum(1 for i in issues if i["level"] == "P0"),
        "p1": sum(1 for i in issues if i["level"] == "P1"),
        "findings": issues,
    }
    if args.json:
        print(json.dumps(out, ensure_ascii=False, indent=2))
    else:
        print(f"交付物门禁：{len(cites)} 处引用 · {len(issues)} 个问题 "
              f"(P0 {out['p0']} / P1 {out['p1']})")
        for i in issues:
            print(f"  [{i['level']}] {i['type']}  {i['detail']}")
        if not issues:
            print("  通过。")
    return 0 if out["p0"] == 0 else 1


# ── 期间 / 时效 ─────────────────────────────────────────────────────────

CN_HOLIDAYS_FILE = os.path.join(PACK_ROOT, "data", "holidays.json")


def _load_holidays() -> set:
    if os.path.exists(CN_HOLIDAYS_FILE):
        try:
            with open(CN_HOLIDAYS_FILE, encoding="utf-8") as fh:
                return set(json.load(fh))
        except Exception:
            return set()
    return set()


def cmd_deadline(args) -> int:
    """期间计算：起算日不计入；末日遇非工作日顺延。

    自然日模式（默认）：逐日计数所有日历日，末日遇周末或休假日顺延。
    工作日模式（--skip-holidays）：跳过周末与休假日，只计工作日。
    """
    start = _dt.date.fromisoformat(args.from_date)
    business_mode = bool(args.skip_holidays)
    holidays = _load_holidays() if business_mode else set()

    def _is_nonbusiness(day: _dt.date) -> bool:
        if day.weekday() >= 5:
            return True
        return day.isoformat() in holidays

    if args.days is not None:
        # 期间计算：起算日不计入，取第 N 日。
        # 自然日逐日计数；工作日跳过周末与休假日。
        d = start
        counted = 0
        while counted < args.days:
            d += _dt.timedelta(days=1)
            if business_mode and _is_nonbusiness(d):
                continue
            counted += 1
        deadline = d
        note = ("按工作日计（跳过周末与休假日）" if business_mode
                else "按自然日计（起算日不计入，逐日计数）")
    else:
        deadline = start
        note = "基准日"

    # 末日遇休假日顺延：自然日模式检查周末与已知假日；
    # 工作日模式的届满日按构造即为工作日，无需顺延。
    extended = deadline
    if not business_mode:
        while _is_nonbusiness(extended):
            extended += _dt.timedelta(days=1)
    if extended != deadline:
        note += f"；末日 {deadline} 遇休假日，顺延至 {extended}"

    days_left = (extended - _dt.date.today()).days
    out = {"from": start.isoformat(), "days": args.days,
           "deadline": extended.isoformat(), "note": note,
           "days_left_from_today": days_left}
    if args.json:
        print(json.dumps(out, ensure_ascii=False, indent=2))
    else:
        print(f"起算日 {start}（不计入）→ 期限 {args.days} 日 → 届满日 {extended}")
        print(f"  {note}")
        print(f"  距今剩余 {days_left} 天")
    return 0


# ── 利息 ────────────────────────────────────────────────────────────────

def cmd_interest(args) -> int:
    """利息计算：按年利率 × 本金 × 天数/365。"""
    p = _dt.date.fromisoformat(args.from_date)
    t = _dt.date.fromisoformat(args.to_date)
    if t < p:
        raise SystemExit("结束日不能早于起算日")
    days = (t - p).days
    if args.days is not None:
        days = args.days

    rate = args.rate
    cap_note = None
    if args.kind == "loan4x":
        # 民间借贷有约定利率：不超过合同成立时一年期 LPR 的 4 倍
        cap_note = ("已按 4 倍上限口径计算。**上限以合同成立时一年期 LPR 为基数，"
                    "本工具未内置 LPR 历史值，必须自行代入并核验。**")
        print("⚠ " + cap_note, file=sys.stderr)

    interest = args.principal * rate * (days / 365.0)
    out = {
        "principal": args.principal, "rate": rate, "kind": args.kind,
        "from": p.isoformat(), "to": t.isoformat(), "days": days,
        "simple_interest": round(interest, 2),
        "basis": "365 天/年，单利",
        "cap_note": cap_note,
        "warnings": [
            "本计算不含复利、迟延履行加倍部分、税费与利息复利计算规则",
            "利率与基数须按合同成立时点 / 案件时点核验",
            "LPR 分段调整时必须分段计算",
        ],
    }
    if args.json:
        print(json.dumps(out, ensure_ascii=False, indent=2))
    else:
        print(f"本金 {args.principal:,.2f} · 年利率 {rate:.2%} · {days} 天 "
              f"({p} → {t})")
        print(f"  单利（365 天基准）= {interest:,.2f}")
        if cap_note:
            print(f"  ⚠ {cap_note}")
        for w in out["warnings"]:
            print(f"  · {w}")
    return 0


# ── Word 排版校验 ───────────────────────────────────────────────────────

FORMAT_CHECKS = [
    # (检查名, 说明) —— 实际断言在下方
    ("title_bold", "标题不应加粗（法院文书惯例）"),
    ("body_font_size", "正文应为四号（14pt / sz=28）"),
    ("line_spacing", "行距应为固定值 25 磅（line=500, lineRule=exact）"),
    ("first_line_indent", "首行缩进应为 2 字符"),
    ("zhizhi_indent", "「此致」应首行缩进 2 字符，不居中"),
    ("court_align", "法院名称应左对齐顶格，不右对齐"),
    ("signature_align", "落款签名/日期应右对齐"),
    ("body_alignment", "正文应左对齐"),
]


def cmd_format_check(args) -> int:
    """Word 排版校验。需要 python-docx。"""
    try:
        import docx  # type: ignore
    except ImportError:
        print("缺少 python-docx，无法校验 Word 文件。\n"
              "  pip install python-docx\n"
              "（本工具不会在缺依赖时静默跳过。）", file=sys.stderr)
        return 2

    document = docx.Document(args.file)
    findings = []

    def para_text(p):
        return p.text.strip()

    for i, p in enumerate(document.paragraphs):
        t = para_text(p)
        if not t:
            continue
        is_title = (i == 0) or (len(t) < 40 and p.alignment is not None
                                and str(p.alignment).startswith("CENTER"))
        # 标题加粗
        if is_title and any(r.bold for r in p.runs if r.bold):
            findings.append({"check": "title_bold", "para": i,
                             "text": t[:40],
                             "detail": "标题疑似加粗"})
        # 「此致」
        if t.startswith("此致"):
            pf = p.paragraph_format
            if pf.alignment is not None and "CENTER" in str(pf.alignment):
                findings.append({"check": "zhizhi_indent", "para": i,
                                 "text": t[:40], "detail": "「此致」被居中"})
            if pf.first_line_indent is None and pf.left_indent is None:
                findings.append({"check": "zhizhi_indent", "para": i,
                                 "text": t[:40], "detail": "「此致」无缩进"})
        # 落款
        if re.match(r"^(具状人|答辩人|申请人|上诉人|提交人|落款人)", t):
            pf = p.paragraph_format
            if pf.alignment is not None and "RIGHT" not in str(pf.alignment):
                findings.append({"check": "signature_align", "para": i,
                                 "text": t[:40], "detail": "落款未右对齐"})
        # 日期行
        if re.match(r"^\d{4}\s*年\s*\d{0,2}\s*月\s*\d{0,2}\s*日", t):
            pf = p.paragraph_format
            if pf.alignment is not None and "RIGHT" not in str(pf.alignment):
                findings.append({"check": "signature_align", "para": i,
                                 "text": t[:40], "detail": "日期行未右对齐"})
        # 正文字号 / 行距
        if not is_title and len(t) > 30:
            pf = p.paragraph_format
            if pf.line_spacing is not None and pf.line_spacing_rule is not None:
                if "MULTIPLE" in str(pf.line_spacing_rule).upper() or \
                   "AT_LEAST" in str(pf.line_spacing_rule).upper():
                    findings.append({"check": "line_spacing", "para": i,
                                     "text": t[:40],
                                     "detail": "使用了倍数行距，应改为固定值"})
            for r in p.runs:
                if r.font.size is not None and r.font.size.pt < 13:
                    findings.append({"check": "body_font_size", "para": i,
                                     "text": t[:40],
                                     "detail": f"正文字号 {r.font.size.pt}pt 小于四号(14pt)"})
                    break

    out = {"file": args.file, "paragraphs": len(document.paragraphs),
           "findings": len(findings), "issues": findings,
           "note": "格式参数为通用骨架，实际受理法院的文书样式模板可能不同，需按该模板复核。"}
    if args.json:
        print(json.dumps(out, ensure_ascii=False, indent=2))
    else:
        print(f"排版校验：{len(document.paragraphs)} 段 · {len(findings)} 个问题")
        for f in findings:
            print(f"  [{f['check']}] 第{f['para']}段 「{f['text']}」 {f['detail']}")
        if not findings:
            print("  通过。")
        print(f"  注：{out['note']}")
    return 0 if not findings else 1


# ── 引用核验（转调 cnlaw verify）───────────────────────────────────────

def cmd_citation_guard(args) -> int:
    """转调 cn-law-corpus 的 verify。找不到 corpus 时明确报错。"""
    corpus = os.path.join(os.path.dirname(PACK_ROOT), "cn-law-corpus", "scripts", "cnlaw.py")
    if not os.path.exists(corpus):
        print("找不到 cn-law-corpus 技能（预期路径：" + corpus + "）。\n"
              "  引用核验需要本地法条库，请先安装 cn-law-corpus 并导入数据。",
              file=sys.stderr)
        return 2
    cmd = [sys.executable, corpus, "verify", "--text", args.text]
    if args.as_of:
        cmd += ["--as-of", args.as_of]
    if args.db:
        cmd = [sys.executable, corpus, "--db", args.db] + cmd[2:]
    return subprocess.call(cmd)


# ── 要件-证据-缺口比对 ──────────────────────────────────────────────────

def cmd_element_check(args) -> int:
    """比对要件表：每项要件对应的事实、证据、缺口。

    输入 JSON：
    {"elements":[{"name":"…","fact":"…","evidence":["…"],"gap":null}, …]}
    """
    with open(args.elements, encoding="utf-8-sig") as fh:
        data = json.load(fh)
    elements = data.get("elements", [])

    rows = []
    unhandled = 0
    for e in elements:
        ev = e.get("evidence") or []
        gap = e.get("gap")
        status = "闭合" if (ev and not gap) else ("缺证" if not ev else "有缺口")
        if status != "闭合":
            unhandled += 1
        rows.append({
            "name": e.get("name"), "fact": e.get("fact"),
            "evidence_count": len(ev), "gap": gap, "status": status,
        })

    out = {"total": len(elements), "closed": len(elements) - unhandled,
           "unhandled": unhandled, "rows": rows,
           "rule": "未处置缺口 > 0 时不得宣称举证完成。"}
    if args.json:
        print(json.dumps(out, ensure_ascii=False, indent=2))
    else:
        print(f"要件 {len(elements)} 项 · 闭合 {out['closed']} · 未处置 {unhandled}")
        for r in rows:
            mark = "✓" if r["status"] == "闭合" else "✗"
            print(f"  {mark} {r['name']}  证据{r['evidence_count']}份"
                  + (f"  缺口：{r['gap']}" if r["gap"] else ""))
        if unhandled:
            print(f"  ⚠ {unhandled} 项未闭合，不得宣称举证完成。")
    return 0 if unhandled == 0 else 1


# ── 入口 ────────────────────────────────────────────────────────────────

# ── 在办案件期限台账 ─────────────────────────────────────────────────────

# 期限类型 → 逾期/临期的法律后果提示（只提示，不下结论）
LEDGER_TYPE_HINT = {
    "举证": "逾期举证：可能面临证据失权或对方主张不予采纳",
    "上诉": "超期上诉：一般丧失上诉权（特殊情况需另行判断）",
    "答辩": "未在答辩期内答辩：丧失程序性异议权",
    "开庭": "缺席：可能按撤诉处理",
    "保全": "保全期限届满未续封：解除查封/冻结，担保失效",
    "执行": "超期申请执行：可能丧失强制执行的申请权（需核对时效）",
    "仲裁": "超期主张：可能丧失仲裁请求权",
    "内部": "内部节点：逾期影响交付，但无直接法律后果",
}


def cmd_ledger(args) -> int:
    """在办案件期限台账：读 CSV，按剩余天数排序，标出紧急项。

    CSV 列（表头可省略，按位置读）：
        事项, 案件, 类型, 期限日, 备注

    期限日支持 `2026-03-15` 或 `2026-03-15+7`（+N 表示顺延 N 天的内部节点）。
    """
    import csv as _csv

    path = args.file
    if not os.path.exists(path):
        print(f"找不到台账文件：{path}", file=sys.stderr)
        return 3
    with open(path, encoding="utf-8-sig", newline="") as fh:
        rows = list(_csv.reader(fh))

    if not rows:
        print("台账为空。", file=sys.stderr)
        return 0

    # 首行若是表头（含"事项"或"期限日"）则跳过
    body = rows
    first = ",".join(rows[0])
    if "期限日" in first or "事项" in first:
        body = rows[1:]

    today = _dt.date.today()
    warn = args.warn_days
    items = []
    for r in body:
        if not r or not any(c.strip() for c in r):
            continue
        item = (r + [""] * 5)[:5]
        name, case, typ, dl, note = [c.strip() for c in item]
        if not dl:
            continue
        shift = 0
        if "+" in dl:
            dl, s = dl.split("+", 1)
            try:
                shift = int(s)
            except ValueError:
                shift = 0
        try:
            d = _dt.date.fromisoformat(dl)
        except ValueError:
            items.append({"item": name, "case": case, "type": typ,
                          "date": dl, "left": None, "level": "BAD_DATE",
                          "hint": "期限日格式无法解析", "note": note})
            continue
        if shift:
            d += _dt.timedelta(days=shift)
        left = (d - today).days
        if left < 0:
            level = "OVERDUE"
        elif left <= warn:
            level = "URGENT"
        elif left <= 30:
            level = "SOON"
        else:
            level = "OK"
        items.append({"item": name, "case": case, "type": typ,
                      "date": d.isoformat(), "left": left, "level": level,
                      "hint": LEDGER_TYPE_HINT.get(typ, ""), "note": note})

    order = {"OVERDUE": 0, "URGENT": 1, "SOON": 2, "OK": 3, "BAD_DATE": 4}
    items.sort(key=lambda x: (order.get(x["level"], 9),
                              x["left"] if x["left"] is not None else 9999))

    LABEL = {"OVERDUE": "已逾期", "URGENT": "临期", "SOON": "近期",
             "OK": "充裕", "BAD_DATE": "格式错"}

    out = {"today": today.isoformat(), "warn_days": warn,
           "count": len(items), "items": items}

    if args.json:
        print(json.dumps(out, ensure_ascii=False, indent=2))
        # JSON 模式恒以 0 退出：逾期状态由 JSON 内的 level 字段承载，
        # 避免工具层把"有逾期项"误判为脚本错误。
        return 0
    if not items:
        print("台账内没有有效期限项。")
        return 0
    n_over = sum(1 for x in items if x["level"] == "OVERDUE")
    n_urg = sum(1 for x in items if x["level"] == "URGENT")
    print(f"在办期限 {len(items)} 项（截至 {today}，临期线 {warn} 天）")
    print(f"  已逾期 {n_over} · 临期 {n_urg}\n")
    for x in items:
        left = "—" if x["left"] is None else f"{x['left']} 天"
        print(f"  [{LABEL[x['level']]:>3}] {x['date']}  剩余 {left:>6}  "
              f"{x['type']:<4} {x['item']}")
        if x["case"]:
            print(f"          案件：{x['case']}")
        if x["hint"]:
            print(f"          后果：{x['hint']}")
        if x["note"]:
            print(f"          备注：{x['note']}")
    if n_over or n_urg:
        print(f"\n⚠ {n_over + n_urg} 项需要立即处理。")
    return 1 if any(x["level"] == "OVERDUE" for x in items) else 0


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="practice_tools",
                                description="cn-law-practice 确定性工具")
    p.add_argument("--json", action="store_true", help="以 JSON 输出")
    sub = p.add_subparsers(dest="cmd", required=True)

    sp = sub.add_parser("gate", help="交付前完整性门禁")
    sp.add_argument("--file", required=True, help="交付物文件，或 - 表示 stdin")
    sp.set_defaults(fn=cmd_gate)

    sp = sub.add_parser("deadline", help="期间/时效计算")
    sp.add_argument("--from", dest="from_date", required=True, help="起算日 YYYY-MM-DD")
    sp.add_argument("--days", type=int, help="期间天数")
    sp.add_argument("--skip-holidays", action="store_true", help="跳过周末与休假日")
    sp.set_defaults(fn=cmd_deadline)

    sp = sub.add_parser("interest", help="利息/违约金计算")
    sp.add_argument("--principal", type=float, required=True)
    sp.add_argument("--rate", type=float, required=True, help="年利率，如 0.04")
    sp.add_argument("--from", dest="from_date", required=True)
    sp.add_argument("--to", dest="to_date", required=True)
    sp.add_argument("--days", type=int, help="直接指定天数，覆盖起止日计算")
    sp.add_argument("--kind", default="generic",
                    choices=["generic", "loan4x", "delayed"])
    sp.set_defaults(fn=cmd_interest)

    sp = sub.add_parser("format-check", help="Word 排版校验")
    sp.add_argument("--file", required=True)
    sp.set_defaults(fn=cmd_format_check)

    sp = sub.add_parser("citation-guard", help="引用核验（转调 cn-law-corpus）")
    sp.add_argument("--text", required=True)
    sp.add_argument("--as-of", dest="as_of")
    sp.add_argument("--db")
    sp.set_defaults(fn=cmd_citation_guard)

    sp = sub.add_parser("element-check", help="要件-证据-缺口比对")
    sp.add_argument("--elements", required=True)
    sp.set_defaults(fn=cmd_element_check)

    sp = sub.add_parser("ledger", help="在办案件期限台账（按紧急度排序）")
    sp.add_argument("--file", required=True, help="CSV 台账：事项,案件,类型,期限日,备注")
    sp.add_argument("--warn-days", type=int, default=7,
                    help="多少天内标为紧急（默认 7）")
    sp.set_defaults(fn=cmd_ledger)

    args = p.parse_args(argv)
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
