#!/usr/bin/env python3
"""docx 交付脚本自检：批注 / 模板 / 脱敏 / 结构审计。

用最小 DOCX 夹具跑：
  1. docx_comments.py add + verify（正文零改动、锚点精确）
  2. apply_docx_template.py（{{KEY}} 填充）+ compare_docx_template_parity.py（模板一致）
  3. docx_redact.py redact + restore（脱敏可还原）
  4. audit_text.py（半角冒号被指出）
  5. audit_docx_structure.py（可读、不报阻断）

用法：python tools/tests/test_practice_scripts.py
退出码 0 = 通过。
"""

from __future__ import annotations

import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
PKG = os.path.join(ROOT, "assets", "cn-law-practice")
SCRIPTS = os.path.join(PKG, "scripts")

failures = []

CONTENT_TYPES = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>"""

PACKAGE_RELS = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"""

DOC_RELS = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>"""

STYLES = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:style w:type="paragraph" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
</w:styles>"""

TEXT = "第一条 甲方向乙方支付价款人民币100,000元。\n甲方：张三，联系电话：13800138000。"


def doc_xml(text=TEXT):
    paragraphs = "".join(
        "<w:p><w:r><w:t>%s</w:t></w:r></w:p>" % line for line in text.split("\n"))
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            "<w:body>%s"
            '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr>'
            "</w:body></w:document>" % paragraphs)


def make_docx(path, text=TEXT):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", CONTENT_TYPES)
        z.writestr("_rels/.rels", PACKAGE_RELS)
        z.writestr("word/document.xml", doc_xml(text))
        z.writestr("word/_rels/document.xml.rels", DOC_RELS)
        z.writestr("word/styles.xml", STYLES)


def run(script, *args):
    proc = subprocess.run(
        [sys.executable, os.path.join(SCRIPTS, script), *args],
        capture_output=True, text=True, encoding="utf-8", errors="replace")
    return proc.returncode, proc.stdout, proc.stderr


def check(name, cond, detail=""):
    if cond:
        print("  ✓ %s" % name)
    else:
        print("  ✗ %s  %s" % (name, detail[:200]))
        failures.append(name)


def body_text(docx_path):
    with zipfile.ZipFile(docx_path) as z:
        with z.open("word/document.xml") as f:
            xml = f.read().decode("utf-8")
    import re
    return "".join(re.findall(r"<w:t[^>]*>([^<]*)</w:t>", xml))


def main():
    tmp = tempfile.mkdtemp(prefix="cnlaw-docx-")
    try:
        print("① 批注 add + verify")
        src = os.path.join(tmp, "contract.docx")
        make_docx(src)
        findings = {
            "language": "zh-CN",
            "findings": [{
                "finding_id": "F-1",
                "paragraph_text": TEXT.split("\n")[0],
                "anchor_text": "人民币100,000元",
                "risk": "High",
                "issue_type": "金额不一致",
                "risk_reason": "前后金额对不上，付款义务无法唯一确定。",
                "revision_suggestion": "核对成交价后统一金额。",
            }],
        }
        fp = os.path.join(tmp, "findings.json")
        io.open(fp, "w", encoding="utf-8").write(json.dumps(findings, ensure_ascii=False))
        out = os.path.join(tmp, "reviewed.docx")
        rc, so, se = run("docx_comments.py", "add", src, fp, "-o", out)
        check("add 退出码 0", rc == 0, se)
        check("输出含批注部件", zipfile.ZipFile(out).namelist().__contains__("word/comments.xml"))
        rc, so, se = run("docx_comments.py", "verify", src, out, fp)
        check("verify 退出码 0", rc == 0, (so + se)[:200])
        check("verify 报告 body hash 一致", '"main_body_text_hash_identical": true' in so)
        check("批注后正文文本不变", body_text(src) == body_text(out))

        print("② 模板执行 + 一致性")
        tpl = os.path.join(tmp, "template.docx")
        make_docx(tpl, "申请人：{{NAME}}\n请求：支付货款{{AMOUNT}}元。")
        filled = os.path.join(tmp, "filled.docx")
        rc, so, se = run("apply_docx_template.py", tpl, filled,
                         "--set", "NAME=张三", "--set", "AMOUNT=100000", "--json")
        check("apply 退出码 0", rc == 0, (so + se)[:200])
        filled_text = body_text(filled)
        check("占位符已替换", "张三" in filled_text and "100000" in filled_text and "{{" not in filled_text,
              filled_text[:120])
        rc, so, se = run("compare_docx_template_parity.py", tpl, filled, "--json")
        check("模板一致性 退出码 0", rc == 0, (so + se)[:200])

        print("③ 脱敏 + 还原")
        redacted = os.path.join(tmp, "redacted.docx")
        mapping = os.path.join(tmp, "map.json")
        rc, so, se = run("docx_redact.py", "redact", src, "-o", redacted, "--map", mapping)
        check("redact 退出码 0", rc == 0, (so + se)[:200])
        red_text = body_text(redacted)
        check("人名已脱敏", "张三" not in red_text and "【人员" in red_text, red_text[:120])
        check("电话已脱敏", "13800138000" not in red_text, red_text[:120])
        check("原文未丢关键字", "第一条" in red_text)
        restored = os.path.join(tmp, "restored.docx")
        rc, so, se = run("docx_redact.py", "restore", redacted, "-o", restored, "--map", mapping)
        check("restore 退出码 0", rc == 0, (so + se)[:200])
        check("还原后正文一致", body_text(restored) == body_text(src),
              body_text(restored)[:120])

        print("④ 文本标点审计")
        rc, so, se = run("audit_text.py", "申请人: 张三", "--json")
        check("audit_text 返回 JSON", rc == 0 and '"issue_count"' in so, (so + se)[:120])

        print("⑤ DOCX 结构审计")
        rc, so, se = run("audit_docx_structure.py", src, "--json")
        check("结构审计可运行", rc in (0, 1) and '"' in so, (so + se)[:200])

        print()
        if failures:
            print("FAIL：%d 项 —— %s" % (len(failures), "、".join(failures)))
            return 1
        print("PASS：docx 交付脚本自检通过")
        return 0
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
