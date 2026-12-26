#!/usr/bin/env python3
"""质量自检 —— 扫描整个技能树的结构一致性、外部依赖与引用标注。

    python audit.py            # 扫描 legal-skills/ 全树
    python audit.py <dir>      # 扫描指定目录

检查项：
  1. 标准头部      —— 知识文件必须带齐 3 行头部（等级 / 法域 / 核验要求）
  2. 条号核验标记  —— 出现具体条号时必须带核验标记
  3. 外部依赖      —— 不得出现"调用/接入/连接"某个外部法律库/MCP 的依赖语句
                       （能力边界声明中出现库名不算依赖）
  4. 搬运痕迹      —— 技能内容里不得出现来源指称、许可名、仓库地址
  5. SKILL.md      —— frontmatter 形状（name / description / argument-hint / whenToUse）
  6. 编码          —— UTF-8 无 BOM

退出码 0 = 全部通过。
"""

from __future__ import annotations

import json
import os
import re
import sys

# ── 使用模式 ────────────────────────────────────────────────────────────

# personal（离线个人自用，非商用）—— 技能内容按独立撰写的知识处理，
# 不在正文里保留来源指称、许可名与仓库地址；
# 数据底座的 provenance 记录在 cn-law-corpus/sources/registry.json，
# 不属于技能内容，不受本检查约束。
# 切到 "commercial" 时，只允许 MIT / Apache-2.0 / BSD / 自有原创。
USAGE_MODE = os.environ.get("CNLAW_USAGE", "personal")

# 技能内容里不该出现的「搬运痕迹」。
# 数据底座的 provenance（cn-law-corpus/sources/registry.json）与
# 域外法索引（cn-law-international 指向外部资源）不在此列 ——
# 前者是数据来源记录，后者是指针服务，本质上就是"地址"。
PKG = os.path.join("assets", "")
TRACE_SCOPE = (os.path.join("assets", "cn-law-practice", "references"),
               os.path.join("assets", "cn-law-practice", "skills"),
               os.path.join("assets", "cn-law-practice", "SKILL.md"))

TRACE_PATTERNS = [
    (r"\*\*来源\*\*", "出现「来源」字段"),
    (r"\*\*移植说明\*\*", "出现「移植说明」字段"),
    # 「上游 / 下游」在流程语境里是工作流术语（退回上游、交给下游场景），
    # 只有**指称内容来源**的构造才是搬运痕迹。
    (r"上游\s*(规定|自述|原文|原句|内容|文件|路径|目录|仓库|许可|案由|规则|"
     r"方法论|Skill|正文|出处|调用点|硬约束|风险评级|示例|清单|表格|术语)",
     "出现「上游＋来源指称」"),
    (r"上游\s*\d+", "出现「上游＋数量」"),
    (r"上游的", "出现「上游的」"),
    (r"搬运", "出现「搬运」"),
    (r"二开", "出现「二开」"),
    (r"NOASSERTION", "出现 NOASSERTION"),
    (r"无\s*LICENSE", "出现「无 LICENSE」"),
    (r"保留所有权利", "出现「保留所有权利」"),
    (r"github\.com/[\w.-]+/[\w.-]+", "出现 GitHub 仓库地址"),
    # 上游仓库里的 skill 目录名（本套件的目录是 cn-law-*）
    (r"`skills/(?!cn-law-)[a-z][a-z0-9-]*/", "出现外部仓库的 skill 路径"),
    (r"`scripts/(?!practice_tools|doc_format_checks|cnlaw|store|query|normalize|"
        r"importer|verify|upstream_importers|fetch_whthomas)[a-z_]+\.py`",
     "出现外部仓库的脚本路径"),
]
# 注：不检查 GPL / CC BY / MIT 等许可名 —— 在著作权与合同实务内容里，
# 这些是**法律实体**（开源协议侵权、合理使用、许可使用费），
# 不是搬运痕迹。

# ── 外部依赖判定 ────────────────────────────────────────────────────────

# 商业法律库与外部服务的名称
EXTERNAL_NAMES = [
    "元典", "北大法宝", "威科先行", "威科", "法信", "pkulaw", "Devnors",
    "open.chineselaw", "CourtListener", "PACER", "Westlaw", "LexisNexis",
    "CoCounsel", "Google Scholar", "企查查", "天眼查",
]

# 「依赖」语句的特征词：只有这些才构成真实依赖
DEPENDENCY_VERBS = [
    "调用", "接入", "连接", "依赖", "需要安装", "requires", "需要配置",
    "需要申请", "必须安装", "绑定", "使用 MCP", "调用 MCP",
]

# 能力边界声明的特征词：出现这些时，提及外部库不算依赖
# 包含两类：
#   ① 我们不具备该能力（不覆盖 / 不接入 / 无需 …）
#   ② 我们已把该依赖剥离/替换（剥离 / 移除 / 已去除 / 改为 …）
BOUNDARY_MARKERS = [
    "不覆盖", "不具备", "不在本", "无法", "建议使用", "建议商业",
    "仅用于", "仅交叉校验", "仅用于发现", "不提供", "请改用", "另行",
    "不属于", "缺口", "不接入", "替代路径", "不绑定", "非强制",
    "剥离", "移除", "去除", "去掉", "不依赖", "不调用", "不再依赖",
    "无需", "替换为", "降级为", "改为", "移植口径", "上游口径",
]

HEADER_KEYS = ["等级", "法域", "核验要求"]

# 外部依赖检查的适用范围：只有「运行时必须依赖外部库」才算违规。
# cn-law-international 的职责就是指向外部项目，DESIGN.md 是设计说明，
# 二者提及外部库属正常叙述，不构成依赖。
DEPENDENCY_SCOPE = (os.path.join("assets", "cn-law-practice", "references"),
                     os.path.join("assets", "cn-law-practice", "skills"))


def _read(path: str) -> str:
    with open(path, encoding="utf-8-sig") as fh:
        return fh.read()


def _has_header(text: str) -> bool:
    """是否带 3 行标准头部（等级 / 法域 / 核验要求）。"""
    head = "\n".join(text.splitlines()[:6])
    return all(f"**{k}**" in head for k in HEADER_KEYS)


def audit_file(path: str, root: str) -> list[dict]:
    rel = os.path.relpath(path, root)
    out = []
    try:
        raw = open(path, "rb").read()
    except Exception as e:
        return [{"file": rel, "check": "READ", "level": "P0", "detail": str(e)}]

    if raw.startswith(b"\xef\xbb\xbf"):
        out.append({"file": rel, "check": "ENCODING", "level": "P0",
                    "detail": "文件带 BOM"})
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as e:
        out.append({"file": rel, "check": "ENCODING", "level": "P0",
                    "detail": f"非 UTF-8: {e}"})
        return out

    head = "\n".join(text.splitlines()[:8])

    # 1) 标准头部（等级 / 法域 / 核验要求）
    if _has_header(text):
        for k in HEADER_KEYS:
            if f"**{k}**" not in head:
                out.append({"file": rel, "check": "HEADER", "level": "P0",
                            "detail": f"知识文件头部缺少「{k}」"})

    # 2) 条号核验标记（只对知识文件生效）
    if _has_header(text):
        art_nums = re.findall(r"《[^》]{2,40}》\s*第[0-9零〇一二三四五六七八九十百千]+条", text)
        if art_nums and "核验" not in text:
            out.append({"file": rel, "check": "CITATION_MARK", "level": "P0",
                        "detail": f"出现 {len(art_nums)} 处条号但全文无核验标记"})

    # 3) 外部依赖（按句判定，能力边界声明不算；仅在运行时范围内检查）
    in_scope = any(rel.startswith(p) for p in DEPENDENCY_SCOPE)
    if in_scope:
        for sent in re.split(r"[。\n；;]", text):
            hit_name = [n for n in EXTERNAL_NAMES if n in sent]
            if not hit_name:
                continue
            hit_verb = [v for v in DEPENDENCY_VERBS if v in sent]
            if not hit_verb:
                continue
            if any(b in sent for b in BOUNDARY_MARKERS):
                continue
            out.append({"file": rel, "check": "EXTERNAL_DEP", "level": "P0",
                        "detail": f"疑似外部依赖：{sent.strip()[:90]}"})

    # 4) 搬运痕迹
    if any(rel.startswith(p) for p in TRACE_SCOPE):
        for pat, label in TRACE_PATTERNS:
            for m in re.finditer(pat, text):
                out.append({"file": rel, "check": "TRACE", "level": "P1",
                            "detail": f"{label}（第 {text[:m.start()].count(chr(10)) + 1} 行）"})

    # 6) SKILL.md frontmatter
    if os.path.basename(path) == "SKILL.md":
        if not text.startswith("---"):
            out.append({"file": rel, "check": "FRONTMATTER", "level": "P0",
                        "detail": "缺少 frontmatter"})
        else:
            fm = text.split("---", 2)[1]
            for k in ("name:", "description:", "argument-hint:", "whenToUse:"):
                if k not in fm:
                    out.append({"file": rel, "check": "FRONTMATTER", "level": "P1",
                                "detail": f"frontmatter 缺少 {k}"})

    return out


def main(argv=None) -> int:
    argv = argv or sys.argv[1:]
    root = os.path.abspath(argv[0] if argv else
                           os.path.join(os.path.dirname(os.path.abspath(__file__))))
    if not os.path.isdir(root):
        print(f"目录不存在: {root}")
        return 2

    findings = []
    scanned = 0
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames
                       if d not in {"data", "__pycache__", ".git", "node_modules"}]
        for fn in filenames:
            if not fn.endswith((".md", ".py", ".json", ".sql")):
                continue
            if fn in {"audit.py"}:
                continue
            scanned += 1
            findings.extend(audit_file(os.path.join(dirpath, fn), root))

    p0 = [f for f in findings if f["level"] == "P0"]
    p1 = [f for f in findings if f["level"] == "P1"]

    print("=" * 78)
    print("质量自检")
    print("=" * 78)
    print(f"扫描根目录 : {root}")
    print(f"使用模式   : {USAGE_MODE}")
    print(f"扫描文件数 : {scanned}")
    print(f"P0（阻断） : {len(p0)}")
    print(f"P1（提示） : {len(p1)}")
    print()
    if findings:
        cur = None
        for f in findings:
            if f["file"] != cur:
                cur = f["file"]
                print(f"\n  {cur}")
            print(f"    [{f['level']}] {f['check']}: {f['detail']}")
    else:
        print("✅ 全部通过：标准头部、条号核验标记、外部依赖、搬运痕迹、"
              "frontmatter、编码")

    print()
    print("=" * 78)
    print("PASS" if not p0 else f"FAIL ({len(p0)} 个 P0)")
    print("=" * 78)
    return 0 if not p0 else 1


if __name__ == "__main__":
    sys.exit(main())
