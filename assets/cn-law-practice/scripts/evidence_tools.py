#!/usr/bin/env python3
"""证据整理工具 —— cn-law-evidence 的确定性部分。

把一个杂乱的资料包变成可提交法院的证据体系，分六步：

    inventory   扫描资料包 → 解析文本 → 摘要 → 标签 → 分类 → 索引（JSON + CSV）
    ocr-inbox   回填 OCR 结果（宿主环境的 OCR 产物）
    classify    定性：八类法定证据种类、载体形式、原件要求、风险
    map         要件 → 待证事实 → 证据 → 覆盖度 → 缺口
    build       生成成果：证据清单 / 证据目录 / 证据册封面目录 / 补充材料清单 / 质证意见骨架
    check       交付前校验：清单与材料一一对应、页码连续、风险项统计

设计约束：
  * **摘要一律抽取式**，不生成式 —— 证据材料的内容不能被"概括"改写。
  * **分类只给候选，不给结论** —— 证据种类与证明目的是律师的判断，
    工具只做建议并标为待人工确认。
  * 只用标准库；pypdf / python-docx / openpyxl 缺失时降级而不是报错。
  * 字典（标签、形式规则）来自 data/*.csv，改词典不用改代码。
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import os
import re
import sys
import zipfile
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
PKG = os.path.dirname(HERE)
DATA = os.path.join(PKG, "data")

# ── 类别与种类词表 ────────────────────────────────────────────────────────

CATEGORIES = ["主体资格", "法律关系", "履行行为", "损害结果",
              "因果关系", "程序性", "对方证据", "待定"]

EVIDENCE_KINDS = ["书证", "物证", "视听资料", "电子数据",
                  "证人证言", "鉴定意见", "勘验笔录", "当事人陈述"]

RISK_ORDER = {"R-A": 0, "R-B": 1, "R-C": 2}

# 文件扩展名 → 载体形式
FORM_BY_EXT = {
    ".pdf": "电子文档", ".doc": "电子文档", ".docx": "电子文档",
    ".xls": "电子文档", ".xlsx": "电子文档", ".ppt": "电子文档",
    ".pptx": "电子文档", ".txt": "电子文档", ".md": "电子文档",
    ".csv": "电子文档", ".json": "电子文档", ".xml": "电子文档",
    ".jpg": "图片", ".jpeg": "图片", ".png": "图片", ".bmp": "图片",
    ".gif": "图片", ".webp": "图片", ".tif": "图片", ".tiff": "图片",
    ".heic": "图片",
    ".mp4": "录音录像", ".avi": "录音录像", ".mov": "录音录像",
    ".mkv": "录音录像", ".wmv": "录音录像", ".flv": "录音录像",
    ".mp3": "录音", ".wav": "录音", ".m4a": "录音", ".amr": "录音",
    ".aac": "录音", ".flac": "录音",
    ".zip": "压缩包", ".rar": "压缩包", ".7z": "压缩包",
}

# 文件名里的中文标记 → 载体形式覆盖（中文卷宗的命名习惯，信号很强）
NAME_FORM_MARKERS = [
    (("复印件", "副本", "复件", "抄件"), "复印件"),
    (("扫描件", "扫描", "影印"), "扫描件"),
    (("原件", "原本"), "原件"),
]

# 文件名里表示"这是复制品"的词 —— 用于决定重复件里留哪一份
COPY_MARKERS = ("副本", "复印件", "复件", "抄件", "扫描件", "扫描", "影印")

# 目录名 → 分类（律师整理卷宗的习惯：按要件建子目录）
DIR_CATEGORY_ALIASES = {
    "主体资格": "主体资格", "当事人主体": "主体资格", "主体": "主体资格",
    "主体身份": "主体资格",
    "法律关系": "法律关系", "合同": "法律关系", "合同关系": "法律关系",
    "往来": "法律关系",
    "履行行为": "履行行为", "履行": "履行行为", "交付": "履行行为",
    "付款": "履行行为", "履行证据": "履行行为",
    "损害结果": "损害结果", "损失": "损害结果", "赔偿": "损害结果",
    "因果关系": "因果关系", "因果": "因果关系",
    "程序性": "程序性", "程序": "程序性",
    "对方证据": "对方证据", "对方": "对方证据",
}

# 标签 → 法定证据种类（优先于扩展名推断）
# 标签名与 data/evidence_tags.csv 保持一致
KIND_BY_TAG = {
    # 书证 —— 主体资格
    "营业执照": "书证", "身份证件": "书证", "企业登记信息": "书证",
    "法定代表人身份证明": "书证", "授权委托书": "书证",
    "个体工商户登记": "书证", "合伙协议": "书证", "公司章程": "书证",
    "主体消灭证明": "书证", "股权代持证明": "书证",
    # 书证 —— 法律关系
    "采购合同": "书证", "建设工程合同": "书证", "租赁合同": "书证",
    "劳动合同": "书证", "服务合同": "书证", "借贷文件": "书证",
    "股权转让协议": "书证", "担保文件": "书证", "磋商与框架文件": "书证",
    "格式条款": "书证", "补充变更协议": "书证",
    # 书证 —— 履行行为
    "银行流水": "书证", "发票": "书证", "验收单据": "书证",
    "出入库单据": "书证", "物流签收": "书证", "工资支付凭证": "书证",
    "社保缴纳记录": "书证", "考勤记录": "书证", "对账与结算单": "书证",
    "催告函件": "书证", "占有使用记录": "书证", "加工承揽单据": "书证",
    "交付签收单": "书证",
    # 电子数据 —— 履行行为
    "微信聊天记录": "电子数据", "支付宝转账记录": "电子数据",
    "平台订单记录": "电子数据", "未标注截图": "电子数据",
    # 书证 —— 损害结果
    "损失清单": "书证", "评估报告": "书证", "审计报告": "书证",
    "维修费用凭证": "书证", "营业损失材料": "书证", "医疗损害材料": "书证",
    "损失计算依据": "书证", "专家咨询意见": "书证",
    "鉴定意见书": "鉴定意见",
    # 物证 / 视听资料 —— 因果关系
    "事故现场照片": "物证", "伤情影像": "物证",
    "监控视频": "视听资料", "无载体录音": "视听资料",
    # 书证 —— 因果关系
    "检测检验报告": "书证", "工程质量鉴定": "鉴定意见",
    "原因力鉴定": "鉴定意见", "行政认定材料": "书证",
    "第三方目击记录": "书证",
    # 书证 —— 程序性
    "立案受理材料": "书证", "送达凭证": "书证", "管辖与应诉材料": "书证",
    "仲裁与调解材料": "书证", "生效裁判文书": "书证", "时效中断材料": "书证",
    "鉴定程序材料": "书证", "保全措施材料": "书证", "程序性证据清单": "书证",
    # 对方证据
    "对方证据": "书证", "对方自认": "书证", "对方证据目录": "书证",
    "对方证人信息": "书证",
    # 待定
    "待定材料": "书证", "手写记录草稿": "书证", "外文未译材料": "书证",
    "未核对打印件": "书证", "批量扫描件": "书证", "无来源说明材料": "书证",
}

# 载体形式 → 原件要求（CSV 未覆盖时的兜底）
DEFAULT_ORIGINAL = {
    "原件": "是", "复印件": "否", "打印件": "条件", "电子文档": "条件",
    "扫描件": "条件", "图片": "条件", "录音": "是", "录音录像": "是",
    "导出文件": "条件", "截图": "条件", "压缩包": "不适用", "未知": "待确认",
}

# 风险规则：命中标签即追加风险
RISK_RULES = [
    ({"微信聊天记录", "支付宝转账记录", "平台订单记录", "未标注截图"},
     "R-A", "电子数据真实性须按七因素审查（《证据规定》第93条，待以 cn-law-corpus 核验）；"
           "截图不当然等于「直接来源于电子数据的打印件」（第15条）"),
    ({"监控视频", "无载体录音"},
     "R-B", "须提供原始载体（《证据规定》第15条，待以 cn-law-corpus 核验）；"
           "无原始载体的视听资料存疑，不能单独作为定案根据（第90条第4项）"),
    ({"鉴定意见书", "工程质量鉴定", "原因力鉴定"},
     "R-B", "须审查鉴定书七项内容并经质证（《证据规定》第34条、第36条，"
           "待以 cn-law-corpus 核验）"),
    ({"外文未译材料"},
     "R-B", "外文资料须附中文译本（《证据规定》第17条，待以 cn-law-corpus 核验）"),
    ({"未核对打印件"},
     "R-A", "无法与原件核对的复制件、复制品不能单独作为认定案件事实的根据"
           "（《证据规定》第90条第5项，待以 cn-law-corpus 核验）"),
    ({"批量扫描件"},
     "R-B", "整册扫描须核对完整性与缺页风险；不能与原件逐页核对的扫描件"
           "存在第90条第5项射程"),
    ({"无来源说明材料", "手写记录草稿"},
     "R-B", "自制说明与草稿的证明力有限，不宜单独作为定案根据"),
    ({"采购合同", "建设工程合同", "租赁合同", "劳动合同", "服务合同",
      "借贷文件", "股权转让协议", "担保文件", "补充变更协议"},
     "R-C", "私文书证真实性由主张方举证，签名盖章或捺印的可推定为真实"
           "（《证据规定》第92条，待以 cn-law-corpus 核验）"),
    ({"生效裁判文书", "仲裁与调解材料", "行政认定材料"},
     "R-C", "公文书证副本与正本具有相同证明力（《证据规定》第91条，"
           "待以 cn-law-corpus 核验）"),
]

# 摘要选句用的法律信号词
SIGNAL_WORDS = (
    "合同", "协议", "约定", "条款", "第", "条", "款", "项", "当事人", "双方",
    "甲方", "乙方", "原告", "被告", "因此", "根据", "依据", "约定", "金额",
    "价款", "货款", "支付", "履行", "违约", "赔偿", "确认", "证明", "异议",
    "签字", "盖章", "日期", "人民币", "元", "年", "月", "日", "申请", "答辩",
)


# ── 通用工具 ──────────────────────────────────────────────────────────────

def _now():
    return datetime.now().strftime("%Y-%m-%dT%H:%M:%S")


def _read_csv(path):
    """读 CSV（容忍 BOM、容忍列数不齐）。"""
    if not os.path.exists(path):
        return []
    with io.open(path, encoding="utf-8-sig", newline="") as fh:
        return list(csv.DictReader(fh))


def _write_csv(path, rows, fields):
    os.makedirs(os.path.dirname(os.path.abspath(path)) or ".", exist_ok=True)
    with io.open(path, "w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=fields)
        w.writeheader()
        for r in rows:
            w.writerow({k: r.get(k, "") for k in fields})


def _write_text(path, text):
    os.makedirs(os.path.dirname(os.path.abspath(path)) or ".", exist_ok=True)
    with io.open(path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(text)


def _sha256(path, chunk=1 << 20):
    h = hashlib.sha256()
    try:
        with open(path, "rb") as fh:
            while True:
                b = fh.read(chunk)
                if not b:
                    break
                h.update(b)
    except OSError:
        return ""
    return h.hexdigest()


def _decode_bytes(raw):
    """按常见中文编码解码，返回 (文本, 编码名)。"""
    for enc in ("utf-8-sig", "utf-8", "gb18030", "big5", "latin-1"):
        try:
            return raw.decode(enc), enc
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace"), "utf-8/replace"


def _norm(text):
    """归一化：全角转半角、压缩空白、去噪字符。"""
    if not text:
        return ""
    out = []
    for ch in text:
        code = ord(ch)
        if code == 0x3000:
            out.append(" ")
        elif 0xFF01 <= code <= 0xFF5E:
            out.append(chr(code - 0xFEE0))
        else:
            out.append(ch)
    return re.sub(r"\s+", " ", "".join(out))


def _keywords_of(text):
    """抽取中文/英文关键词（2–8 字片段），用于打标签。"""
    t = _norm(text)
    return set(re.findall(r"[一-鿿]{2,8}|[A-Za-z]{3,}", t))


# ── 文本抽取 ──────────────────────────────────────────────────────────────

def extract_text(path):
    """抽取文件文本。返回 (text, pages, note)。

    只抽文本，不做 OCR —— OCR 由宿主环境的 OCR 能力承担，
    结果经 `ocr-inbox` 回填。
    """
    ext = os.path.splitext(path)[1].lower()
    if ext in (".txt", ".md", ".csv", ".json", ".xml", ".log", ".html", ".htm"):
        try:
            with open(path, "rb") as fh:
                raw = fh.read()
            text, _ = _decode_bytes(raw)
        except OSError as e:
            return "", 0, f"读取失败：{e}"
        return text, 0, ""

    if ext == ".pdf":
        return _extract_pdf(path)
    if ext == ".docx":
        return _extract_docx(path)
    if ext in (".xlsx", ".xlsm"):
        return _extract_xlsx(path)
    if ext == ".zip":
        return _extract_zip(path)
    if ext in (".doc", ".xls", ".ppt", ".pptx"):
        return "", 0, "旧版 Office 格式，需先转换（office 技能可转）"
    if ext in FORM_BY_EXT and FORM_BY_EXT[ext] in ("图片", "录音", "录音录像"):
        return "", 0, "非文本介质，需 OCR 或转写"
    if ext in FORM_BY_EXT and FORM_BY_EXT[ext] == "压缩包":
        return "", 0, "压缩包，需先解压"
    try:
        with open(path, "rb") as fh:
            raw = fh.read()
        text, _ = _decode_bytes(raw)
        return text, 0, ""
    except OSError as e:
        return "", 0, f"读取失败：{e}"


def _extract_pdf(path):
    try:
        from pypdf import PdfReader
    except ImportError:
        return "", 0, "缺少 pypdf，无法解析 PDF"
    try:
        reader = PdfReader(path)
    except Exception as e:
        return "", 0, f"PDF 打开失败：{e}"
    pages, parts = 0, []
    for i, page in enumerate(reader.pages):
        try:
            t = page.extract_text() or ""
        except Exception:
            t = ""
        pages += 1
        if t.strip():
            parts.append(f"--- 第{i + 1}页 ---\n{t}")
    text = "\n".join(parts)
    note = ""
    if pages and len(_norm(text)) < 20 * pages:
        note = "文本层稀薄，很可能是扫描件，需 OCR"
    return text, pages, note


def _extract_docx(path):
    try:
        import docx
    except ImportError:
        return "", 0, "缺少 python-docx，无法解析 DOCX"
    try:
        d = docx.Document(path)
    except Exception as e:
        return "", 0, f"DOCX 打开失败：{e}"
    parts = []
    for p in d.paragraphs:
        if p.text.strip():
            parts.append(p.text)
    for t in d.tables:
        for row in t.rows:
            cells = [c.text.strip() for c in row.cells]
            if any(cells):
                parts.append(" | ".join(cells))
    return "\n".join(parts), 0, ""


def _extract_xlsx(path):
    try:
        import openpyxl
    except ImportError:
        return "", 0, "缺少 openpyxl，无法解析 XLSX"
    try:
        wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    except Exception as e:
        return "", 0, f"XLSX 打开失败：{e}"
    parts, pages = [], 0
    for ws in wb.worksheets:
        parts.append(f"--- 工作表：{ws.title} ---")
        for row in ws.iter_rows(values_only=True):
            vals = [str(v) for v in row if v is not None and str(v).strip()]
            if vals:
                parts.append(" | ".join(vals))
        pages += 1
    try:
        wb.close()
    except Exception:
        pass
    return "\n".join(parts), pages, ""


def _extract_zip(path):
    try:
        with zipfile.ZipFile(path) as zf:
            names = zf.namelist()
    except Exception as e:
        return "", 0, f"压缩包打开失败：{e}"
    listing = "\n".join(names)
    note = f"压缩包，含 {len(names)} 个条目；建议先解压后再跑 inventory"
    return listing, 0, note


# ── 摘要 · 标签 · 分类 ───────────────────────────────────────────────────

def make_summary(text, limit=220):
    """抽取式摘要：取信号词密度最高的段落。

    **不做生成式摘要** —— 证据材料的内容不能被改写或"概括"。
    """
    t = _norm(text)
    if not t:
        return ""
    paras = [p.strip() for p in re.split(r"[\r\n。；;]+", t) if len(p.strip()) >= 12]
    if not paras:
        return t[:limit]
    scored = []
    for p in paras[:80]:
        score = sum(1 for w in SIGNAL_WORDS if w in p)
        score -= max(0, (len(p) - 320)) // 120
        scored.append((score, len(p), p))
    scored.sort(key=lambda x: (-x[0], -min(x[1], 320)))
    picked, used = [], 0
    for _, _, p in scored:
        if used and used + len(p) > limit:
            continue
        picked.append(p)
        used += len(p)
        if used >= limit:
            break
    out = "；".join(picked)[:limit]
    return out + ("…" if len(out) >= limit else "")


def load_tag_dict():
    """标签词典：tag → {category, keywords}。"""
    d = {}
    for row in _read_csv(os.path.join(DATA, "evidence_tags.csv")):
        tag = (row.get("tag") or "").strip()
        if not tag:
            continue
        kws = [k.strip() for k in (row.get("keywords") or "").split(";") if k.strip()]
        d[tag] = {"category": (row.get("category") or "").strip(),
                  "keywords": kws}
    return d


def tag_text(text, filename, tag_dict):
    """给材料打标签：文件名优先，其次正文关键词。"""
    hay = _norm(text)
    name = _norm(filename)
    hits = {}
    for tag, spec in tag_dict.items():
        score = 0
        if _norm(tag) in name:
            score += 100
        for kw in spec["keywords"]:
            if not kw:
                continue
            k = _norm(kw)
            if not k:
                continue
            if k in name:
                score += 50
                continue
            n = hay.count(k)
            if n >= 2:
                # 正文命中要求两次以上：单次出现往往只是顺带提到
                # （损失明细表里写一句「委托代理合同」就会误挂「授权委托书」）
                score += min(n, 10)
        if score > 0:
            hits[tag] = score
    ranked = sorted(hits.items(), key=lambda kv: -kv[1])
    return [t for t, _ in ranked]


def category_of(tags, tag_dict):
    """按标签得分投票定分类；无把握则"待定"。"""
    votes = {}
    for t in tags:
        c = tag_dict.get(t, {}).get("category", "")
        if c in CATEGORIES and c != "待定":
            votes[c] = votes.get(c, 0) + 1
    if not votes:
        return "待定"
    best = max(votes.items(), key=lambda kv: kv[1])
    if best[1] < 1:
        return "待定"
    return best[0]


def _is_copy_name(name):
    """文件名里是否带"这是复制品"的标记。"""
    return any(m in name for m in COPY_MARKERS)


def _form_from_name(name, fallback):
    """文件名里的中文标记覆盖扩展名推断。"""
    for markers, form in NAME_FORM_MARKERS:
        if any(m in name for m in markers):
            return form
    return fallback


def _category_from_dir(rel_path):
    """从所在目录推断分类。律师通常按要件建子目录，这是很强的信号。"""
    parts = rel_path.split("/")[:-1]
    for p in reversed(parts):
        key = p.strip()
        if key in DIR_CATEGORY_ALIASES:
            return DIR_CATEGORY_ALIASES[key]
        for alias, cat in DIR_CATEGORY_ALIASES.items():
            if alias in key:
                return cat
    return ""


# ── inventory ─────────────────────────────────────────────────────────────

INVENTORY_FIELDS = [
    "编号", "材料名称", "相对路径", "文件类型", "载体形式", "页数", "文字量",
    "需OCR", "摘要", "标签", "分类", "重复项", "哈希", "文件大小", "修改时间",
    "解析说明",
]


def cmd_inventory(args):
    root = os.path.abspath(args.root)
    if not os.path.isdir(root):
        print(f"目录不存在：{root}", file=sys.stderr)
        return 2
    outdir = os.path.abspath(args.out)
    os.makedirs(outdir, exist_ok=True)
    textdir = os.path.join(outdir, "text")
    os.makedirs(textdir, exist_ok=True)

    tag_dict = load_tag_dict()
    if not tag_dict:
        print("⚠ 未读到标签词典 data/evidence_tags.csv —— 材料不会打标签，"
              "分类会退化为「待定」。", file=sys.stderr)
    entries, by_hash = [], {}
    skipped_dirs = {".git", "node_modules", "__pycache__", ".venv", "venv",
                    ".idea", ".vscode", "text"}

    for dp, dns, fns in os.walk(root):
        dns[:] = [d for d in dns if d not in skipped_dirs]
        for fn in sorted(fns):
            ap = os.path.join(dp, fn)
            rel = os.path.relpath(ap, root).replace("\\", "/")
            ext = os.path.splitext(fn)[1].lower()
            size = os.path.getsize(ap)
            mtime = datetime.fromtimestamp(os.path.getmtime(ap)).strftime("%Y-%m-%d")
            digest = _sha256(ap)
            text, pages, note = extract_text(ap)

            form = _form_from_name(fn, FORM_BY_EXT.get(ext, "未知"))
            needs_ocr = False
            if form in ("图片", "录音", "录音录像", "扫描件"):
                needs_ocr = True
            if form == "电子文档" and ext == ".pdf" and "扫描" in note:
                needs_ocr = True
            if needs_ocr and not text.strip():
                text = ""

            eid = f"E{len(entries) + 1:03d}"
            entry = {
                "id": eid,
                "path": rel,
                "abs_path": ap,
                "ext": ext,
                "size": size,
                "mtime": mtime,
                "sha256": digest,
                "form": form,
                "pages": pages,
                "text_chars": len(_norm(text)),
                "ocr_needed": needs_ocr,
                "text_file": "",
                "summary": make_summary(text),
                "tags": tag_text(text, fn, tag_dict),
                "category": "待定",
                "dup_of": "",
                "extract_note": note,
                "evidence_kind": "",
                "original_required": "",
                "citation": "",
                "risk": "",
                "risk_note": "",
                "suggestion": "",
            }
            if text.strip():
                entry["text_file"] = os.path.relpath(
                    os.path.join(textdir, f"{eid}.txt"), outdir).replace("\\", "/")
                _write_text(os.path.join(outdir, "text", f"{eid}.txt"), text)
            entry["category"] = category_of(entry["tags"], tag_dict)
            # 目录名是比标签更强的分类信号：标签定不下时用它兜底
            dir_cat = _category_from_dir(rel)
            if dir_cat and entry["category"] in ("待定", "对方证据"):
                if entry["category"] == "待定":
                    entry["category"] = dir_cat

            if digest and digest in by_hash:
                keeper = by_hash[digest]
                k_entry = next(e for e in entries if e["id"] == keeper)
                # 同一份材料出现多件时，保留更像"正本"的那一件
                if not _is_copy_name(fn) and _is_copy_name(k_entry["path"]):
                    entry["dup_of"] = keeper
                    k_entry["dup_of"] = eid
                    by_hash[digest] = eid
                else:
                    entry["dup_of"] = keeper
            elif digest:
                by_hash[digest] = eid

            entries.append(entry)

    index = {
        "generated_at": _now(),
        "root": root,
        "count": len(entries),
        "ocr_pending": sum(1 for e in entries if e["ocr_needed"]),
        "entries": entries,
    }
    _write_text(os.path.join(outdir, "evidence_index.json"),
                json.dumps(index, ensure_ascii=False, indent=2) + "\n")

    rows = []
    for e in entries:
        rows.append({
            "编号": e["id"], "材料名称": os.path.basename(e["path"]),
            "相对路径": e["path"], "文件类型": e["ext"], "载体形式": e["form"],
            "页数": e["pages"], "文字量": e["text_chars"],
            "需OCR": "是" if e["ocr_needed"] else "否",
            "摘要": e["summary"], "标签": ";".join(e["tags"]),
            "分类": e["category"], "重复项": e["dup_of"],
            "哈希": e["sha256"][:16], "文件大小": e["size"],
            "修改时间": e["mtime"], "解析说明": e["extract_note"],
        })
    _write_csv(os.path.join(outdir, "evidence_index.csv"), rows, INVENTORY_FIELDS)

    if args.json:
        print(json.dumps({"outdir": outdir, "count": len(entries),
                          "ocr_pending": index["ocr_pending"]},
                         ensure_ascii=False))
    else:
        print(f"✓ 索引已生成：{outdir}")
        print(f"  材料 {len(entries)} 件，待 OCR {index['ocr_pending']} 件，"
              f"重复 {sum(1 for e in entries if e['dup_of'])} 件")
        cats = {}
        for e in entries:
            cats[e["category"]] = cats.get(e["category"], 0) + 1
        for c in CATEGORIES:
            if cats.get(c):
                print(f"  {c}: {cats[c]}")
    return 0


# ── ocr-inbox ─────────────────────────────────────────────────────────────

def cmd_ocr_inbox(args):
    """回填 OCR 结果。

    输入 JSON：{"相对路径": "识别文本", ...}，路径与索引一致（可用后缀匹配）。
    """
    idx_path = os.path.abspath(args.index)
    if not os.path.exists(idx_path):
        print(f"索引不存在：{idx_path}", file=sys.stderr)
        return 2
    index = json.load(io.open(idx_path, encoding="utf-8"))
    outdir = os.path.dirname(idx_path)
    tag_dict = load_tag_dict()

    ocr = json.load(io.open(os.path.abspath(args.ocr), encoding="utf-8"))
    if not isinstance(ocr, dict):
        print("OCR 文件格式应为 {\"相对路径\": \"文本\"}", file=sys.stderr)
        return 2

    by_name = {}
    for e in index["entries"]:
        by_name.setdefault(e["path"], e)
        by_name.setdefault(os.path.basename(e["path"]), e)

    filled = 0
    for path, text in ocr.items():
        entry = by_name.get(path) or by_name.get(os.path.basename(path))
        if entry is None:
            continue
        text = text or ""
        entry["text_chars"] = len(_norm(text))
        if text.strip():
            entry["ocr_needed"] = False
            entry["extract_note"] = "OCR 文本已回填"
            tf = os.path.join(outdir, "text", f"{entry['id']}.txt")
            _write_text(tf, text)
            entry["text_file"] = os.path.relpath(tf, outdir).replace("\\", "/")
            entry["summary"] = make_summary(text)
            entry["tags"] = tag_text(text, os.path.basename(entry["path"]), tag_dict)
            entry["category"] = category_of(entry["tags"], tag_dict)
        filled += 1

    index["ocr_pending"] = sum(1 for e in index["entries"] if e["ocr_needed"])
    _write_text(idx_path, json.dumps(index, ensure_ascii=False, indent=2) + "\n")
    if args.json:
        print(json.dumps({
            "action": "ocr",
            "filled": filled,
            "pending": index["ocr_pending"],
            "index": idx_path,
        }, ensure_ascii=False, indent=2))
    else:
        print(f"✓ 已回填 {filled} 件；仍待 OCR {index['ocr_pending']} 件")
    return 0


# ── classify ──────────────────────────────────────────────────────────────

CLASSIFY_FIELDS = [
    "编号", "材料名称", "相对路径", "载体形式", "证据种类", "原件要求",
    "风险等级", "风险说明", "处理建议", "分类", "标签", "需OCR", "重复项",
]


def load_form_rules():
    rules = []
    for row in _read_csv(os.path.join(DATA, "evidence_forms.csv")):
        form = (row.get("form") or "").strip()
        if form:
            rules.append(row)
    return rules


def guess_kind(entry):
    for t in entry.get("tags", []):
        if t in KIND_BY_TAG:
            return KIND_BY_TAG[t]
    form = entry.get("form", "")
    if form in ("录音录像", "录音"):
        return "视听资料"
    if form in ("截图", "导出文件"):
        return "电子数据"
    if form == "图片":
        return "物证"
    if form in ("鉴定意见书",):
        return "鉴定意见"
    if form in ("证人书面证言",):
        return "证人证言"
    if form in ("勘验笔录",):
        return "勘验笔录"
    if form in ("笔录",):
        return "书证"
    return "书证"


def assess_risk(entry):
    """返回 (等级, 说明, 建议)。多规则命中取最高等级，说明合并。"""
    tags = set(entry.get("tags", []))
    level, notes, advs = "R-C", [], []

    for hit, lv, note in RISK_RULES:
        if tags & hit:
            if RISK_ORDER[lv] < RISK_ORDER[level]:
                level = lv
            notes.append(note)

    form = entry.get("form", "")
    ext = entry.get("ext", "")
    if form == "电子文档" and ext == ".pdf":
        notes.append("PDF 须确认是原件扫描件还是打印件；无法与原件核对的复制件"
                     "不能单独作为定案根据（《证据规定》第90条第5项，待以 cn-law-corpus 核验）")
        advs.append("核对原件并标注「与原件核对无误」")
        if RISK_ORDER["R-B"] < RISK_ORDER[level]:
            level = "R-B"
    if form == "图片" and entry.get("ocr_needed"):
        notes.append("图片未做文字提取，无法判断内容与真伪")
        advs.append("先做 OCR 或人工阅读再定性")
        if RISK_ORDER["R-B"] < RISK_ORDER[level]:
            level = "R-B"
    if entry.get("dup_of"):
        notes.append(f"与 {entry['dup_of']} 内容重复，提交时避免重复举证")
        advs.append(f"合并到 {entry['dup_of']}")
    if entry.get("category") == "待定":
        notes.append("分类待定：标签未命中，需人工判断该材料证明什么")
        advs.append("人工指定分类与证明对象")
        if RISK_ORDER["R-B"] < RISK_ORDER[level]:
            level = "R-B"

    return level, "；".join(notes), "；".join(advs)


def cmd_classify(args):
    idx_path = os.path.abspath(args.index)
    index = json.load(io.open(idx_path, encoding="utf-8"))
    outdir = os.path.abspath(args.out) if args.out else os.path.dirname(idx_path)
    rules = load_form_rules()
    rule_by_form = {}
    for r in rules:
        rule_by_form.setdefault((r.get("form") or "").strip(), r)

    rows = []
    for e in index["entries"]:
        e["evidence_kind"] = guess_kind(e)
        lv, note, adv = assess_risk(e)
        e["risk"], e["risk_note"], e["suggestion"] = lv, note, adv
        r = rule_by_form.get(e["form"], {})
        e["original_required"] = ((r.get("original_required") or "").strip()
                                 or DEFAULT_ORIGINAL.get(e["form"], "待确认"))
        e["citation"] = (r.get("citation") or "").strip()
        rows.append({
            "编号": e["id"], "材料名称": os.path.basename(e["path"]),
            "相对路径": e["path"], "载体形式": e["form"],
            "证据种类": e["evidence_kind"],
            "原件要求": e["original_required"], "风险等级": e["risk"],
            "风险说明": e["risk_note"], "处理建议": e["suggestion"],
            "分类": e["category"], "标签": ";".join(e["tags"]),
            "需OCR": "是" if e["ocr_needed"] else "否", "重复项": e["dup_of"],
        })

    _write_csv(os.path.join(outdir, "evidence_classified.csv"), rows, CLASSIFY_FIELDS)
    _write_text(os.path.join(outdir, "evidence_index.json"),
                json.dumps(index, ensure_ascii=False, indent=2) + "\n")
    counts = {}
    for e in index["entries"]:
        counts[e["risk"]] = counts.get(e["risk"], 0) + 1
    if args.json:
        print(json.dumps({
            "action": "classify",
            "count": len(rows),
            "risk": counts,
            "csv": os.path.join(outdir, "evidence_classified.csv"),
            "index": os.path.join(outdir, "evidence_index.json"),
        }, ensure_ascii=False, indent=2))
    else:
        print(f"✓ 已定性 {len(rows)} 件 → {os.path.join(outdir, 'evidence_classified.csv')}")
        for lv in ("R-A", "R-B", "R-C"):
            if counts.get(lv):
                print(f"  风险 {lv}: {counts[lv]}")
    return 0


# ── map（要件-证据-缺口）─────────────────────────────────────────────────

GAP_FIELDS = ["要件", "待证事实", "举证责任方", "已有证据编号", "证据名称",
              "覆盖度", "状态", "缺口", "补强建议", "期限"]


def cmd_map(args):
    idx_path = os.path.abspath(args.index)
    index = json.load(io.open(idx_path, encoding="utf-8"))
    outdir = os.path.abspath(args.out) if args.out else os.path.dirname(idx_path)

    elements = _read_csv(args.elements)
    if not elements:
        print(f"要件表为空或读不到：{args.elements}", file=sys.stderr)
        return 2

    entries = index["entries"]
    rows = []
    for el in elements:
        fact = (el.get("待证事实") or el.get("fact") or "").strip()
        name = (el.get("要件") or el.get("element") or "").strip()
        party = (el.get("举证责任方") or el.get("party") or "").strip()
        want_tags = [t.strip() for t in
                     (el.get("match_tags") or el.get("匹配标签") or "").split(";")
                     if t.strip()]
        fact_norm = _norm(fact)

        matched = []
        for e in entries:
            entry_name = _norm(os.path.basename(e["path"]))
            tags_hit = set(want_tags) & set(e.get("tags", []))
            name_hit = [x for x in want_tags if _norm(x) and _norm(x) in entry_name]
            if want_tags:
                if tags_hit or name_hit:
                    matched.append(e)
            else:
                # 没给匹配标签时，用待证事实的字面命中（摘要或文件名）
                if fact_norm and (fact_norm in _norm(e.get("summary", ""))
                                  or fact_norm[:8] in entry_name):
                    matched.append(e)

        ids = ";".join(m["id"] for m in matched)
        names = "；".join(os.path.basename(m["path"]) for m in matched)
        if not matched:
            cover, status, gap = "无", "缺失", "尚无对应证据"
            advice = "补充能证明该待证事实的证据，或评估对方是否承担该事实的举证责任"
        elif len(matched) == 1:
            cover, status = "部分", "待确认"
            gap = "仅一份证据，建议补强或安排原件核对"
            advice = "核对原件，确认形式要件与证明力"
        else:
            cover, status = "较强", "已覆盖"
            gap = ""
            advice = "核对各份证据之间能否形成证据链"

        rows.append({
            "要件": name, "待证事实": fact, "举证责任方": party,
            "已有证据编号": ids, "证据名称": names, "覆盖度": cover,
            "状态": status, "缺口": gap, "补强建议": advice,
            "期限": (el.get("期限") or el.get("deadline") or ""),
        })

    _write_csv(os.path.join(outdir, "evidence_gap.csv"), rows, GAP_FIELDS)
    miss = sum(1 for r in rows if r["状态"] == "缺失")
    if args.json:
        print(json.dumps({
            "action": "map",
            "elements": len(rows),
            "missing": miss,
            "csv": os.path.join(outdir, "evidence_gap.csv"),
        }, ensure_ascii=False, indent=2))
    else:
        print(f"✓ 要件-证据-缺口表已生成：{os.path.join(outdir, 'evidence_gap.csv')}")
        print(f"  要件 {len(rows)} 项，缺证 {miss} 项")
        if miss:
            print("  ⚠ 未处置缺口 > 0，不得宣称举证完成")
    return 0


# ── build（成果生成）──────────────────────────────────────────────────────

MANIFEST_FIELDS = ["序号", "证据名称", "证据来源", "证明对象", "证据页码",
                   "原件/复印件", "备注"]
CATALOG_FIELDS = ["编号", "名称", "来源", "形成时间", "载体形式", "证据种类",
                   "证明对象", "风险等级", "三性初判", "证明力", "风险点", "待办"]

# 分类 → 证明对象的**草拟**表述（最终表述由律师定稿）
RELATION_HINT = {
    "主体资格": "当事人主体资格",
    "法律关系": "双方法律关系成立",
    "履行行为": "义务履行事实",
    "损害结果": "损失范围与数额",
    "因果关系": "行为与结果之间的因果关系",
    "程序性": "诉讼程序事实",
    "对方证据": "对方主张的事实",
    "待定": "（证明对象待填）",
}


def _display_name(path):
    """证据名称用去掉扩展名的文件名 —— 清单上不写「.txt」。"""
    return os.path.splitext(os.path.basename(path))[0]


def _md_table(headers, rows):
    out = ["| " + " | ".join(headers) + " |",
           "|" + "|".join("---" for _ in headers) + "|"]
    for r in rows:
        out.append("| " + " | ".join(str(x).replace("|", "｜") for x in r) + " |")
    return "\n".join(out)


def cmd_build(args):
    """生成三层成果：提交法院 / 交付客户 / 内部工作底稿。

    **分层是硬要求**：提交法院与交付客户的文件里不得出现内部标记
    （风险等级、证明力评语、待办、缺口、工具提示）。内部工作底稿可以，
    因为它根本不出门。混流的代价是把自己对证据的评价交给对方看。
    """
    idx_path = os.path.abspath(args.index)
    index = json.load(io.open(idx_path, encoding="utf-8"))
    outdir = os.path.abspath(args.out)
    court_dir = os.path.join(outdir, "提交法院")
    client_dir = os.path.join(outdir, "交付客户")
    internal_dir = os.path.join(outdir, "内部工作底稿")
    for d in (court_dir, client_dir, internal_dir):
        os.makedirs(d, exist_ok=True)

    entries = [e for e in index["entries"] if not e.get("dup_of")]
    entries.sort(key=lambda e: (CATEGORIES.index(e.get("category", "待定"))
                                 if e.get("category") in CATEGORIES else 99, e["path"]))

    case = args.case or "（案号待填）"
    party = args.party or "（举证人待填）"
    today = args.date or datetime.now().strftime("%Y-%m-%d")

    # ── 编号与页码 ──
    manifest, catalog = [], []
    page = 1
    for i2, e in enumerate(entries, 1):
        pages = e.get("pages") or 1
        span = f"{page}-{page + pages - 1}" if pages > 1 else str(page)
        page += pages
        eid = e["id"]
        disp = _display_name(e["path"])
        src = ("原告提供" if "原告" in party else
               "被告提供" if "被告" in party else "________")
        obj = RELATION_HINT.get(e.get("category", ""), "")
        orig = ("原件" if e.get("original_required") == "是" else
                "复印件" if e.get("original_required") == "否" else "")
        manifest.append({
            "序号": i2, "证据名称": disp, "证据来源": src,
            "证明对象": obj, "证据页码": span, "原件/复印件": orig,
            "备注": "",
        })
        catalog.append({
            "编号": eid, "名称": disp, "来源": src, "形成时间": e.get("mtime", ""),
            "载体形式": e.get("form", ""), "证据种类": e.get("evidence_kind", ""),
            "证明对象": obj,
            "三性初判": ("待质证" if e.get("risk") in ("R-A", "R-B") else "形式完备"),
            "证明力": ("较强" if e.get("risk") == "R-C" else "待评估"),
            "风险点": e.get("risk_note", ""), "待办": e.get("suggestion", ""),
            "风险等级": e.get("risk", ""),
        })

    # ══ 第一层：提交法院 ══
    _write_csv(os.path.join(court_dir, "证据清单.csv"), manifest, MANIFEST_FIELDS)
    md = [
        "# 证据清单", "",
        f"案号：{case}", "",
        f"举证人：{party}", "",
        f"举证日期：{today}", "",
        _md_table(["序号", "证据名称", "证据来源", "证明对象", "证据页码",
                   "原件/复印件", "备注"],
                  [[m["序号"], m["证据名称"], m["证据来源"], m["证明对象"],
                    m["证据页码"], m["原件/复印件"], m["备注"]] for m in manifest]),
        "",
        f"举证人（签名/盖章）：{party}", "",
        "委托诉讼代理人（签名）：____________", "",
        "律师事务所（盖章）：____________", "",
    ]
    _write_text(os.path.join(court_dir, "证据清单.md"), "\n".join(md))

    total_pages = page - 1
    cover = [
        "# 证据材料（一）", "",
        f"案号：{case}", "",
        f"原告：{args.plaintiff or '____________'}",
        f"被告：{args.defendant or '____________'}", "",
        f"证据总页数：共 {total_pages} 页", "",
        f"提交人：{party}", "",
        f"提交日期：{today}", "",
    ]
    _write_text(os.path.join(court_dir, "证据册封面.md"), "\n".join(cover))

    toc = [
        "# 证据材料目录", "", f"案号：{case}", "",
        _md_table(["证据编号", "证据名称", "页码"],
                  [[m["序号"], m["证据名称"], m["证据页码"]] for m in manifest]),
        "",
        f"合计 {len(manifest)} 份证据，共 {total_pages} 页。",
    ]
    _write_text(os.path.join(court_dir, "证据册目录.md"), "\n".join(toc))

    # 质证意见：空白结构，不含任何内部提示语
    qz = [
        "# 质证意见", "",
        f"案号：{case}", "",
        f"质证人：{party}", "",
        "对对方提交的证据，逐项质证如下：", "",
        _md_table(["序号", "证据名称", "真实性", "合法性", "关联性及证明力", "对证明目的的意见"],
                  [["", "", "", "", "", ""] for _ in range(6)]),
        "",
        "质证人（签名/盖章）：____________", "",
        "委托诉讼代理人（签名）：____________", "",
        "律师事务所（盖章）：____________", "",
    ]
    _write_text(os.path.join(court_dir, "质证意见.md"), "\n".join(qz))

    # ══ 第二层：交付客户 ══
    # 缺口表可能由 map 生成在三处任一位置，按约定顺序找
    gap_candidates = [
        os.path.join(internal_dir, "要件证据缺口表.csv"),
        os.path.join(outdir, "evidence_gap.csv"),
        os.path.join(os.path.dirname(idx_path), "evidence_gap.csv"),
    ]
    gap_rows = []
    for gp in gap_candidates:
        if os.path.exists(gp):
            gap_rows = _read_csv(gp)
            if gap_rows:
                break
    if gap_rows:
        lines = [
            "# 补充材料清单", "",
            "关于您与____之间的____纠纷案件，为查明事实，现需您提供下列材料。",
            "",
            "请于收到本清单之日起 7 日内提供。确实无法提供的，请在「备注」栏说明情况。",
            "",
            _md_table(["序号", "材料名称", "份数", "原件/复印件", "是否必需", "备注"],
                      [[i3 + 1, g.get("要件", ""), "", "", "", ""]
                       for i3, g in enumerate(gap_rows)]),
            "",
            "联系人：____    电话：____",
            "",
            "【律师事务所名称】",
            "    年  月  日",
        ]
        _write_text(os.path.join(client_dir, "补充材料清单.md"), "\n".join(lines))

    # ══ 第三层：内部工作底稿 ══
    _write_csv(os.path.join(internal_dir, "证据目录.csv"), catalog, CATALOG_FIELDS)

    proof_rows = []
    for c, m, e in zip(catalog, manifest, entries):
        proof_rows.append({
            "编号": c["编号"], "证据名称": c["名称"],
            "分类": e.get("category", ""), "风险等级": e.get("risk", ""),
            "草拟证明对象": m["证明对象"], "最终证明对象": "",
            "原件核对情况": "", "核对人": "", "备注": "",
        })
    _write_csv(os.path.join(internal_dir, "证明对象定稿表.csv"), proof_rows,
               ["编号", "证据名称", "分类", "风险等级", "草拟证明对象",
                "最终证明对象", "原件核对情况", "核对人", "备注"])

    custody = [{
        "编号": c["编号"], "证据名称": c["名称"], "原件持有人": "",
        "原件形式": "", "借出日期": "", "预计归还": "", "签收人": "",
        "归还日期": "", "备注": "",
    } for c in catalog]
    _write_csv(os.path.join(internal_dir, "原件保管台账.csv"), custody,
               ["编号", "证据名称", "原件持有人", "原件形式", "借出日期",
                "预计归还", "签收人", "归还日期", "备注"])

    if gap_rows:
        _write_csv(os.path.join(internal_dir, "要件证据缺口表.csv"), gap_rows,
                   GAP_FIELDS)

    generated = []
    for _dp, _dns, fns in os.walk(outdir):
        for fn in sorted(fns):
            generated.append(os.path.relpath(os.path.join(_dp, fn), outdir).replace("\\", "/"))
    if args.json:
        print(json.dumps({
            "action": "build",
            "outdir": outdir,
            "evidenceCount": len(manifest),
            "pages": total_pages,
            "files": generated,
        }, ensure_ascii=False, indent=2))
    else:
        print(f"✓ 成果已生成 → {outdir}")
        print(f"  提交法院/   证据清单.csv 证据清单.md 证据册封面.md 证据册目录.md 质证意见.md")
        if gap_rows:
            print(f"  交付客户/   补充材料清单.md")
        print(f"  内部工作底稿/ 证据目录.csv 证明对象定稿表.csv 原件保管台账.csv"
              + (" 要件证据缺口表.csv" if gap_rows else ""))
        print(f"  证据 {len(manifest)} 份，共 {total_pages} 页")
    return 0


# ── check（交付前校验）───────────────────────────────────────────────────

# 对外交付物里**不得出现**的内部标记。混流等于把自己对证据的评价交给对方看。
# 注意：「证明力」本身是法定质证用语（关联性及证明力），不在此列。
INTERNAL_MARKERS = [
    "R-A", "R-B", "R-C",              # 风险等级标签
    "风险等级", "风险点", "三性初判",   # 内部评估字段
    "待办", "缺口", "补强建议",         # 内部工作项
    "需OCR", "待 OCR", "待核验",        # 处理状态与核验状态
    "草拟", "分类待定", "内部工作底稿",
    "本工具", "由工具", "工具生成", "自动生成",
]


def _parse_pages(span):
    span = (span or "").strip()
    m = re.match(r"^(\d+)\s*-\s*(\d+)$", span)
    if m:
        return int(m.group(1)), int(m.group(2))
    if span.isdigit():
        return int(span), int(span)
    return None


def cmd_check(args):
    idx_path = os.path.abspath(args.index)
    index = json.load(io.open(idx_path, encoding="utf-8"))
    manifest = _read_csv(args.manifest)
    problems, warns = [], []

    index_ids = {e["id"] for e in index["entries"]}
    manifest_names = [m.get("证据名称", "") for m in manifest]

    if not manifest:
        problems.append("证据清单为空")

    # 页码连续性
    seen_ranges, prev_end = [], 0
    for i, m in enumerate(manifest, 1):
        span = m.get("证据页码", "")
        r = _parse_pages(span)
        if r is None:
            problems.append(f"第 {i} 条「{m.get('证据名称')}」页码格式非法：{span!r}")
            continue
        lo, hi = r
        if lo != prev_end + 1:
            problems.append(f"第 {i} 条「{m.get('证据名称')}」页码不连续："
                            f"上一条止于第 {prev_end} 页，本条应为第 {prev_end + 1} 页起，"
                            f"实为第 {lo} 页起")
        prev_end = hi
        seen_ranges.append((lo, hi))

    # 清单与索引一致性
    index_names = {_display_name(e["path"]) for e in index["entries"]}
    for m in manifest:
        if m.get("证据名称") not in index_names:
            warns.append(f"清单中的「{m.get('证据名称')}」在索引里找不到对应材料")

    # 必备字段
    for i, m in enumerate(manifest, 1):
        for field in ("证据名称", "证据来源", "证明对象"):
            if not (m.get(field) or "").strip():
                problems.append(f"第 {i} 条缺「{field}」")
        if "待填" in (m.get("证明对象") or ""):
            warns.append(f"第 {i} 条「{m.get('证据名称')}」证明对象仍是待填占位")

    # 索引侧
    for e in index["entries"]:
        if e.get("ocr_needed"):
            warns.append(f"{e['id']} 仍待 OCR（{e['path']}）")
        if e.get("dup_of") and e["id"] > e["dup_of"]:
            warns.append(f"{e['id']} 与 {e['dup_of']} 内容重复，提交前合并")
        if e.get("category") == "待定":
            warns.append(f"{e['id']} 分类待定（{e['path']}）")
        if e.get("risk") == "R-A":
            warns.append(f"{e['id']} 高风险：{e.get('risk_note', '')[:60]}")

    # 对外交付物的内部标记泄漏扫描
    external_dirs = list(getattr(args, "external", []) or [])
    if not external_dirs:
        # 没显式指定时，按成果目录的约定布局自动推断：
        #   清单在 提交法院/ 内 → 扫 提交法院/ 与同级的 交付客户/
        #   清单在成果目录根 → 扫 提交法院/ 与 交付客户/
        base = os.path.dirname(os.path.abspath(args.manifest))
        if os.path.basename(base) in ("提交法院", "交付客户"):
            external_dirs.append(base)
            base = os.path.dirname(base)
        for cand in ("提交法院", "交付客户"):
            p2 = os.path.join(base, cand)
            if os.path.isdir(p2) and p2 not in external_dirs:
                external_dirs.append(p2)
    for d in external_dirs:
        d = os.path.abspath(d)
        if not os.path.isdir(d):
            problems.append(f"对外目录不存在：{d}")
            continue
        for dp, dns, fns in os.walk(d):
            for fn in sorted(fns):
                fp = os.path.join(dp, fn)
                try:
                    body = io.open(fp, encoding="utf-8").read()
                except (OSError, UnicodeDecodeError):
                    continue
                for mk in INTERNAL_MARKERS:
                    if mk in body:
                        n = body.count(mk)
                        problems.append(
                            f"对外文件「{os.path.relpath(fp, d)}」出现内部标记"
                            f"「{mk}」×{n} —— 内部评价不得出现在提交法院/交付客户的文件里")

    if args.json:
        print(json.dumps({
            "action": "check",
            "ok": not problems,
            "problems": problems,
            "warnings": warns,
            "manifestCount": len(manifest),
            "indexCount": len(index["entries"]),
        }, ensure_ascii=False, indent=2))
        return 1 if problems else 0
    if problems:
        print("✗ 交付前校验不通过：")
        for p in problems:
            print(f"   · {p}")
    if warns:
        print(f"⚠ {len(warns)} 项提示：")
        for w in warns[:40]:
            print(f"   · {w}")
        if len(warns) > 40:
            print(f"   · …另有 {len(warns) - 40} 项")
    if not problems:
        print("✓ 校验通过（清单与材料一一对应、页码连续、必备字段齐全）")
    print(f"  统计：清单 {len(manifest)} 条 · 索引 {len(index['entries'])} 件")
    return 1 if problems else 0


# ── CLI ───────────────────────────────────────────────────────────────────

def main(argv=None):
    p = argparse.ArgumentParser(prog="evidence_tools",
                                description="证据整理工具（cn-law-evidence）")
    p.add_argument("--json", action="store_true", help="以 JSON 输出")
    sub = p.add_subparsers(dest="cmd", required=True)

    sp = sub.add_parser("inventory", help="扫描资料包 → 解析 → 摘要 → 标签 → 分类 → 索引")
    sp.add_argument("--root", required=True, help="资料包根目录")
    sp.add_argument("--out", required=True, help="输出目录")
    sp.set_defaults(fn=cmd_inventory)

    sp = sub.add_parser("ocr-inbox", help="回填 OCR 结果")
    sp.add_argument("--index", required=True)
    sp.add_argument("--ocr", required=True, help='JSON：{"相对路径": "文本"}')
    sp.set_defaults(fn=cmd_ocr_inbox)

    sp = sub.add_parser("classify", help="定性：证据种类、原件要求、风险")
    sp.add_argument("--index", required=True)
    sp.add_argument("--out")
    sp.set_defaults(fn=cmd_classify)

    sp = sub.add_parser("map", help="要件 → 待证事实 → 证据 → 缺口")
    sp.add_argument("--index", required=True)
    sp.add_argument("--elements", required=True, help="要件表 CSV")
    sp.add_argument("--out")
    sp.set_defaults(fn=cmd_map)

    sp = sub.add_parser("build", help="生成证据清单/目录/封面/质证意见")
    sp.add_argument("--index", required=True)
    sp.add_argument("--out", required=True)
    sp.add_argument("--case", help="案号")
    sp.add_argument("--party", help="举证人，如「原告 XX 公司」")
    sp.add_argument("--plaintiff")
    sp.add_argument("--defendant")
    sp.add_argument("--date")
    sp.set_defaults(fn=cmd_build)

    sp = sub.add_parser("check", help="交付前校验")
    sp.add_argument("--index", required=True)
    sp.add_argument("--manifest", required=True, help="证据清单 CSV")
    sp.add_argument("--external", action="append", default=[],
                    help="对外交付物目录，可重复；扫描内部标记泄漏")
    sp.set_defaults(fn=cmd_check)

    args = p.parse_args(argv)
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
