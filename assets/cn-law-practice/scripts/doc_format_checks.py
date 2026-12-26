#!/usr/bin/env python3
# -*- coding: utf-8 -*-
r"""
doc_format_checks.py — 诉讼文书格式校验器（零第三方依赖，纯标准库实现）

功能
----
- **DOCX 模式（12 项后验校验 V1–V12）**：字号、行距、首行缩进、对齐、落款、
  日期、称谓、页边距等排版项的逐项检查
- **Markdown 模式（16 项草稿闸门 R1–R10 / S1–S6）**：写稿阶段的内容硬规则与
  结构规范检查
- **清洗模式（C1–C10）**：Markdown → Word 转换前的文本清洗

实现说明
--------
直接以 `zipfile` + `xml.etree.ElementTree` 解析 OOXML，**不依赖 `python-docx`**，
因此在最小 Python 环境里也能跑。

规范来源：`references/litigation-doc-format.md` 第二章（排版参数单点源）。
脚本内置一份默认参数，并用 `--spec` 支持按律所模板覆写。

**显式报错，不静默跳过**：文件不存在 / 非合法 ZIP / 缺 `word/document.xml` /
`--spec` 指向不存在的文件 —— 一律退出码 3 并说明原因，
避免用默认参数去校验非默认规范的文档。

已知校验盲区（判定逻辑忠实保留，未擅自放宽）
----------------------------------------------
- **V8 对紧邻文书标题的第一个当事人板块敏感**：V8 要求**每一个**当事人板块
  前都有空段落（仅段落索引 0 豁免），但 S1 规范化只在"前一类型非 TITLE"时
  补空行，且转换器把法院名称写成顶格无缩进。若源 Markdown 在"文书标题"与
  "原告："之间**没有空行**，转换后的文档会因 V8 报错。
  规避方式：在源 Markdown 的标题与第一个当事人板块之间保留一个空行。
- **V7 会把"法院名称"行判为缺缩进**：排版规范与 S6 均要求
  法院名称"左对齐（顶格无缩进）"，但法院名称行既不在 `is_title_paragraph` 的
  标题集合内、也不满足 `is_signature_paragraph` 的签名特征，因此被 V5/V6/V7
  当作**正文段落**检查；其无缩进即触发 V7 失败。
  规避方式：在法院名称行补 2 字符首行缩进（与 S6 的"顶格"要求冲突），
  或在校验报告中将 V7 对该行的告警视为已知盲区人工确认。


用法
----
  python doc_format_checks.py --mode docx output.docx
  python doc_format_checks.py --mode docx --json output.docx
  python doc_format_checks.py --mode markdown draft.md
  python doc_format_checks.py --mode markdown --clean draft.md
  python doc_format_checks.py --mode docx --spec my-format-spec.md output.docx

退出码
------
  0  全部通过
  1  存在警告
  2  校验失败
  3  依赖缺失或输入文件不可用
"""

from __future__ import annotations

import argparse
import copy
import json
import re
import sys
import zipfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from xml.etree import ElementTree as ET

__version__ = "1.0.0"

# ---------------------------------------------------------------------------
# OOXML 命名空间
# ---------------------------------------------------------------------------
W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"


def w(tag: str) -> str:
    """返回 OOXML 限定标签名。"""
    return "{%s}%s" % (W_NS, tag)


# ===========================================================================
# 排版参数（默认值与 references/litigation-doc-format.md 第二章一致）
# ===========================================================================
DEFAULT_PARAMS: Dict[str, Any] = {
    "page": {
        "width": 11906,       # A4 宽 (twips)
        "height": 16838,      # A4 高 (twips)
        "margin_top": 1440,   # 2.54cm
        "margin_bottom": 1440,
        "margin_left": 1800,  # 3.17cm
        "margin_right": 1800,
        "header": 851,
        "footer": 992,
        "line_pitch": 312,
    },
    "title": {
        "font": "宋体",
        "size_pt": 22,        # 二号
        "sz": 44,             # half-point
        "bold": False,
        "align": "center",
    },
    "body": {
        "font": "宋体",
        "size_pt": 14,        # 四号
        "sz": 28,
        "line_pt": 25,        # 固定行距
        "line_val": 500,      # OOXML line value
        "line_rule": "exact",
        "first_line_chars": 200,   # 2 字符
        "first_line_twips": 560,
        "space_before": 0,
        "space_after": 0,
    },
    "section_heading": {
        "font": "宋体",
        "size_pt": 14,
        "sz": 28,
        "bold": False,
        "align": "left",
    },
    "signature": {
        "font": "宋体",
        "size_pt": 14,
        "sz": 28,
        "align": "right",
    },
    "court_name": {
        "font": "宋体",
        "size_pt": 14,
        "sz": 28,
        "align": "left",       # 顶格无缩进
    },
    "content_rules": {
        "blocked_authors": [],
        "blocked_books": [],
        "citation_tags": [
            "[参考：litigation-knowledge-base]",
            "[参考：联网检索]",
            "[参考：legal-verification]",
        ],
        "verify_thresholds": {
            "auto_fix_max": 2,
            "reject_min": 3,
        },
    },
}

# ===========================================================================
# 段落分类关键词
# ===========================================================================
# 落款关键词白名单（15 项）
SIGNATURE_KEYWORDS = [
    "具状人", "答辩人", "申请人", "上诉人", "提交人", "落款人",
    "代理人", "辩护人", "质证人", "委托代理人", "委托诉讼代理人",
    "原审原告", "原审被告", "再审申请人", "申诉人",
]

# 当事人关键词
PARTY_KEYWORDS = [
    "原告", "被告", "第三人", "答辩人", "被答辩人",
    "申请人", "被申请人", "上诉人", "被上诉人", "反诉原告", "反诉被告",
]

# 已知段落标题词
SECTION_TITLES = [
    "诉讼请求", "事实与理由", "事实和理由", "事实与依据",
    "案由", "附", "附件", "此致", "请求事项",
]

# is_title_paragraph 实际使用的**缩减**标题集合
TITLE_PARAGRAPH_KEYWORDS = [
    "诉讼请求", "事实与理由", "事实与依据", "事实和理由", "案由", "附",
]

# 日期行正则（支持完整日期和留白日期，兼容有无空格）
DATE_PATTERN = re.compile(r"^\d{4}\s*年\s*\d{0,2}\s*月\s*\d{0,2}\s*日")

# 落款关键词白名单正则
SIGNATURE_LINE_PATTERN = re.compile(
    r"^(具状人|答辩人|申请人|上诉人|提交人|落款人)[：:]"
)

# 落款区关键字
SIG_KEYWORD_PATTERN = re.compile(
    r"(具状人|签名|盖章|质证人|代理人|委托代理|辩护人|答辩人|申请人|上诉人|提交人|落款人)"
)

# 主体信息冗余工商字段（R4）
REDUNDANT_BIZ_FIELDS = ("企业类型", "成立日期", "注册资本", "经营范围")

# 附件区域禁止出现的证据类关键词（R3 / S3）
EVIDENCE_KEYWORDS = ("证据", "笔录", "合同", "截图")

# 职务类关键词（R9 / R10）
DUTY_KEYWORDS = ("职务", "职位", "岗位", "担任")

# 住所地类关键词（R8）
ADDRESS_KEYWORDS = ("住所地", "地址", "住址")

# 自然人识别关键词（R9 / R10 的板块类型判定）
NATURAL_PERSON_MARKERS = ("性别", "出生", "身份证", "民族", "年龄")


# ===========================================================================
# 排版参数文件加载（解析逻辑见下）
# ===========================================================================
def _extract_table_value(text: str, section_start: str, label: str) -> Optional[str]:
    """从 Markdown 表格中提取某行某列的值。格式: | label | value |"""
    idx = text.find(section_start)
    if idx < 0:
        return None
    chunk = text[idx:idx + 3000]
    pattern = rf"\|\s*{re.escape(label)}\s*\|\s*([^|]+?)\s*\|"
    m = re.search(pattern, chunk)
    if m:
        return m.group(1).strip()
    return None


def _extract_ooxml_value(text: str, section: str, label: str, prefix: str) -> Optional[int]:
    """从 OOXML 列提取数值。"""
    idx = text.find(section)
    if idx < 0:
        return None
    chunk = text[idx:idx + 3000]
    pattern = rf"\|\s*{re.escape(label)}\s*\|[^|]*\|[^|]*{re.escape(prefix)}\"?(\d+)\"?"
    m = re.search(pattern, chunk)
    if m:
        return int(m.group(1))
    pattern2 = rf"\|\s*{re.escape(label)}\s*\|\s*[^|]*\|\s*{re.escape(prefix)}=?\"?(\d+)\"?"
    m = re.search(pattern2, chunk)
    if m:
        return int(m.group(1))
    return None


def _parse_sz(text: str) -> Optional[int]:
    """从文本中解析 sz 值（half-point）。"""
    m = re.search(r"sz\s*=\s*(\d+)", text)
    if m:
        return int(m.group(1))
    m = re.search(r"(\d+)pt", text)
    if m:
        return int(float(m.group(1)) * 2)
    return None


def _parse_line(text: str) -> Optional[int]:
    """从文本中解析 line 值。"""
    m = re.search(r"line\s*=\s*(\d+)", text)
    if m:
        return int(m.group(1))
    m = re.search(r"(\d+(?:\.\d+)?)\s*磅", text)
    if m:
        return int(float(m.group(1)) * 20)
    m = re.search(r"(\d+(?:\.\d+)?)\s*pt", text)
    if m:
        return int(float(m.group(1)) * 20)
    return None


def _parse_page_params(text: str, params: Dict[str, Any]) -> None:
    section = "一、页面设置"
    val = _extract_ooxml_value(text, section, "上边距", "top=")
    if val:
        params["page"]["margin_top"] = val
    val = _extract_ooxml_value(text, section, "下边距", "bottom=")
    if val:
        params["page"]["margin_bottom"] = val
    val = _extract_ooxml_value(text, section, "左边距", "left=")
    if val:
        params["page"]["margin_left"] = val
    val = _extract_ooxml_value(text, section, "右边距", "right=")
    if val:
        params["page"]["margin_right"] = val
    val = _extract_table_value(text, section, "纸张")
    if val and "11906" in val:
        params["page"]["width"] = 11906
        params["page"]["height"] = 16838


def _parse_title_params(text: str, params: Dict[str, Any]) -> None:
    section = "二、文书标题"
    val = _extract_table_value(text, section, "字号")
    if val:
        sz = _parse_sz(val)
        if sz:
            params["title"]["sz"] = sz
            params["title"]["size_pt"] = sz / 2
    val = _extract_table_value(text, section, "加粗")
    if val and ("是" in val or "true" in val.lower()):
        params["title"]["bold"] = True
    elif val and ("否" in val or "false" in val.lower()):
        params["title"]["bold"] = False
    val = _extract_table_value(text, section, "对齐")
    if val and "居中" in val:
        params["title"]["align"] = "center"


def _parse_body_params(text: str, params: Dict[str, Any]) -> None:
    section = "三、正文"
    val = _extract_table_value(text, section, "字号")
    if val:
        sz = _parse_sz(val)
        if sz:
            params["body"]["sz"] = sz
            params["body"]["size_pt"] = sz / 2
    val = _extract_table_value(text, section, "行距")
    if val:
        line_val = _parse_line(val)
        if line_val:
            params["body"]["line_val"] = line_val
            params["body"]["line_pt"] = line_val / 20
    val = _extract_table_value(text, section, "首行缩进")
    if val:
        chars = re.search(r"(\d+)\s*字符", val)
        if chars:
            params["body"]["first_line_chars"] = int(chars.group(1)) * 100
        twips = re.search(r"(\d+)\s*twips", val, re.IGNORECASE)
        if twips:
            params["body"]["first_line_twips"] = int(twips.group(1))


def _parse_content_rules(text: str, params: Dict[str, Any]) -> None:
    m = re.search(r"blocked_authors:\s*\[(.*?)\]", text, re.DOTALL)
    if m and m.group(1).strip():
        items = [a.strip().strip('"').strip("'")
                 for a in m.group(1).split(",") if a.strip()]
        params["content_rules"]["blocked_authors"] = items

    m = re.search(r"blocked_books:\s*\[(.*?)\]", text, re.DOTALL)
    if m and m.group(1).strip():
        items = [a.strip().strip('"').strip("'")
                 for a in m.group(1).split(",") if a.strip()]
        params["content_rules"]["blocked_books"] = items

    m = re.search(r"auto_fix_max:\s*(\d+)", text)
    if m:
        params["content_rules"]["verify_thresholds"]["auto_fix_max"] = int(m.group(1))
    m = re.search(r"reject_min:\s*(\d+)", text)
    if m:
        params["content_rules"]["verify_thresholds"]["reject_min"] = int(m.group(1))


class SpecError(Exception):
    """spec 参数文件缺失或不可读。"""


def load_spec(spec_path: Optional[str]) -> Dict[str, Any]:
    """加载排版规范文件并覆写默认参数。

    对不存在的 spec 显式报错（SpecError），不回退默认值。
    """
    params = copy.deepcopy(DEFAULT_PARAMS)
    if spec_path is None:
        return params

    p = Path(spec_path)
    if not p.exists():
        raise SpecError(f"排版规范文件不存在: {spec_path}")
    try:
        text = p.read_text(encoding="utf-8")
    except OSError as exc:
        raise SpecError(f"排版规范文件无法读取: {spec_path} ({exc})") from exc

    _parse_page_params(text, params)
    _parse_title_params(text, params)
    _parse_body_params(text, params)
    _parse_content_rules(text, params)
    return params


# ===========================================================================
# 校验结果构造
# ===========================================================================
def make_result(check: str, name: str, passed: bool, expected: str,
                actual: str, severity: str = "error") -> Dict[str, Any]:
    """构造单条校验结果。"""
    return {
        "check": check,
        "name": name,
        "passed": passed,
        "expected": expected,
        "actual": actual,
        "severity": severity,
    }


# ===========================================================================
# DOCX 读取层（标准库实现，等价于 python-docx 的最小子集）
# ===========================================================================
class DocxError(Exception):
    """DOCX 不可解析。"""


class Paragraph:
    """`w:p` 的轻量封装，提供校验逻辑所需的全部访问器。"""

    __slots__ = ("_el", "_runs")

    def __init__(self, el: ET.Element):
        self._el = el
        self._runs = self._collect_runs(el)

    @staticmethod
    def _collect_runs(p: ET.Element) -> List[ET.Element]:
        """收集段落内的 run：直接 `w:r` 子元素 + `w:hyperlink` 内的 `w:r`。"""
        runs: List[ET.Element] = []
        for child in p:
            if child.tag == w("r"):
                runs.append(child)
            elif child.tag == w("hyperlink"):
                for sub in child:
                    if sub.tag == w("r"):
                        runs.append(sub)
        return runs

    @property
    def el(self) -> ET.Element:
        return self._el

    @property
    def runs(self) -> List[ET.Element]:
        return self._runs

    @property
    def text(self) -> str:
        return "".join(self._run_text(r) for r in self._runs)

    @staticmethod
    def _run_text(r: ET.Element) -> str:
        parts: List[str] = []
        for child in r:
            if child.tag == w("t"):
                parts.append(child.text or "")
            elif child.tag == w("tab"):
                parts.append("\t")
            elif child.tag in (w("br"), w("cr")):
                parts.append("\n")
            elif child.tag == w("noBreakHyphen"):
                parts.append("-")
        return "".join(parts)

    # --- pPr 访问器 ---
    @property
    def ppr(self) -> Optional[ET.Element]:
        return self._el.find(w("pPr"))

    def _ppr_child(self, tag: str) -> Optional[ET.Element]:
        ppr = self.ppr
        if ppr is None:
            return None
        return ppr.find(w(tag))

    @property
    def jc(self) -> Optional[str]:
        el = self._ppr_child("jc")
        return None if el is None else el.get(w("val"))

    @property
    def spacing_line(self) -> Optional[str]:
        el = self._ppr_child("spacing")
        return None if el is None else el.get(w("line"))

    @property
    def spacing_line_rule(self) -> Optional[str]:
        el = self._ppr_child("spacing")
        return None if el is None else el.get(w("lineRule"))

    @property
    def ind_first_line(self) -> Optional[str]:
        el = self._ppr_child("ind")
        return None if el is None else el.get(w("firstLine"))

    @property
    def ind_first_line_chars(self) -> Optional[str]:
        el = self._ppr_child("ind")
        return None if el is None else el.get(w("firstLineChars"))


def _run_font_info(run: ET.Element) -> Tuple[Optional[str], Optional[str], Optional[int]]:
    """获取 run 的字体名、东亚字体和字号，返回 (font_name, ea_font, sz_val)。

    语义说明：
    font_name 优先取 `w:rFonts@w:ascii`（等价 python-docx 的 run.font.name），
    为空时回退到 `w:rFonts@w:eastAsia`。
    """
    rpr = run.find(w("rPr"))
    ea_font: Optional[str] = None
    sz_val: Optional[int] = None
    ascii_font: Optional[str] = None
    if rpr is not None:
        rfonts = rpr.find(w("rFonts"))
        if rfonts is not None:
            ea_font = rfonts.get(w("eastAsia"))
            ascii_font = rfonts.get(w("ascii"))
        sz_el = rpr.find(w("sz"))
        if sz_el is not None:
            raw = sz_el.get(w("val"))
            try:
                sz_val = int(raw) if raw is not None else None
            except (TypeError, ValueError):
                sz_val = None
    font_name = ascii_font or ea_font
    return (font_name, ea_font, sz_val)


def _run_is_bold(run: ET.Element) -> bool:
    """判断 run 是否加粗。"""
    rpr = run.find(w("rPr"))
    if rpr is None:
        return False
    b_el = rpr.find(w("b"))
    if b_el is None:
        return False
    val = b_el.get(w("val"))
    return val is None or val == "true" or val == "1"


class DocxDocument:
    """标准库实现的最小 DOCX 文档模型。"""

    def __init__(self, path: str):
        self.path = path
        p = Path(path)
        if not p.exists():
            raise DocxError(f"输入文件不存在: {path}")
        if not zipfile.is_zipfile(str(p)):
            raise DocxError(f"不是合法的 DOCX（ZIP）文件: {path}")
        try:
            with zipfile.ZipFile(str(p)) as zf:
                names = zf.namelist()
                if "word/document.xml" not in names:
                    raise DocxError(
                        f"DOCX 缺少 word/document.xml（不是有效的 Word 文档）: {path}")
                try:
                    raw = zf.read("word/document.xml")
                except KeyError as exc:  # pragma: no cover - 已被上面的 names 检查覆盖
                    raise DocxError(f"无法读取 word/document.xml: {path}") from exc
        except zipfile.BadZipFile as exc:
            raise DocxError(f"不是合法的 DOCX（ZIP）文件: {path} ({exc})") from exc

        try:
            self.root = ET.fromstring(raw)
        except ET.ParseError as exc:
            raise DocxError(f"无法解析 word/document.xml: {path} ({exc})") from exc

        body = self.root.find(w("body"))
        if body is None:
            raise DocxError(f"word/document.xml 缺少 w:body 元素: {path}")
        self.body = body
        self.paragraphs: List[Paragraph] = [
            Paragraph(el) for el in body if el.tag == w("p")
        ]
        self.sect_pr: Optional[ET.Element] = self._first_sect_pr()

    def _first_sect_pr(self) -> Optional[ET.Element]:
        """取"首节"的 sectPr。

        语义与 python-docx 的 `doc.sections[0]` 一致：文档顺序中第一个
        `w:p/w:pPr/w:sectPr`；若不存在则取 body 级 `w:sectPr`。
        """
        for child in self.body:
            if child.tag == w("p"):
                ppr = child.find(w("pPr"))
                if ppr is not None:
                    sect = ppr.find(w("sectPr"))
                    if sect is not None:
                        return sect
        return self.body.find(w("sectPr"))

    # --- 节属性访问器 ---
    def _sect_child(self, tag: str) -> Optional[ET.Element]:
        if self.sect_pr is None:
            return None
        return self.sect_pr.find(w(tag))

    @property
    def page_width(self) -> Optional[int]:
        el = self._sect_child("pgSz")
        return None if el is None else _to_int(el.get(w("w")))

    @property
    def page_height(self) -> Optional[int]:
        el = self._sect_child("pgSz")
        return None if el is None else _to_int(el.get(w("h")))

    @property
    def margin_top(self) -> Optional[int]:
        el = self._sect_child("pgMar")
        return None if el is None else _to_int(el.get(w("top")))

    @property
    def margin_bottom(self) -> Optional[int]:
        el = self._sect_child("pgMar")
        return None if el is None else _to_int(el.get(w("bottom")))

    @property
    def margin_left(self) -> Optional[int]:
        el = self._sect_child("pgMar")
        return None if el is None else _to_int(el.get(w("left")))

    @property
    def margin_right(self) -> Optional[int]:
        el = self._sect_child("pgMar")
        return None if el is None else _to_int(el.get(w("right")))


def _to_int(value: Optional[str]) -> Optional[int]:
    if value is None:
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


# ===========================================================================
# 段落判定工具
# ===========================================================================
def is_title_paragraph(para: Paragraph, idx: int) -> bool:
    """判断段落是否为标题（首段、带编号的节标题或文书章节标题）。"""
    if idx == 0:
        return True
    text = para.text.strip()
    if re.match(r"^[一二三四五六七八九十]+、", text):
        return True
    if text in TITLE_PARAGRAPH_KEYWORDS:
        return True
    if re.match(r"^(诉讼请求|事实与理由|事实与依据|事实和理由|案由|附)[：:]?\s*$", text):
        return True
    return False


def is_signature_paragraph(para: Paragraph, idx: Optional[int] = None,
                           total: Optional[int] = None) -> bool:
    """判断段落是否为签名/日期段落。

    两阶段检查：
    1. 若提供 idx 与 total，仅在文档最后 15 个段落中识别签名段落；
    2. 排除当事人板块中的"答辩人："等（PARTY_KEYWORDS 中不在 SIGNATURE_KEYWORDS 的词）。
    """
    if idx is not None and total is not None:
        if idx < total - 15:
            return False
    text = para.text.strip()
    if not text:
        return False
    if len(text) > 40:
        return False
    if SIG_KEYWORD_PATTERN.search(text):
        for kw in SIGNATURE_KEYWORDS:
            if text.startswith(kw) and (kw + "：" in text or kw + ":" in text):
                return True
        if not any(
            text.startswith(p) and (p + "：" in text or p + ":" in text)
            for p in PARTY_KEYWORDS if p not in SIGNATURE_KEYWORDS
        ):
            return True
    if DATE_PATTERN.match(text):
        return True
    if text.startswith("此致"):
        return True
    return False


# ===========================================================================
# V1-V12：Word 后验校验
# ===========================================================================
def verify_v1(doc: DocxDocument, params: Dict[str, Any]) -> Dict[str, Any]:
    """V1 页面尺寸 — 期望 11906x16838 twips (A4)。"""
    page = params["page"]
    wv = doc.page_width or 0
    hv = doc.page_height or 0
    actual = f"{wv}x{hv} twips"
    passed = (wv == page["width"] and hv == page["height"])
    return make_result("V1", "页面尺寸", passed,
                       f"{page['width']}x{page['height']} twips (A4)", actual)


def verify_v2(doc: DocxDocument, params: Dict[str, Any]) -> Dict[str, Any]:
    """V2 页边距 — 期望 上/下 1440, 左/右 1800 twips。"""
    page = params["page"]
    top = doc.margin_top or 0
    bottom = doc.margin_bottom or 0
    left = doc.margin_left or 0
    right = doc.margin_right or 0
    expected_parts = [f"上={page['margin_top']}", f"下={page['margin_bottom']}",
                      f"左={page['margin_left']}", f"右={page['margin_right']}"]
    actual_parts = [f"上={top}", f"下={bottom}", f"左={left}", f"右={right}"]
    passed = (top == page["margin_top"] and bottom == page["margin_bottom"]
              and left == page["margin_left"] and right == page["margin_right"])
    return make_result("V2", "页边距", passed,
                       ", ".join(expected_parts) + " twips",
                       ", ".join(actual_parts) + " twips")


def verify_v3(doc: DocxDocument, params: Dict[str, Any]) -> Dict[str, Any]:
    """V3 标题字体+字号 — 期望 宋体 + sz=44 (二号)。"""
    title = params["title"]
    if not doc.paragraphs:
        return make_result("V3", "标题字体+字号", False,
                           f"{title['font']}, sz={title['sz']}", "文档无段落")
    title_para = doc.paragraphs[0]
    if not title_para.runs:
        return make_result("V3", "标题字体+字号", False,
                           f"{title['font']}, sz={title['sz']}", "标题段落无 runs")
    font_name, ea_font, sz_val = _run_font_info(title_para.runs[0])
    name_ok = (font_name == title["font"]) or (ea_font == title["font"])
    size_ok = (sz_val == title["sz"])
    actual_name = ea_font or font_name or "未设置"
    actual_size = f"sz={sz_val}" if sz_val else "未设置"
    return make_result("V3", "标题字体+字号", name_ok and size_ok,
                       f"{title['font']}, sz={title['sz']}",
                       f"{actual_name}, {actual_size}")


def verify_v4(doc: DocxDocument, params: Dict[str, Any]) -> Dict[str, Any]:
    """V4 标题对齐 — 期望 center (居中)。"""
    title = params["title"]
    if not doc.paragraphs:
        return make_result("V4", "标题对齐", False, "center (居中)", "文档无段落")
    jc_val = doc.paragraphs[0].jc
    passed = (jc_val == "center")
    actual = jc_val if jc_val else "未设置(默认left)"
    return make_result("V4", "标题对齐", passed, "center (居中)", actual)


def _body_paragraphs(doc: DocxDocument,
                      require_runs: bool = False) -> List[Tuple[int, Paragraph]]:
    """挑出被当作正文校验的段落（非空、非标题、非签名），最多 50 段。

    `require_runs=True` 时跳过无 run 的段落（V5 的口径）；
    `require_runs=False` 时保留（V6/V7 的口径：无 run 的段落若无 pPr
    会被判为"无 pPr"问题）。
    """
    total = len(doc.paragraphs)
    picked: List[Tuple[int, Paragraph]] = []
    for idx, para in enumerate(doc.paragraphs):
        text = para.text.strip()
        if not text:
            continue
        if is_title_paragraph(para, idx):
            continue
        if is_signature_paragraph(para, idx, total):
            continue
        if require_runs and not para.runs:
            continue
        picked.append((idx, para))
        if len(picked) >= 50:
            break
    return picked


def verify_v5(doc: DocxDocument, params: Dict[str, Any]) -> Dict[str, Any]:
    """V5 正文字体+字号 — 期望 宋体 + sz=28 (四号)。"""
    body = params["body"]
    issues: List[str] = []
    picked = _body_paragraphs(doc, require_runs=True)
    checked = len(picked)
    for idx, para in picked:
        font_name, ea_font, sz_val = _run_font_info(para.runs[0])
        name_ok = (font_name == body["font"]) or (ea_font == body["font"])
        size_ok = (sz_val == body["sz"])
        if not name_ok or not size_ok:
            snippet = para.text.strip()[:20]
            snippet += "..." if len(para.text.strip()) > 20 else ""
            actual_name = ea_font or font_name or "未设置"
            issues.append(f"段落[{idx}] \"{snippet}\": {actual_name}, sz={sz_val}")
    if checked == 0:
        return make_result("V5", "正文字体+字号", True,
                           f"{body['font']}, sz={body['sz']}",
                           "未检测到正文段落", "warning")
    passed = len(issues) == 0
    if passed:
        actual = f"已检查 {checked} 个段落, 均符合"
    else:
        actual = "; ".join(issues[:3])
        if len(issues) > 3:
            actual += f" ... 共 {len(issues)} 处不符"
    return make_result("V5", "正文字体+字号", passed,
                       f"{body['font']}, sz={body['sz']}", actual)


def verify_v6(doc: DocxDocument, params: Dict[str, Any]) -> Dict[str, Any]:
    """V6 正文行距 — 期望 line=500, lineRule=exact（固定值 25 磅）。"""
    body = params["body"]
    issues: List[str] = []
    picked = _body_paragraphs(doc)
    checked = len(picked)
    for idx, para in picked:
        line_val = para.spacing_line
        rule_val = para.spacing_line_rule
        if line_val is None and rule_val is None:
            if para.ppr is None:
                issues.append(f"段落[{idx}]: 无 pPr")
            else:
                issues.append(f"段落[{idx}]: 无 spacing 设置")
            continue
        line_ok = (line_val == str(body["line_val"]))
        rule_ok = (rule_val == body["line_rule"])
        if not line_ok or not rule_ok:
            issues.append(f"段落[{idx}]: line={line_val}, lineRule={rule_val}")
    if checked == 0:
        return make_result("V6", "正文行距", True,
                           f"line={body['line_val']}, lineRule={body['line_rule']}",
                           "未检测到正文段落", "warning")
    passed = len(issues) == 0
    if passed:
        actual = f"已检查 {checked} 个段落, 均符合"
    else:
        actual = "; ".join(issues[:3])
        if len(issues) > 3:
            actual += f" ... 共 {len(issues)} 处不符"
    return make_result("V6", "正文行距", passed,
                       f"line={body['line_val']}, lineRule={body['line_rule']}", actual)


def verify_v7(doc: DocxDocument, params: Dict[str, Any]) -> Dict[str, Any]:
    """V7 正文首行缩进 — 期望 firstLineChars=200 或 firstLine=560 twips。"""
    body = params["body"]
    issues: List[str] = []
    picked = _body_paragraphs(doc)
    checked = len(picked)
    for idx, para in picked:
        first_line = para.ind_first_line
        first_chars = para.ind_first_line_chars
        if first_line is None and first_chars is None:
            if para.ppr is None:
                issues.append(f"段落[{idx}]: 无 pPr")
            else:
                issues.append(f"段落[{idx}]: 无缩进设置")
            continue
        chars_ok = first_chars == str(body["first_line_chars"])
        twips_ok = first_line == str(body["first_line_twips"])
        if not chars_ok and not twips_ok:
            issues.append(
                f"段落[{idx}]: firstLine={first_line}, firstLineChars={first_chars}")
    if checked == 0:
        return make_result("V7", "正文首行缩进", True,
                           f"firstLineChars={body['first_line_chars']}, "
                           f"firstLine={body['first_line_twips']}",
                           "未检测到正文段落", "warning")
    passed = len(issues) == 0
    if passed:
        actual = f"已检查 {checked} 个段落, 均符合"
    else:
        actual = "; ".join(issues[:3])
        if len(issues) > 3:
            actual += f" ... 共 {len(issues)} 处不符"
    return make_result("V7", "正文首行缩进", passed,
                       f"firstLineChars={body['first_line_chars']}, "
                       f"firstLine={body['first_line_twips']}", actual)


def verify_v8(doc: DocxDocument, params: Dict[str, Any]) -> Dict[str, Any]:
    """V8 当事人间空段落 — 每个当事人板块前应有一个空段落。"""
    total = len(doc.paragraphs)
    party_indices: List[int] = []
    for idx, para in enumerate(doc.paragraphs):
        text = para.text.strip()
        for kw in PARTY_KEYWORDS:
            if text.startswith(kw) and (kw + "：" in text or kw + ":" in text):
                if not is_signature_paragraph(para, idx, total):
                    party_indices.append(idx)
                break

    issues: List[str] = []
    for idx in party_indices:
        if idx == 0:
            continue
        prev = doc.paragraphs[idx - 1]
        if prev.text.strip() != "":
            issues.append(f"当事人段落[{idx}]前无空行分隔")

    passed = len(issues) == 0
    actual = (f"已检查 {len(party_indices)} 个当事人板块, 均符合"
              if passed else "; ".join(issues[:3]))
    return make_result("V8", "当事人间空段落", passed,
                       "当事人板块前有空段落", actual)


def verify_v9(doc: DocxDocument, params: Dict[str, Any]) -> Dict[str, Any]:
    """V9 段落标题加粗 — 节标题不应误加粗（中文编号标题除外）。"""
    issues: List[str] = []
    for idx, para in enumerate(doc.paragraphs):
        text = para.text.strip()
        if not text:
            continue
        if not is_title_paragraph(para, idx):
            continue
        if idx == 0:
            continue  # 文书标题单独由 V3 检查
        if not para.runs:
            continue
        if _run_is_bold(para.runs[0]):
            if not re.match(r"^[一二三四五六七八九十]+、", text):
                issues.append(f"段落[{idx}]: \"{text[:20]}\" 不应加粗")
    passed = len(issues) == 0
    actual = "均符合" if passed else "; ".join(issues[:3])
    return make_result("V9", "段落标题加粗", passed, "段落标题不加粗", actual)


def verify_v10(doc: DocxDocument, params: Dict[str, Any]) -> Dict[str, Any]:
    """V10 签名区右对齐 — jc=right。"""
    total = len(doc.paragraphs)
    issues: List[str] = []
    for idx, para in enumerate(doc.paragraphs):
        text = para.text.strip()
        if not text:
            continue
        if not is_signature_paragraph(para, idx, total):
            continue
        if text.startswith("此致"):
            continue  # 此致是首行缩进，不是右对齐
        jc_val = para.jc
        if jc_val is None:
            issues.append(f"签名段落[{idx}]: \"{text[:20]}\" 无对齐设置(默认left)")
        elif jc_val != "right":
            issues.append(f"签名段落[{idx}]: \"{text[:20]}\" 对齐={jc_val}")
    passed = len(issues) == 0
    actual = "均符合" if passed else "; ".join(issues[:3])
    return make_result("V10", "签名区右对齐", passed, "jc=right", actual)


MD_PATTERNS = [
    (r"^#{1,6}\s", "标题标记"),
    (r"\*\*.*?\*\*", "加粗标记"),
    (r"__.*?__", "加粗标记"),
    (r"<sup>.*?</sup>", "上标标签"),
    (r"<sub>.*?</sub>", "下标标签"),
    (r"<br\s*/?>", "br标签"),
    (r"^>\s", "引用标记"),
    (r"^[-*_]{3,}$", "分割线"),
]


def verify_v11(doc: DocxDocument, params: Dict[str, Any]) -> Dict[str, Any]:
    """V11 无 Markdown 残留 — 全文无 ###/**/<sup> 等。"""
    issues: List[str] = []
    for idx, para in enumerate(doc.paragraphs):
        text = para.text
        for pattern, label in MD_PATTERNS:
            if re.search(pattern, text, re.MULTILINE | re.IGNORECASE):
                snippet = text[:30].replace("\n", " ")
                issues.append(f"段落[{idx}]: 残留{label} \"{snippet}\"")
                break
    passed = len(issues) == 0
    actual = "无残留" if passed else "; ".join(issues[:3])
    return make_result("V11", "无 Markdown 残留", passed,
                       "全文无 Markdown 标记", actual)


def verify_v12(doc: DocxDocument, params: Dict[str, Any]) -> Dict[str, Any]:
    """V12 无直引号 — 全文无 ASCII 直双引号与直单引号。"""
    issues: List[str] = []
    for idx, para in enumerate(doc.paragraphs):
        text = para.text
        straight_double = text.count('"')
        straight_single = text.count("'")
        if straight_double > 0 or straight_single > 0:
            total = straight_double + straight_single
            issues.append(
                f"段落[{idx}]: {total} 个直引号 (\"={straight_double}, "
                f"'={straight_single})")
    passed = len(issues) == 0
    actual = "无直引号" if passed else "; ".join(issues[:3])
    return make_result("V12", "无直引号", passed, "全文无直引号", actual)


def verify_docx(doc: DocxDocument, params: Dict[str, Any]) -> List[Dict[str, Any]]:
    """执行全部 12 项校验，返回结果列表。"""
    return [
        verify_v1(doc, params),
        verify_v2(doc, params),
        verify_v3(doc, params),
        verify_v4(doc, params),
        verify_v5(doc, params),
        verify_v6(doc, params),
        verify_v7(doc, params),
        verify_v8(doc, params),
        verify_v9(doc, params),
        verify_v10(doc, params),
        verify_v11(doc, params),
        verify_v12(doc, params),
    ]


# ===========================================================================
# Markdown 模式：R1-R10 内容硬规则、S1-S6 结构规范、C1-C10 文本清洗
# ===========================================================================
PARTY_START_RE = re.compile(
    r"^(?:" + "|".join(PARTY_KEYWORDS) + r")[：:]")
SECTION_HEAD_RE = re.compile(
    r"^(?:请求事项|诉讼请求|事实和理由|事实与理由|事实与依据|案由)[：:]?\s*$")
APPENDIX_HEAD_RE = re.compile(r"^#{1,3}\s*附")
CITATION_TAG_RE = re.compile(r"\[(?:参考|参见|详见|来源)[^\]]*\]")


class MarkdownDoc:
    """Markdown 草稿的轻量封装。"""

    def __init__(self, text: str):
        self.text = text
        self.lines: List[str] = text.split("\n")

    # --- 区域切分 ---
    def appendix_region(self) -> List[Tuple[int, str]]:
        """返回"附件"区域的 (行号, 行内容)。

        附件区域起点 = 首个匹配 `^#{1,3}\\s*附` 的标题行；
        终点 = 下一个同级或更浅的标题行（否则到文末）。
        """
        start = None
        level = 0
        for i, line in enumerate(self.lines):
            m = re.match(r"^(#{1,3})\s*附", line)
            if m:
                start = i
                level = len(m.group(1))
                break
        if start is None:
            return []
        region: List[Tuple[int, str]] = []
        for i in range(start + 1, len(self.lines)):
            line = self.lines[i]
            m = re.match(r"^(#{1,6})\s", line)
            if m and len(m.group(1)) <= level:
                break
            region.append((i, line))
        return region

    def body_lines(self) -> List[Tuple[int, str]]:
        """返回正文行（排除 Markdown 标题行）。"""
        out: List[Tuple[int, str]] = []
        for i, line in enumerate(self.lines):
            if re.match(r"^#{1,6}\s", line):
                continue
            out.append((i, line))
        return out

    # --- 当事人板块解析（实现约定，见模块 docstring） ---
    def party_blocks(self) -> List[Dict[str, Any]]:
        """解析当事人板块。

        规则（实现约定）：
        1. 板块起点 = 行首命中 `^(原告|被告|…|反诉被告)[：:]` 的行；
        2. 板块终点 = 下一个板块起点行、或章节标题行（请求事项/诉讼请求/事实和理由…）、或文末；
        3. 落款前瞻：若板块起点行下方（跳过空行）紧跟日期行，则该行判为**落款**而非当事人板块
           （落款前瞻判定）；
        4. 板块类型：块内出现 性别/出生/身份证/民族/年龄 判为自然人，否则判为法人。
        """
        blocks: List[Dict[str, Any]] = []
        idxs = [i for i, line in enumerate(self.lines) if PARTY_START_RE.match(line)]
        for n, start in enumerate(idxs):
            end = len(self.lines)
            for j in range(start + 1, len(self.lines)):
                if j in idxs:
                    end = j
                    break
                if SECTION_HEAD_RE.match(self.lines[j].strip()):
                    end = j
                    break
            body = self.lines[start:end]
            # 落款前瞻：跳过空行后的下一行若是日期行，则本行是落款而非当事人板块
            look = start + 1
            while look < len(self.lines) and self.lines[look].strip() == "":
                look += 1
            if look < len(self.lines) and \
                    DATE_PATTERN.match(self.lines[look].strip()):
                continue
            content = "\n".join(body)
            kind = "natural" if any(k in content for k in NATURAL_PERSON_MARKERS) \
                else "legal"
            blocks.append({
                "start": start,
                "end": end,
                "kind": kind,
                "text": content,
                "head": self.lines[start],
            })
        return blocks


def verify_r1(doc: MarkdownDoc, params: Dict[str, Any]) -> Dict[str, Any]:
    """R1 禁止"法律依据"独立章节。"""
    m = re.search(r"^#{1,3}\s*(法律依据|法律适用)", doc.text, re.MULTILINE)
    passed = m is None
    actual = "未发现" if passed else f"存在独立章节: {m.group(0)!r}"
    return make_result("R1", "禁止法律依据独立章节", passed,
                       "不存在 ^#{1,3}\\s*(法律依据|法律适用)", actual)


def verify_r2(doc: MarkdownDoc, params: Dict[str, Any]) -> Dict[str, Any]:
    """R2 禁止正文引用被屏蔽的书籍/作者。"""
    rules = params["content_rules"]
    hits: List[str] = []
    for item in list(rules["blocked_authors"]) + list(rules["blocked_books"]):
        if item and item in doc.text:
            hits.append(item)
    passed = not hits
    actual = "无命中" if passed else "命中: " + "; ".join(hits)
    return make_result("R2", "禁止引用屏蔽书籍/作者", passed,
                       "不命中 blocked_authors/blocked_books 清单", actual)


def verify_r3(doc: MarkdownDoc, params: Dict[str, Any]) -> Dict[str, Any]:
    """R3 附件区域禁止列证据。"""
    hits: List[str] = []
    for i, line in doc.appendix_region():
        if any(k in line for k in EVIDENCE_KEYWORDS):
            hits.append(f"行[{i + 1}] {line.strip()[:30]}")
    passed = not hits
    actual = "附件区域无证据条目" if passed else "; ".join(hits[:3])
    return make_result("R3", "附件区域禁止列证据", passed,
                       "附件区域不含 证据|笔录|合同|截图", actual)


def verify_r4(doc: MarkdownDoc, params: Dict[str, Any]) -> Dict[str, Any]:
    """R4 主体信息禁止冗余工商字段。"""
    hits: List[str] = []
    for blk in doc.party_blocks():
        for i in range(blk["start"], blk["end"]):
            line = doc.lines[i]
            for kw in REDUNDANT_BIZ_FIELDS:
                if kw in line:
                    hits.append(f"行[{i + 1}] {kw}")
    passed = not hits
    actual = "无冗余工商字段" if passed else "; ".join(hits[:3])
    return make_result("R4", "主体信息禁止冗余工商字段", passed,
                       "当事人板块不含 企业类型|成立日期|注册资本|经营范围", actual)


def verify_r5(doc: MarkdownDoc, params: Dict[str, Any]) -> Dict[str, Any]:
    """R5 来源标记仅用白名单格式。"""
    whitelist = list(params["content_rules"]["citation_tags"])
    hits: List[str] = []
    for m in CITATION_TAG_RE.finditer(doc.text):
        tag = m.group(0)
        if tag not in whitelist:
            hits.append(tag)
    passed = not hits
    actual = "全部命中白名单" if passed else "; ".join(sorted(set(hits))[:3])
    return make_result("R5", "来源标记仅用白名单格式", passed,
                       f"来源标记须在白名单（{len(whitelist)} 条）内", actual)


def verify_r6(doc: MarkdownDoc, params: Dict[str, Any]) -> Dict[str, Any]:
    """R6 禁止 HTML 标签残留。"""
    m = re.search(r"<(sup|sub|br|div|span|p|!--)", doc.text, re.IGNORECASE)
    passed = m is None
    actual = "无残留" if passed else f"残留: {m.group(0)!r}"
    return make_result("R6", "禁止 HTML 标签残留", passed,
                       "不匹配 <(sup|sub|br|div|span|p|!--)", actual)


def verify_r7(doc: MarkdownDoc, params: Dict[str, Any]) -> Dict[str, Any]:
    """R7 禁止 Markdown 语法残留（正文段落内部）。"""
    hits: List[str] = []
    for i, line in doc.body_lines():
        if re.match(r"^#{1,6}\s|^\*{1,2}|^\-{3}|^>\s", line):
            hits.append(f"行[{i + 1}] {line.strip()[:30]}")
    passed = not hits
    actual = "无残留" if passed else "; ".join(hits[:3])
    return make_result("R7", "禁止 Markdown 语法残留", passed,
                       "正文行不匹配 ^#{1,6}\\s|^\\*{1,2}|^\\-{3}|^>\\s", actual)


def verify_r8(doc: MarkdownDoc, params: Dict[str, Any]) -> Dict[str, Any]:
    """R8 同一主体仅允许一个住所地。"""
    issues: List[str] = []
    for blk in doc.party_blocks():
        count = 0
        for k in ADDRESS_KEYWORDS:
            count += blk["text"].count(k)
        if count > 1:
            issues.append(f"板块[{blk['start'] + 1}] 出现 {count} 处住所地字段")
    passed = not issues
    actual = (f"已检查 {len(doc.party_blocks())} 个当事人板块, 均符合"
              if passed else "; ".join(issues[:3]))
    return make_result("R8", "同一主体仅允许一个住所地", passed,
                       "单个板块内 住所地|地址|住址 出现次数 ≤ 1", actual)


def verify_r9(doc: MarkdownDoc, params: Dict[str, Any]) -> Dict[str, Any]:
    """R9 自然人主体禁止写入职务信息。"""
    issues: List[str] = []
    for blk in doc.party_blocks():
        if blk["kind"] != "natural":
            continue
        for i in range(blk["start"], blk["end"]):
            line = doc.lines[i]
            for kw in DUTY_KEYWORDS:
                if kw in line:
                    issues.append(f"行[{i + 1}] {kw}")
    passed = not issues
    actual = "无职务信息" if passed else "; ".join(issues[:3])
    return make_result("R9", "自然人主体禁止写入职务信息", passed,
                       "自然人板块不含 职务|职位|岗位|担任", actual)


def verify_r10(doc: MarkdownDoc, params: Dict[str, Any]) -> Dict[str, Any]:
    """R10 法人主体仅允许法定代表人附带职务。"""
    issues: List[str] = []
    for blk in doc.party_blocks():
        if blk["kind"] != "legal":
            continue
        for i in range(blk["start"], blk["end"]):
            line = doc.lines[i]
            if any(kw in line for kw in DUTY_KEYWORDS):
                if "法定代表人" not in line:
                    issues.append(f"行[{i + 1}] {line.strip()[:30]}")
    passed = not issues
    actual = "均符合" if passed else "; ".join(issues[:3])
    return make_result("R10", "法人主体仅法定代表人可带职务", passed,
                       "含职务字段的行须同时含“法定代表人”", actual)


def verify_s1(doc: MarkdownDoc, params: Dict[str, Any]) -> Dict[str, Any]:
    """S1 当事人板块分隔 — 板块之间恰有一个空行，板块内部不多余空行。"""
    blocks = doc.party_blocks()
    issues: List[str] = []
    for n, blk in enumerate(blocks):
        if n > 0:
            prev = doc.lines[blk["start"] - 1] if blk["start"] > 0 else ""
            if prev.strip() != "":
                issues.append(f"板块[{blk['start'] + 1}]前无空行分隔")
            elif blk["start"] >= 2 and doc.lines[blk["start"] - 2].strip() == "":
                issues.append(f"板块[{blk['start'] + 1}]前空行多于一行")
        # 板块内部不得出现连续空行
        run_blank = 0
        for i in range(blk["start"], blk["end"]):
            if doc.lines[i].strip() == "":
                run_blank += 1
                if run_blank >= 2:
                    issues.append(f"板块[{blk['start'] + 1}]内有多余空行")
                    break
            else:
                run_blank = 0
    passed = not issues
    actual = (f"已检查 {len(blocks)} 个板块, 均符合"
              if passed else "; ".join(issues[:3]))
    return make_result("S1", "当事人板块分隔", passed,
                       "板块之间恰一个空行, 板块内无多余空行", actual)


def verify_s2(doc: MarkdownDoc, params: Dict[str, Any]) -> Dict[str, Any]:
    """S2 事实与理由大标题格式 — 独占一级标题、不加粗。

    标题行可带 Markdown 标题标记（清洗前）或不带（清洗后，Step 2 的 C1 会清除标记），
    二者均视为合法；标题文字前后不得有其他内容，且不得含加粗标记。
    """
    found = False
    bold_issue: List[str] = []
    for i, line in enumerate(doc.lines):
        stripped = line.strip()
        m = re.match(r"^(?:#{1,6}\s*)?(事实和理由|事实与理由)\s*[：:]?$", stripped)
        if not m:
            continue
        found = True
        if "**" in stripped or "__" in stripped:
            bold_issue.append(f"行[{i + 1}] 加粗")
    passed = found and not bold_issue
    if not found:
        actual = "未找到“事实与理由/事实和理由”标题行"
    elif bold_issue:
        actual = "; ".join(bold_issue[:3])
    else:
        actual = "标题存在且未加粗"
    return make_result("S2", "事实与理由大标题格式", passed,
                       "存在独立标题行且不含加粗标记", actual)


def verify_s3(doc: MarkdownDoc, params: Dict[str, Any]) -> Dict[str, Any]:
    """S3 附件净化 — 附件区域仅保留非证据性内容。"""
    hits: List[str] = []
    for i, line in doc.appendix_region():
        if any(k in line for k in EVIDENCE_KEYWORDS):
            hits.append(f"行[{i + 1}] {line.strip()[:30]}")
    passed = not hits
    actual = "附件区域已净化" if passed else "; ".join(hits[:3])
    return make_result("S3", "附件净化", passed,
                       "附件区域仅保留非证据性内容", actual)


def verify_s4(doc: MarkdownDoc, params: Dict[str, Any]) -> Dict[str, Any]:
    """S4 签名区右对齐 — 存在落款行且日期行格式合法（对齐在 DOCX 模式由 V10 校验）。"""
    issues: List[str] = []
    sig_lines = [i for i, line in enumerate(doc.lines)
                 if SIGNATURE_LINE_PATTERN.match(line.strip())]
    if not sig_lines:
        issues.append("未找到落款行（具状人/答辩人/申请人/上诉人/提交人/落款人）")
    date_lines = [i for i, line in enumerate(doc.lines)
                  if DATE_PATTERN.match(line.strip())]
    if not date_lines:
        issues.append("未找到日期行")
    passed = not issues
    actual = "落款与日期行齐备" if passed else "; ".join(issues[:3])
    return make_result("S4", "签名区落款（对齐见 V10）", passed,
                       "存在落款行与日期行", actual)


def verify_s5(doc: MarkdownDoc, params: Dict[str, Any]) -> Dict[str, Any]:
    """S5 此致格式 — “此致”独占一行。"""
    found = False
    issues: List[str] = []
    for i, line in enumerate(doc.lines):
        stripped = line.strip()
        if stripped.startswith("此致"):
            found = True
            if stripped != "此致":
                issues.append(f"行[{i + 1}] “此致”后仍有其他内容")
    passed = found and not issues
    actual = ("此致独占一行" if passed
              else ("未找到“此致”行" if not found else "; ".join(issues[:3])))
    return make_result("S5", "此致格式", passed,
                       "“此致”独占一行（缩进由 DOCX 模式校验）", actual)


def verify_s6(doc: MarkdownDoc, params: Dict[str, Any]) -> Dict[str, Any]:
    """S6 法院名称格式 — “此致”下一行顶格、不加书名号。"""
    issues: List[str] = []
    found = False
    for i, line in enumerate(doc.lines):
        if line.strip() != "此致":
            continue
        found = True
        nxt = doc.lines[i + 1] if i + 1 < len(doc.lines) else ""
        if nxt.strip() == "":
            issues.append(f"行[{i + 2}] “此致”后缺少法院名称行")
            continue
        if nxt != nxt.lstrip():
            issues.append(f"行[{i + 2}] 法院名称未顶格")
        if "《" in nxt or "》" in nxt:
            issues.append(f"行[{i + 2}] 法院名称含书名号")
    passed = found and not issues
    actual = ("法院名称顶格无书名号" if passed
              else ("未找到“此致”行" if not found else "; ".join(issues[:3])))
    return make_result("S6", "法院名称格式", passed,
                       "“此致”下一行为顶格法院全称、无书名号", actual)


def verify_markdown(doc: MarkdownDoc, params: Dict[str, Any]) -> List[Dict[str, Any]]:
    """执行 R1-R10 + S1-S6 共 16 项 Markdown 侧校验。"""
    return [
        verify_r1(doc, params),
        verify_r2(doc, params),
        verify_r3(doc, params),
        verify_r4(doc, params),
        verify_r5(doc, params),
        verify_r6(doc, params),
        verify_r7(doc, params),
        verify_r8(doc, params),
        verify_r9(doc, params),
        verify_r10(doc, params),
        verify_s1(doc, params),
        verify_s2(doc, params),
        verify_s3(doc, params),
        verify_s4(doc, params),
        verify_s5(doc, params),
        verify_s6(doc, params),
    ]


# --- C1-C10 文本清洗 ---
def clean_text(text: str) -> str:
    """执行 C1-C10 清洗，返回清洗后文本。"""
    lines = text.split("\n")
    out: List[str] = []
    for line in lines:
        # C1 标题标记清除
        line = re.sub(r"^#{1,6}\s", "", line)
        # C2 加粗标记清除
        line = re.sub(r"\*\*(.*?)\*\*", r"\1", line)
        line = re.sub(r"__(.*?)__", r"\1", line)
        # C3 列表标记规范化（统一为有序编号，按上下文判定）
        stripped = line.lstrip()
        if stripped[:1] in ("-", "*", "+"):
            indent = line[:len(line) - len(stripped)]
            content = stripped[1:].strip()
            nxt = out[-1] if out else ""
            if re.match(r"^\d+[.、]", nxt.strip()) or nxt.strip() == "":
                line = f"{indent}• {content}" if nxt.strip() == "" \
                    else f"{indent}{content}"
            else:
                line = f"{indent}• {content}"
        # C4 HTML 上标清除
        line = re.sub(r"<sup>(.*?)</sup>", r"\1", line)
        # C5 HTML 标签清除
        line = re.sub(r"<br\s*/?>", "\n", line)
        line = re.sub(r"<[^>]+>", "", line)
        # C6 引用标记清除
        line = re.sub(r"^>\s", "", line)
        # C7 水平分割线清除
        if re.match(r"^([-*_])( *\1){2,}$", line.strip()) and line.strip():
            continue
        # C8 直双引号转中文（成对替换为“…”）
        line = re.sub(r'"([^"\n]*)"', "“\\1”", line)
        line = line.replace('"', "“")
        # C9 直单引号转中文（成对替换为‘…’）
        line = re.sub(r"'([^'\n]*)'", "‘\\1’", line)
        line = line.replace("'", "‘")
        out.append(line)
    # C10 连续空行压缩（连续 3 行及以上空行压缩为 2 行）
    text2 = "\n".join(out)
    text2 = re.sub(r"\n{4,}", "\n\n\n", text2)
    return text2


# ===========================================================================
# 输出与主流程
# ===========================================================================
def _summarize(results: List[Dict[str, Any]]) -> Dict[str, int]:
    passed_count = sum(1 for r in results if r["passed"])
    warning_count = sum(1 for r in results
                        if not r["passed"] and r["severity"] == "warning")
    error_count = sum(1 for r in results
                      if not r["passed"] and r["severity"] == "error")
    return {
        "total": len(results),
        "passed": passed_count,
        "warnings": warning_count,
        "errors": error_count,
    }


def _exit_code(results: List[Dict[str, Any]], params: Dict[str, Any]) -> int:
    summary = _summarize(results)
    if summary["errors"] == 0 and summary["warnings"] == 0:
        return 0
    if summary["errors"] == 0:
        return 1
    thresholds = params["content_rules"]["verify_thresholds"]
    if summary["errors"] <= thresholds["auto_fix_max"]:
        return 1  # 可自动修复的偏差
    return 2  # 需退回


def _print_text_report(target: str, mode: str, spec: str,
                        results: List[Dict[str, Any]]) -> None:
    title = "Word 排版校验报告" if mode == "docx" else "Markdown 草稿闸门报告"
    print(f"\n━━━ {title} ━━━")
    print(f"文件: {target}")
    print(f"规范: {spec}")
    print("─" * 50)
    for r in results:
        if r["passed"]:
            status = "✅"
        elif r["severity"] == "warning":
            status = "⚠️"
        else:
            status = "❌"
        line = f"  {r['check']:4s} {r['name']:20s} {status}"
        if not r["passed"]:
            line += f"\n       期望: {r['expected']}"
            line += f"\n       实际: {r['actual']}"
        print(line)
    summary = _summarize(results)
    print("─" * 50)
    print(f"  结论: {'✅ 全部通过' if summary['errors'] == 0 else '❌ 有失败项'} "
          f"({summary['passed']}/{summary['total']} 通过, "
          f"{summary['warnings']} 警告, {summary['errors']} 错误)")
    print("━" * 50 + "\n")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="doc_format_checks.py",
        description="诉讼文书格式校验器（零第三方依赖，纯标准库实现）——"
                    "DOCX 模式 12 项后验校验 V1-V12；Markdown 模式 "
                    "16 项草稿闸门 R1-R10 / S1-S6。",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
示例:
  python doc_format_checks.py --mode docx output.docx
  python doc_format_checks.py --mode docx --json output.docx
  python doc_format_checks.py --mode docx --spec my-format-spec.md output.docx
  python doc_format_checks.py --mode markdown draft.md
  python doc_format_checks.py --mode markdown --clean draft.md

校验项 (DOCX):
  V1  页面尺寸         A4 (11906x16838 twips)
  V2  页边距           上/下 1440, 左/右 1800 twips
  V3  标题字体+字号     宋体, sz=44 (二号)
  V4  标题对齐         居中 (center)
  V5  正文字体+字号     宋体, sz=28 (四号)
  V6  正文行距         固定值 25 磅 (line=500, lineRule=exact)
  V7  正文首行缩进     560 twips / firstLineChars=200
  V8  当事人间空段落    每个当事人板块前有空段落
  V9  段落标题加粗      节标题不应误加粗(中文编号标题除外)
  V10 签名区右对齐      jc=right
  V11 无 Markdown 残留  全文无 ###/**/<sup> 等
  V12 无直引号          全文无 ASCII 直双引号/直单引号

校验项 (Markdown):
  R1-R10  内容规范硬规则（法律依据独立章节/屏蔽书目/附件列证据/
          冗余工商字段/来源标记白名单/HTML 残留/Markdown 残留/
          单一住所地/自然人禁职务/法人仅法定代表人带职务）
  S1-S6   结构规范（板块分隔/事实与理由标题/附件净化/签名区/
          此致格式/法院名称格式）

退出码:
  0 = 全部通过
  1 = 有警告（非阻塞）
  2 = 有错误（阻塞）
  3 = 输入缺失或不可解析（文件不存在 / 非法 DOCX / spec 不存在）

依赖: 仅 Python 3.8+ 标准库，零第三方依赖。
诉讼文书格式校验器（零第三方依赖，纯标准库实现）。
        """,
    )
    parser.add_argument("target", help="待校验文件路径（.docx 或 .md）")
    parser.add_argument("--mode", choices=["auto", "docx", "markdown"],
                        default="auto",
                        help="校验模式：auto（按扩展名推断）/ docx / markdown（默认 auto）")
    parser.add_argument("--spec", default=None,
                        help="排版规范文件路径（可选；"
                             "指定但不存在将报错退出）")
    parser.add_argument("--json", action="store_true",
                        help="输出 JSON 格式（默认人类可读格式）")
    parser.add_argument("--clean", action="store_true",
                        help="Markdown 模式：同时输出 C1-C10 清洗后的文本")
    parser.add_argument("--version", action="version",
                        version=f"doc_format_checks.py {__version__}")
    return parser


def main(argv: Optional[List[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    # --- 解析模式 ---
    mode = args.mode
    if mode == "auto":
        suffix = Path(args.target).suffix.lower()
        if suffix == ".docx":
            mode = "docx"
        elif suffix in (".md", ".markdown", ".txt"):
            mode = "markdown"
        else:
            mode = "docx"

    # --- 加载参数（spec 缺失时显式报错，不静默跳过） ---
    try:
        params = load_spec(args.spec)
    except SpecError as exc:
        print(f"错误: {exc}", file=sys.stderr)
        return 3

    spec_desc = args.spec or "内置默认参数"

    # --- 读取输入 ---
    try:
        if mode == "docx":
            doc: Any = DocxDocument(args.target)
            results = verify_docx(doc, params)
        else:
            p = Path(args.target)
            if not p.exists():
                raise DocxError(f"输入文件不存在: {args.target}")
            try:
                raw = p.read_text(encoding="utf-8")
            except UnicodeDecodeError as exc:
                raise DocxError(
                    f"输入文件不是 UTF-8 文本，无法按 Markdown 解析: {args.target} "
                    f"({exc})") from exc
            mdoc = MarkdownDoc(raw)
            results = verify_markdown(mdoc, params)
    except DocxError as exc:
        if args.json:
            print(json.dumps({"error": str(exc), "results": []},
                             ensure_ascii=False, indent=2))
        else:
            print(f"错误: {exc}", file=sys.stderr)
        return 3

    # --- 输出 ---
    cleaned = None
    if args.clean and mode == "markdown":
        cleaned = clean_text(mdoc.text)

    if args.json:
        payload: Dict[str, Any] = {
            "file": args.target,
            "mode": mode,
            "spec": spec_desc,
            "summary": _summarize(results),
            "results": results,
        }
        if cleaned is not None:
            payload["cleaned_text"] = cleaned
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    else:
        _print_text_report(args.target, mode, spec_desc, results)
        if cleaned is not None:
            print("━━━ C1-C10 清洗结果 ━━━")
            print(cleaned)
            print("━" * 50 + "\n")

    return _exit_code(results, params)


if __name__ == "__main__":
    try:
        sys.stdout.reconfigure(encoding="utf-8")   # type: ignore[attr-defined]
        sys.stderr.reconfigure(encoding="utf-8")   # type: ignore[attr-defined]
    except Exception:                              # pragma: no cover
        pass
    sys.exit(main())
