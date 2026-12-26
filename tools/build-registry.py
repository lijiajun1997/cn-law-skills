#!/usr/bin/env python3
"""从各 SKILL.md 生成 assets/registry.json。

**为什么要有这个文件**：运行时的技能 provider 不做 YAML 解析 ——
一方面 `yaml` 依赖在本地链接安装（pnpm link）时解析不到，
另一方面把目录元数据放在清单里，列举技能时不必读磁盘。

frontmatter 解析只在这里（构建期）做，用一个够用的最小实现：
  key: value            → 标量
  key: >                → 折叠标量，后续缩进行用空格连接
  key: |                → 保留标量，后续缩行进用换行连接
本套件的 SKILL.md 只用这三种写法。

用法：python tools/build-registry.py [--check]
  --check  只校验现有 registry.json 与 SKILL.md 一致，不写文件
"""

from __future__ import annotations

import io
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
REGISTRY = os.path.join(ASSETS, "registry.json")

FM = re.compile(r"^---\r?\n(.*?)\r?\n---(?:\r?\n|$)", re.S)


def parse_frontmatter(raw: str) -> dict:
    m = FM.match(raw)
    if not m:
        raise ValueError("no YAML frontmatter")
    lines = m.group(1).split("\n")
    out: dict[str, str] = {}
    i = 0
    while i < len(lines):
        line = lines[i]
        i += 1
        if not line.strip() or line.startswith("#"):
            continue
        km = re.match(r"^([A-Za-z0-9_-]+):[ \t]*(.*)$", line)
        if not km:
            continue
        key, val = km.group(1), km.group(2).strip()
        if val in (">", "|", ">-", "|-"):
            # 折叠/保留块：吃后续缩进行
            block: list[str] = []
            while i < len(lines):
                nxt = lines[i]
                if nxt.strip() and not nxt.startswith((" ", "\t")):
                    break
                block.append(nxt.strip())
                i += 1
            out[key] = (" ".join(x for x in block if x) if val.startswith(">")
                        else "\n".join(x for x in block if x))
        elif val.startswith(("\"", "'")) and len(val) >= 2 and val[-1] == val[0]:
            out[key] = val[1:-1]
        else:
            out[key] = val
    return out


def collect() -> list[dict]:
    """扫描三个包下的所有 SKILL.md，生成清单条目。"""
    entries: list[dict] = []
    for pkg in ("cn-law-corpus", "cn-law-practice", "cn-law-international"):
        pkg_dir = os.path.join(ASSETS, pkg)
        for dp, dn, fns in os.walk(pkg_dir):
            dn[:] = [d for d in dn if d not in {"__pycache__", "data", "scripts",
                                                "references", "case-types"}]
            for fn in sorted(fns):
                if fn != "SKILL.md":
                    continue
                path = os.path.join(dp, fn)
                raw = io.open(path, encoding="utf-8-sig").read()
                meta = parse_frontmatter(raw)
                name = meta.get("name")
                desc = meta.get("description")
                if not name:
                    raise SystemExit(f"{path}: frontmatter 缺 name")
                if not desc:
                    raise SystemExit(f"{path}: frontmatter 缺 description")
                rel = os.path.relpath(path, ASSETS).replace("\\", "/")
                entries.append({
                    "name": name,
                    "description": " ".join(desc.split()),
                    "argumentHint": meta.get("argument-hint", ""),
                    "whenToUse": " ".join(meta.get("whenToUse", "").split()),
                    "locator": rel,
                    "resourceBase": pkg,
                })
    # 排序：包级技能在前，场景技能按名
    entries.sort(key=lambda e: (e["resourceBase"], e["name"]))
    return entries


def main(argv=None) -> int:
    argv = argv or sys.argv[1:]
    check = "--check" in argv
    entries = collect()
    if not entries:
        print("没有找到任何 SKILL.md", file=sys.stderr)
        return 1

    if check:
        current = json.load(io.open(REGISTRY, encoding="utf-8"))
        want = {"$comment": current.get("$comment", ""), "skills": entries}
        if current.get("skills") != entries:
            print("registry.json 与 SKILL.md 不一致 —— 跑 "
                  "`python tools/build-registry.py` 重新生成", file=sys.stderr)
            for a, b in zip(current.get("skills", []), entries):
                if a != b:
                    print(f"  差异: {a.get('name')} vs {b.get('name')}", file=sys.stderr)
                    break
            return 1
        print(f"✅ registry.json 与 {len(entries)} 个 SKILL.md 一致")
        return 0

    out = {
        "$comment": ("技能清单。locator 相对 assets/；resourceBase 是技能正文里相对路径的"
                     "解析根（技能所属的包目录），因此 references/… / scripts/… / "
                     "skills/… 原样可用。由 tools/build-registry.py 从 SKILL.md 生成。"),
        "skills": entries,
    }
    io.open(REGISTRY, "w", encoding="utf-8", newline="\n").write(
        json.dumps(out, ensure_ascii=False, indent=2) + "\n")
    print(f"✅ 已生成 registry.json（{len(entries)} 个技能）")
    for e in entries:
        print(f"   {e['name']:24} {e['description'][:58]}…")
    return 0


if __name__ == "__main__":
    sys.exit(main())
