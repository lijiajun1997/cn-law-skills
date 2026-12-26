#!/usr/bin/env python3
"""evidence_tools.py 的自检。

跑一遍完整流水线，用一个临时造的资料包验证六条命令的行为：
  inventory → ocr-inbox → classify → map → build → check

重点验两件事：
  1. 分层 —— 提交法院/交付客户 的文件里不得出现内部标记；
  2. 门禁 —— check 能抓出对外文件里的内部标记泄漏。

用法：python tools/tests/test_evidence_tools.py
退出码 0 = 通过。
"""

from __future__ import annotations

import csv
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
PKG = os.path.join(ROOT, "assets", "cn-law-practice")
TOOL = os.path.join(PKG, "scripts", "evidence_tools.py")
NL = chr(10)

failures = []


def check(name, cond, detail=""):
    if cond:
        print(f"  ✓ {name}")
    else:
        print(f"  ✗ {name}  {detail}")
        failures.append(name)


def run(*args):
    p = subprocess.run([sys.executable, TOOL, *args],
                       capture_output=True, text=True, encoding="utf-8",
                       errors="replace")
    return p.returncode, p.stdout, p.stderr


def write_text(path, text, encoding="utf-8"):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if encoding == "utf-8":
        io.open(path, "w", encoding="utf-8", newline=NL).write(text)
    else:
        io.open(path, "wb").write(text.encode(encoding))


def build_package(root):
    """造一个覆盖各种边界情况的资料包。"""
    files = {
        "法律关系/采购合同.txt": "采购合同\n合同编号：CG-2025-0312\n"
                            "甲方：北京某某科技有限公司\n乙方：上海某某贸易有限公司\n"
                            "签订日期：2025年3月12日\n总价款人民币136,000元。\n",
        "主体资格/身份证复印件.txt": "姓名：张某某\n公民身份号码：310115********1234\n",
        "履行行为/银行流水.csv": "交易日期,金额,对方账户\n"
                            "2025-04-10,-136000,上海某某贸易有限公司\n",
        "旧材料/往来函件.txt": "兹有我司与贵司往来函件，函告逾期付款事宜。\n",
    }
    for rel, text in files.items():
        write_text(os.path.join(root, rel), text)
    # GB18030 编码（中文卷宗常见）
    write_text(os.path.join(root, "旧材料/旧函件.txt"),
               "旧函件内容，请予查收。\n", encoding="gb18030")
    # 重复件
    shutil.copy(os.path.join(root, "法律关系/采购合同.txt"),
                os.path.join(root, "法律关系/采购合同(副本).txt"))
    # 图片（待 OCR）
    p = os.path.join(root, "履行行为/验收单扫描件.png")
    try:
        from PIL import Image
        Image.new("RGB", (60, 20), "white").save(p)
    except Exception:
        io.open(p, "wb").write(b"\x89PNG\r\n\x1a\n")


def main():
    if not os.path.exists(TOOL):
        print(f"找不到工具：{TOOL}", file=sys.stderr)
        return 2
    tmp = tempfile.mkdtemp(prefix="ev_test_")
    try:
        pkg = os.path.join(tmp, "资料包")
        work = os.path.join(tmp, "工作区")
        out = os.path.join(tmp, "成果")
        os.makedirs(pkg)
        build_package(pkg)

        print("① inventory")
        rc, so, se = run("inventory", "--root", pkg, "--out", work)
        check("退出码 0", rc == 0, se[:200])
        idx_path = os.path.join(work, "evidence_index.json")
        check("生成索引", os.path.exists(idx_path))
        check("生成扁平 CSV", os.path.exists(os.path.join(work, "evidence_index.csv")))
        idx = json.load(io.open(idx_path, encoding="utf-8"))
        check("扫描到全部材料", len(idx["entries"]) == 7,
              f"实际 {len(idx['entries'])}")
        check("图片标为待 OCR", any(e["ocr_needed"] for e in idx["entries"]))
        check("重复件被识别",
              sum(1 for e in idx["entries"] if e["dup_of"]) >= 1)
        copies = [e for e in idx["entries"]
                  if e["dup_of"] and "副本" in e["path"]]
        check("复制件指向正本",
              bool(copies) and "副本" not in
              next(x for x in idx["entries"] if x["id"] == copies[0]["dup_of"])["path"])
        gb = next((e for e in idx["entries"] if e["path"].endswith("旧函件.txt")), None)
        check("GB18030 中文文件能解出文字",
              gb is not None and gb["text_chars"] > 0,
              f"{gb and gb['text_chars']}")
        check("目录名用于分类",
              next(e for e in idx["entries"]
                   if e["path"].startswith("法律关系/"))["category"] == "法律关系")
        check("摘要是抽取式（取自原文）",
              "136,000" in (next(e for e in idx["entries"]
                                if e["path"].endswith("采购合同.txt"))["summary"]))

        print("\n② ocr-inbox")
        ocr = {next(e["path"] for e in idx["entries"] if e["ocr_needed"]):
               "验收单 验收日期 2025年4月15日 验收结论 合格"}
        ocr_path = os.path.join(tmp, "ocr.json")
        write_text(ocr_path, json.dumps(ocr, ensure_ascii=False))
        rc, so, se = run("ocr-inbox", "--index", idx_path, "--ocr", ocr_path)
        check("退出码 0", rc == 0, se[:200])
        idx2 = json.load(io.open(idx_path, encoding="utf-8"))
        check("回填后不再有待 OCR", idx2["ocr_pending"] == 0)

        print("\n③ classify")
        rc, so, se = run("classify", "--index", idx_path)
        check("退出码 0", rc == 0, se[:200])
        cls = os.path.join(work, "evidence_classified.csv")
        check("生成定性表", os.path.exists(cls))
        rows = io.open(cls, encoding="utf-8").read()
        check("风险等级用 R-A/R-B/R-C",
              "R-A" in rows or "R-B" in rows or "R-C" in rows)
        check("每件都有证据种类", "书证" in rows)

        print("\n④ map")
        el = os.path.join(tmp, "elements.csv")
        write_text(el,
                   "要件,待证事实,举证责任方,match_tags,期限" + NL +
                   "合同成立,双方买卖合同关系成立,原告,采购合同," + NL +
                   "被告已付款,被告已付清货款,被告,银行流水," + NL +
                   "标的已交付,标的物已实际交付并验收,原告,公证书," + NL)
        rc, so, se = run("map", "--index", idx_path, "--elements", el)
        check("退出码 0", rc == 0, se[:200])
        gap = io.open(os.path.join(work, "evidence_gap.csv"), encoding="utf-8").read()
        check("要件列正确（不是文件名）", "合同成立" in gap)
        check("命中证据编号", "E0" in gap)
        check("缺证项被标出", "缺失" in gap)

        print("\n⑤ build —— 三层分离")
        rc, so, se = run("build", "--index", idx_path, "--out", out,
                         "--case", "（2026）京0105民初12345号",
                         "--party", "原告 北京某某科技有限公司")
        check("退出码 0", rc == 0, se[:200])
        for f in ("证据清单.csv", "证据清单.md", "证据册封面.md",
                  "证据册目录.md", "质证意见.md"):
            check(f"提交法院/{f}",
                  os.path.exists(os.path.join(out, "提交法院", f)))
        for f in ("证据目录.csv", "证明对象定稿表.csv", "原件保管台账.csv"):
            check(f"内部工作底稿/{f}",
                  os.path.exists(os.path.join(out, "内部工作底稿", f)))
        manifest = io.open(os.path.join(out, "提交法院", "证据清单.csv"),
                           encoding="utf-8").read()
        check("证据名称不带扩展名",
              ".txt" not in manifest and ".csv" not in manifest)

        leaked = []
        for dp, dns, fns in os.walk(os.path.join(out, "提交法院")):
            for fn in fns:
                body = io.open(os.path.join(dp, fn), encoding="utf-8").read()
                for mk in ("R-A", "风险等级", "待办", "缺口", "需OCR"):
                    if mk in body:
                        leaked.append(f"{fn}:{mk}")
        check("提交法院文件无内部标记", not leaked, "、".join(leaked))
        cat = io.open(os.path.join(out, "内部工作底稿", "证据目录.csv"),
                      encoding="utf-8").read()
        check("内部证据目录含评估字段", "证明力" in cat and "风险等级" in cat)
        client = os.path.join(out, "交付客户", "补充材料清单.md")
        check("交付客户/补充材料清单.md", os.path.exists(client))
        if os.path.exists(client):
            cbody = io.open(client, encoding="utf-8").read()
            check("客户清单无内部评估词",
                  "缺口" not in cbody and "补强建议" not in cbody)

        print("\n⑥ check")
        man_path = os.path.join(out, "提交法院", "证据清单.csv")
        rc, so, se = run("check", "--index", idx_path, "--manifest", man_path)
        check("正常清单退出码 0", rc == 0, so[-300:])

        bad = os.path.join(tmp, "bad.csv")
        mrows = list(csv.DictReader(io.open(man_path, encoding="utf-8")))
        mrows[0]["证据页码"] = "99"
        with io.open(bad, "w", encoding="utf-8", newline="") as fh:
            w = csv.DictWriter(fh, fieldnames=list(mrows[0].keys()))
            w.writeheader()
            w.writerows(mrows)
        rc, so, se = run("check", "--index", idx_path, "--manifest", bad)
        check("页码断裂被判为问题（退出码 1）", rc == 1, so[:200])
        check("指出页码不连续", "页码不连续" in so)

        # 对外泄漏：注入内部标记后 check 必须报错
        leak = os.path.join(out, "提交法院", "证据清单.md")
        body = io.open(leak, encoding="utf-8").read()
        io.open(leak, "w", encoding="utf-8", newline=NL).write(
            body + NL + "风险等级：R-A；待办：补原件。" + NL)
        rc, so, se = run("check", "--index", idx_path, "--manifest", man_path)
        check("注入内部标记后校验失败（退出码 1）", rc == 1, so[:200])
        check("指出了泄漏的内部标记", "内部标记" in so)

        print()
        if failures:
            print(f"FAIL：{len(failures)} 项 —— {'、'.join(failures)}")
            return 1
        print("PASS：evidence_tools 自检通过")
        return 0
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
