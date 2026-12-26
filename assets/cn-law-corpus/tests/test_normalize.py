"""cn-law-corpus 单元测试。零第三方依赖，可直接 python tests/test_normalize.py 运行。"""

from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))

from normalize import (  # noqa: E402
    cn_num_to_int,
    normalize_title,
    parse_article_full,
    parse_article_no,
    title_key,
    to_halfwidth,
)

FAILED = []


def check(name, got, want):
    if got != want:
        FAILED.append(f"{name}: got {got!r}, want {want!r}")


# ── 中文数字 ────────────────────────────────────────────────────────────
for s, want in [
    ("一", 1), ("十", 10), ("十一", 11), ("二十", 20), ("二十三", 23),
    ("一百", 100), ("一百零八", 108), ("三百二十", 320), ("一千", 1000),
    ("一千二百六十", 1260), ("二十", 20), ("九", 9),
]:
    check(f"cn_num({s})", cn_num_to_int(s), want)

check("cn_num(garbage)", cn_num_to_int("abc"), None)
check("cn_num(empty)", cn_num_to_int(""), None)
check("cn_num('零')", cn_num_to_int("零"), None)   # 条号不会为 0

# ── 条号解析 ────────────────────────────────────────────────────────────
# 同一条文的多种写法必须归一到同一 (no, sub)
EQUIV = [
    ("第二十三条", "第23条", "23条", "23", "第二十三条"),
    ("第二十三条之一", "第23条之一", "23条之一", "二十三条之一"),
    ("第二条之二", "第2条之二", "2条之二"),
]
for group in EQUIV:
    base_raw = group[0]
    base = parse_article_no(base_raw)
    for alt in group[1:]:
        other = parse_article_no(alt)
        check(f"equiv {base_raw}~{alt}", other[:2], base[:2])

check("art(第二十三条)", parse_article_no("第二十三条")[:2], (23, None))
check("art label", parse_article_no("第23条")[2], "第二十三条")
check("art label sub", parse_article_no("第二十三条之一")[2], "第二十三条之一")
check("art(annotation)", parse_article_no("第二十三条之一（2024修订）")[:2], (23, "之一"))
# 括注是版本信息，不属于条号 —— 必须单独保留，不能混进 art_label
_ref_ann = parse_article_full("第二十三条之一（2024修订）")
check("art(annotation field)", _ref_ann.annotation, "2024修订")
check("art(annotation not in label)", _ref_ann.art_label, "第二十三条之一")
check("art(annotation not in no)", _ref_ann.art_no, 23)
check("art(的之一)", parse_article_no("第二十三条的之一")[:2], (23, "之一"))
check("art(dot)", parse_article_no("23.")[0], 23)
check("art(108)", parse_article_no("第一百零八条")[0], 108)
check("art(1260)", parse_article_no("第一千二百六十条")[0], 1260)
check("art(bad)", parse_article_no("abc")[0], -1)
check("art(empty)", parse_article_no("")[0], -1)
check("art(None)", parse_article_no(None)[0], -1)
# 解析失败必须保留原文，不能丢数据
check("art(bad keeps raw)", parse_article_no("abc")[2], "abc")

# ── 全半角 ──────────────────────────────────────────────────────────────
check("halfwidth", to_halfwidth("１２３（）"), "123()")

# ── 标题归一 ────────────────────────────────────────────────────────────
check("norm title", normalize_title("《中华人民共和国合同法》"),
      "中华人民共和国合同法")
check("norm title ws", normalize_title(" 中华 人民共和国 合同法 "),
      "中华人民共和国合同法")
check("norm title fullwidth", normalize_title("中华人民共和国民法典　"),
      "中华人民共和国民法典")
check("norm title empty", normalize_title(""), "")

# 跨源匹配键：有发文字号优先用发文字号
check("title_key no", title_key("劳动合同法", "中华人民共和国主席令第九号"),
      "no:中华人民共和国主席令第九号")
check("title_key ti", title_key("劳动合同法", None), "ti:劳动合同法")

# ── 结果 ────────────────────────────────────────────────────────────────
if FAILED:
    print(f"FAILED {len(FAILED)}:")
    for f in FAILED:
        print("  -", f)
    sys.exit(1)
print("OK: all normalize tests passed")
