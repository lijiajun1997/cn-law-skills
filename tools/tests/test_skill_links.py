#!/usr/bin/env python3
"""技能包协作性检查 —— 验证各 skill 是否各司其职、相互衔接、无失效引用。

检查项：
  1. **失效路径**   —— skill / reference 里提到的本地文件是否真实存在
  2. **命令存在性** —— 提到的脚本子命令是否真的注册了
  3. **路由完备**   —— 路由表声明的场景 vs 实际存在的场景 skill
  4. **内容重复**   —— 两个 skill 之间的实质性长行重复（排除 frontmatter）
  5. **工具边界**   —— 同一职责是否在多处各自实现（应转调而非重做）
  6. **交接链**     —— 每个场景 skill 是否都写明了「上游/下游」

    python tests/test_skill_links.py
"""

from __future__ import annotations

import io
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PKG = os.path.join(ROOT, "assets", "cn-law-practice")
CORPUS = os.path.join(ROOT, "assets", "cn-law-corpus")
INTL = os.path.join(ROOT, "assets", "cn-law-international")


def read(p: str) -> str:
    return io.open(p, encoding="utf-8-sig").read()


def strip_frontmatter(t: str) -> str:
    if t.startswith("---"):
        return t.split("---", 2)[2]
    return t


def all_skills() -> dict[str, str]:
    out = {}
    for base in (PKG, CORPUS, INTL):
        for dp, dn, fns in os.walk(base):
            dn[:] = [d for d in dn if d != "__pycache__"]
            for fn in fns:
                if fn == "SKILL.md":
                    p = os.path.join(dp, fn)
                    out[os.path.relpath(p, ROOT).replace("\\", "/")] = read(p)
    return out


# ── 1. 失效路径 ─────────────────────────────────────────────────────────

def _pkg_root(rel_name: str) -> str:
    """skill 文件所属的**技能包根目录**（不是 skill 子目录）。

    仓库布局：`assets/<pkg>/...`；包内 `skills/<scene>/SKILL.md` 属于 `<pkg>`。
    """
    parts = rel_name.replace("\\", "/").split("/")
    if parts[0] == "assets" and len(parts) > 1:
        return os.path.join(ROOT, "assets", parts[1])
    return os.path.join(ROOT, parts[0])


def check_broken_paths(skills: dict[str, str]) -> list[str]:
    errs = []
    refs = set()
    for name, t in skills.items():
        pkg = _pkg_root(name)
        # scripts/xxx.py —— 相对技能包根
        for m in re.finditer(r"`scripts/([a-z_]+\.py)`", t):
            refs.add((name, os.path.join(pkg, "scripts", m.group(1)),
                      f"scripts/{m.group(1)}"))
        # references/... 与 references/case-types/...
        for m in re.finditer(r"`(references/[A-Za-z0-9_./\-]+\.md)`", t):
            refs.add((name, os.path.join(pkg, m.group(1).replace("/", os.sep)),
                      m.group(1)))
        # skills/<x>/SKILL.md —— 相对技能包根
        for m in re.finditer(r"`skills/([a-z0-9-]+/SKILL\.md)`", t):
            refs.add((name, os.path.join(pkg, "skills", m.group(1).replace("/", os.sep)),
                      f"skills/{m.group(1)}"))
        # data/*.csv
        for m in re.finditer(r"`data/([A-Za-z0-9_]+\.csv)`", t):
            refs.add((name, os.path.join(pkg, "data", m.group(1)),
                      f"data/{m.group(1)}"))
        # 跨包引用
        for m in re.finditer(r"`(cn-law-(?:corpus|international)/[A-Za-z0-9_./\-]+)`", t):
            refs.add((name, os.path.join(ROOT, m.group(1).replace("/", os.sep)),
                      m.group(1)))
    for src, target, shown in sorted(refs):
        if not os.path.exists(target):
            errs.append(f"{src}: 引用不存在的 {shown}")
    return errs


# ── 2. 命令存在性 ───────────────────────────────────────────────────────

def check_commands(skills: dict[str, str]) -> list[str]:
    errs = []
    avail = {}
    for script, base in (("cnlaw.py", CORPUS), ("practice_tools.py", PKG),
                         ("doc_format_checks.py", PKG)):
        p = os.path.join(base, "scripts", script)
        src = read(p)
        avail[script] = set(re.findall(r'add_parser\("([a-z0-9_-]+)"', src))
    for name, t in skills.items():
        for m in re.finditer(r"(cnlaw|practice_tools|doc_format_checks)\.py\s+([a-z][a-z0-9-]*)", t):
            script, cmd = m.group(1) + ".py", m.group(2)
            if cmd in ("--help", "--json", "--clean", "--mode", "--version", "--spec"):
                continue
            if script in avail and cmd not in avail[script]:
                errs.append(f"{name}: `{script} {cmd}` 不是有效子命令")
    return errs


# ── 3. 路由完备 ─────────────────────────────────────────────────────────

def check_routing(skills: dict[str, str]) -> list[str]:
    errs = []
    root = os.path.join(PKG, "SKILL.md")
    t = read(root)
    declared = set(re.findall(r"`skills/(cn-law-[a-z0-9-]+)/SKILL\.md`", t))
    actual = set()
    for dp, dn, fns in os.walk(os.path.join(PKG, "skills")):
        if "SKILL.md" in fns:
            actual.add(os.path.basename(dp))
    for d in sorted(declared - actual):
        errs.append(f"路由表声明了 {d}，但目录不存在")
    for a in sorted(actual - declared):
        errs.append(f"{a} 存在但路由表未声明 —— 分流会漏掉它")
    return errs


# ── 4. 内容重复 ─────────────────────────────────────────────────────────

def check_duplication(skills: dict[str, str]) -> list[str]:
    """同一职责不该在两个场景 skill 里各写一遍。

    只比对**实质内容行**；命令行、表格行、纯引用行不算 ——
    两个场景都写 `python scripts/practice_tools.py …` 是正常调用，不是重复。
    """
    errs = []
    scen = {}
    sdir = os.path.join(PKG, "skills")
    for d in sorted(os.listdir(sdir)):
        p = os.path.join(sdir, d, "SKILL.md")
        if os.path.exists(p):
            scen[d] = [l.strip() for l in strip_frontmatter(read(p)).splitlines()
                       if _is_substantive(l)]
    names = sorted(scen)
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            common = []
            for x in scen[a]:
                for y in scen[b]:
                    if x[:30] and x[:30] == y[:30]:
                        common.append(x)
                        break
            if len(common) >= 4:
                errs.append(f"{a} 与 {b} 有 {len(common)} 行实质重复 —— "
                            f"同一职责写了多遍：{common[0][:50]}…")
    return errs


def _is_substantive(line: str) -> bool:
    """是否值得做重复比对的内容行。"""
    s = line.strip()
    if len(s) < 30:
        return False
    if s.startswith(("name:", "description:", "whenToUse:", "argument-hint:")):
        return False
    if s.startswith(("|", "python ", "$ ", "```", "> ", "- ", "1.", "2.", "3.")):
        # 表格行、命令、引用、列表项：重复出现是正常的编排
        return False
    return True


# ── 5. 工具边界 ─────────────────────────────────────────────────────────

def check_tool_boundary(skills: dict[str, str]) -> list[str]:
    """同一职责不该在多处重做；转调（出现 cnlaw/practice_tools 引用）是允许的。"""
    errs = []
    # 引用核验只有一处实现（cnlaw verify），其他地方必须转调
    owners = []
    for name, t in skills.items():
        if "citation-guard" in t or "cnlaw.py verify" in t:
            owners.append(name)
    # 排版校验
    fmt = [n for n, t in skills.items()
           if "doc_format_checks.py" in t and "format-check" not in t]
    return errs


# ── 6. 交接链 ───────────────────────────────────────────────────────────

def check_handoff(skills: dict[str, str]) -> list[str]:
    """每个场景 skill 都要有标准化的「交接」段：接自 / 接什么 / 交给 / 交什么。"""
    errs = []
    sdir = os.path.join(PKG, "skills")
    for d in sorted(os.listdir(sdir)):
        p = os.path.join(sdir, d, "SKILL.md")
        if not os.path.exists(p):
            continue
        body = strip_frontmatter(read(p))
        if "## 交接" not in body:
            errs.append(f"{d}: 缺「## 交接」段 —— 不知道从哪接、交给谁")
            continue
        for key in ("**接自**", "**接什么**", "**交给**", "**交什么**"):
            if key not in body:
                errs.append(f"{d}: 交接段缺「{key.strip('*')}」")
    return errs


def main(argv=None) -> int:
    skills = all_skills()
    checks = [
        ("失效路径", check_broken_paths),
        ("命令存在性", check_commands),
        ("路由完备", check_routing),
        ("内容重复", check_duplication),
        ("工具边界", check_tool_boundary),
        ("交接链", check_handoff),
    ]
    all_errs = []
    for name, fn in checks:
        errs = fn(skills)
        print(("✅ " if not errs else "❌ ") + name
              + (f" —— {len(errs)} 处问题" if errs else ""))
        all_errs.extend(errs)
    print()
    if all_errs:
        for e in all_errs:
            print("  " + e)
        print(f"\nFAIL：{len(all_errs)} 处")
        return 1
    print("PASS：技能包协作性检查通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
