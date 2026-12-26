"""条号 / 标题归一化。

跨源去重的关键：必须把下列写法识别为同一条文。

    「第二十三条」 「第23条」 「23条」 「第二十三条之一」
    「第二十三条之一（2024修订）」 「23.」 「第二十三条的之一」

同时提供标题归一化，用于跨源文档匹配。
"""

from __future__ import annotations

import re
import unicodedata
from typing import NamedTuple

# ── 中文数字 ────────────────────────────────────────────────────────────

_CN_DIGITS = {
    "零": 0, "〇": 0, "○": 0, "一": 1, "壹": 1, "二": 2, "两": 2, "贰": 2,
    "三": 3, "叁": 3, "四": 4, "肆": 4, "五": 5, "伍": 5, "六": 6, "陆": 6,
    "七": 7, "柒": 7, "八": 8, "捌": 8, "九": 9, "玖": 9,
}
_CN_UNITS = {"十": 10, "拾": 10, "百": 100, "佰": 100, "千": 1000, "仟": 1000}
_CN_BIG = {"万": 10_000, "亿": 100_000_000}

_FULLWIDTH_OFFSET = 0xFEE0


def to_halfwidth(s: str) -> str:
    """全角 → 半角（数字、字母、标点）。"""
    out = []
    for ch in s:
        code = ord(ch)
        if code == 0x3000:                       # 全角空格
            out.append(" ")
        elif 0xFF01 <= code <= 0xFF5E:
            out.append(chr(code - _FULLWIDTH_OFFSET))
        else:
            out.append(ch)
    return "".join(out)


def cn_num_to_int(s: str) -> int | None:
    """中文数字 → 阿拉伯数字。支持「一百零八」「十」「二十三」「两千零一」。

    失败返回 None（调用方必须显式处理，不得静默兜底为 0）。
    """
    if not s:
        return None
    if re.fullmatch(r"\d+", s):
        return int(s)

    total = 0        # 已结算的大单位部分
    section = 0      # 当前小节
    number = 0       # 当前数字
    seen = False

    for ch in s:
        if ch in _CN_DIGITS:
            number = _CN_DIGITS[ch]
            seen = True
        elif ch in _CN_UNITS:
            unit = _CN_UNITS[ch]
            seen = True
            if unit == 10:
                # 「十」单独出现 = 10；「二十三」= 20 + 3
                section += (number if number else 1) * unit
            else:
                section += (number if number else 1) * unit
            number = 0
        elif ch in _CN_BIG:
            seen = True
            section += number
            if section == 0:
                section = 1
            total += section * _CN_BIG[ch]
            section = 0
            number = 0
        else:
            return None

    if not seen:
        return None
    result = total + section + number
    return result if result > 0 else None


class ArticleRef(NamedTuple):
    """条号解析结果。

    art_no     规范化条号整数；解析失败为 -1
    art_no_sub 子条后缀（「之一」「之二」…）或 None
    art_label  规范显示名，如「第二十三条之一」
    annotation 原文括注（如「2024修订」）；不是条号的一部分，单独保留
    """

    art_no: int
    art_no_sub: str | None
    art_label: str
    annotation: str | None = None


# ── 条号解析 ────────────────────────────────────────────────────────────

# 匹配「第X条」「第X条之一」「X条」等；允许中间有空白与全角括号备注
_ART_PATTERNS = [
    # 第 二十三条 之一（2024修订）
    re.compile(r"^第\s*([0-9零〇○一二三四五六七八九十百千万亿壹贰叁肆伍陆柒捌玖拾佰仟两]+)\s*条"
               r"(?:\s*之\s*([一二三四五六七八九十]+))?\s*(?:[（(][^）)]*[）)])?\s*\.?$"),
    # 二十三条（无「第」）
    re.compile(r"^([0-9零〇○一二三四五六七八九十百千万亿壹贰叁肆伍陆柒捌玖拾佰仟两]+)\s*条"
               r"(?:\s*之\s*([一二三四五六七八九十]+))?\s*(?:[（(][^）)]*[）)])?\s*\.?$"),
    # 23  （纯数字，含「之X」）
    re.compile(r"^([0-9]+)\s*(?:\.\s*)?(?:之\s*([一二三四五六七八九十]+))?$"),
]

# 「第二十三条的之一」这类异形
_RE_DE = re.compile(r"之\s*([一二三四五六七八九十]+)")

_ARABIC_SUB = {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6,
               "七": 7, "八": 8, "九": 9, "十": 10}


def parse_article_full(raw: str) -> ArticleRef:
    """解析条号，完整返回（含括注）。

    「第二十三条之一（2024修订）」→ art_no=23, sub='之一', label='第二十三条之一',
    annotation='2024修订'。
    """
    if raw is None:
        return ArticleRef(-1, None, "")

    s = to_halfwidth(str(raw)).strip()
    # 只剥掉「成对包裹整个字符串」的最外层括号；
    # 不能用尾部 strip —— 那会把 "第二十三条之一(2024修订)" 的右括号吃掉。
    while len(s) >= 2 and s[0] in "([{" and s[-1] in ")]}":
        s = s[1:-1].strip()
    s = s.replace("　", " ").strip()
    if not s:
        return ArticleRef(-1, None, "")

    # 抽取括注（形如 (2024修订)），它属于版本信息，不属于条号
    annotation = None
    m_ann = re.search(r"[（(]([^（()）]*)[）)]", s)
    if m_ann:
        annotation = m_ann.group(1).strip() or None
        s = (s[: m_ann.start()] + s[m_ann.end():]).strip()

    for pat in _ART_PATTERNS:
        m = pat.match(s)
        if not m:
            continue
        num_str = m.group(1)
        sub_str = m.group(2)

        art_no = cn_num_to_int(num_str)
        if art_no is None or art_no <= 0:
            continue

        art_no_sub = None
        if sub_str:
            sub_val = cn_num_to_int(sub_str)
            if sub_val and 1 <= sub_val <= 99:
                art_no_sub = f"之{_num_to_cn_ordinal(sub_val)}"

        label = f"第{_int_to_cn(art_no)}条" + (art_no_sub or "")
        return ArticleRef(art_no, art_no_sub, label, annotation)

    # 「二十三条的之一」异形
    m = _RE_DE.search(s)
    if m:
        base = _RE_DE.sub("", s)
        base = base.replace("的", "").replace("条", "").strip()
        base = re.sub(r"^第", "", base).strip()
        art_no = cn_num_to_int(base)
        sub_val = cn_num_to_int(m.group(1))
        if art_no and sub_val and 1 <= sub_val <= 99:
            sub = f"之{_num_to_cn_ordinal(sub_val)}"
            return ArticleRef(art_no, sub, f"第{_int_to_cn(art_no)}条{sub}", annotation)

    # 解析失败：保留原文，不丢数据
    return ArticleRef(-1, None, s, annotation)


def parse_article_no(raw: str) -> tuple[int, str | None, str]:
    """解析条号（精简版）。

    返回 (art_no, art_no_sub, art_label)：
      art_no    规范化条号整数；解析失败为 -1
      art_no_sub 子条后缀（「之一」/「之二」…）或 None
      art_label 规范显示名，如「第二十三条之一」

    解析失败时 art_label 保留原始字符串，不丢数据。
    """
    ref = parse_article_full(raw)
    return ref.art_no, ref.art_no_sub, ref.art_label


def _num_to_cn_ordinal(n: int) -> str:
    """1→一, 2→二, 10→十, 11→十一, 20→二十…"""
    digits = "零一二三四五六七八九"
    if n < 10:
        return digits[n]
    if n < 20:
        return "十" + (digits[n % 10] if n % 10 else "")
    tens, ones = divmod(n, 10)
    return digits[tens] + "十" + (digits[ones] if ones else "")


def _int_to_cn(n: int) -> str:
    """23→二十三, 108→一百零八, 1260→一千二百六十。"""
    if n == 0:
        return "零"
    digits = "零一二三四五六七八九"
    if n < 10:
        return digits[n]
    if n < 20:
        return "十" + (digits[n % 10] if n % 10 else "")
    if n < 100:
        tens, ones = divmod(n, 10)
        return digits[tens] + "十" + (digits[ones] if ones else "")
    if n < 1000:
        hundreds, rest = divmod(n, 100)
        if rest == 0:
            return digits[hundreds] + "百"
        if rest < 10:
            return digits[hundreds] + "百零" + digits[rest]
        return digits[hundreds] + "百" + _int_to_cn(rest)
    thousands, rest = divmod(n, 1000)
    if rest == 0:
        return _int_to_cn(thousands) + "千"
    if rest < 100:
        return _int_to_cn(thousands) + "千零" + _int_to_cn(rest)
    return _int_to_cn(thousands) + "千" + _int_to_cn(rest)


# ── 标题归一化 ──────────────────────────────────────────────────────────

_TITLE_NOISE = re.compile(
    r"[\s　·・\-—–_、,，.。;；:：!！?？'\"“”‘’()（）\[\]【】<>《》〈〉]+"
)


def normalize_title(title: str) -> str:
    """标题归一化：全角→半角、去书名号、去空白与标点、小写化（拉丁字母）。

    用于跨源文档匹配：「《中华人民共和国合同法》」与「中华人民共和国合同法」应等价。
    """
    if not title:
        return ""
    s = unicodedata.normalize("NFKC", str(title))
    s = to_halfwidth(s)
    s = s.replace("《", "").replace("》", "")
    s = _TITLE_NOISE.sub("", s)
    return s.strip().lower()


def title_key(title: str, doc_number: str | None = None) -> str:
    """跨源文档匹配键。

    有发文字号时优先用发文字号（更稳定），否则用归一化标题。
    例：「中华人民共和国主席令第九号」与「劳动合同法」——
    后者无发文字号，走标题路径。
    """
    if doc_number:
        num = re.sub(r"[\s　\-—–_]+", "", to_halfwidth(doc_number))
        if num:
            return "no:" + num.lower()
    return "ti:" + normalize_title(title)


def sha256_text(text: str) -> str:
    import hashlib
    if text is None:
        text = ""
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def sha256_file(path: str, chunk: int = 1 << 20) -> str:
    import hashlib
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        while True:
            b = fh.read(chunk)
            if not b:
                break
            h.update(b)
    return h.hexdigest()


if __name__ == "__main__":  # 轻量自检
    cases = [
        "第二十三条", "第23条", "23条", "第二十三条之一", "第二十三条之一（2024修订）",
        "23.", "第二十三条的之一", "第一百零八条", "一千二百六十条", "第十条",
        "第二条之二", "十", "abc",
    ]
    for c in cases:
        n, sub, label = parse_article_no(c)
        print(f"{c!r:28} -> no={n:<5} sub={sub!s:<6} label={label}")
