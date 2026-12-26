#!/usr/bin/env python3
"""生成插件市场（dsh-plugin-market）条目。

市场索引的 `plugins[]` 每条形如：

```json
{
  "name": "cn-law-skills",
  "title": "中国法技能包",
  "description": {"en": "…", "zh": "…"},
  "icon": "https://cdn.jsdelivr.net/npm/cn-law-skills@1.0.0/icon.svg",
  "author": "OWNER",
  "homepage": "https://github.com/lijiajun1997/cn-law-skills",
  "repository": {"url": "https://github.com/lijiajun1997/cn-law-skills"},
  "metadata": {
    "category": "tools",
    "keywords": ["dsh-plugin", "skills", "legal", "china-law", "…"],
    "labels": ["fs-read", "shell"],
    "sortKeys": {"downloads": 0, "stars": 0, "added": <unix ts>}
  },
  "versions": [{
    "version": "1.0.0",
    "publishTimestamp": <unix ts>,
    "source": {"type": "npm"},
    "engines": {"dsh": ">=0.3.0-rc.3"}
  }]
}
```

用法：
    python tools/build-market-entry.py --owner OWNER [--author NAME] [--output entry.json]

不指定 --output 时只打印。
"""

from __future__ import annotations

import argparse
import io
import json
import os
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PKG = os.path.join(ROOT, "package.json")

CATEGORY = "tools"
KEYWORDS = [
    "dsh-plugin", "cordis-plugin", "deepseek-harness", "skills",
    "legal", "law", "china-law", "律师", "法条", "法律检索",
    "合同审查", "民事诉讼", "法律文书", "legal-research",
]
LABELS = ["fs-read", "shell"]


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="生成插件市场条目")
    ap.add_argument("--owner", required=True, help="GitHub 用户名/组织名")
    ap.add_argument("--author", default=None, help="作者显示名（默认取 owner）")
    ap.add_argument("--version", default=None, help="版本（默认取 package.json）")
    ap.add_argument("--timestamp", type=int, default=None, help="added / publishTimestamp")
    ap.add_argument("--output", help="输出文件（默认打印到 stdout）")
    args = ap.parse_args(argv)

    pkg = json.load(io.open(PKG, encoding="utf-8"))
    version = args.version or pkg["version"]
    owner = args.owner
    author = args.author or owner
    ts = args.timestamp or int(time.time())

    locale = {}
    for loc in ("en", "zh"):
        path = os.path.join(ROOT, "locale", f"{loc}.json")
        data = json.load(io.open(path, encoding="utf-8"))
        locale[loc] = data["meta"]

    entry = {
        "name": pkg["name"],
        "title": locale["zh"]["title"],
        "description": {
            "en": locale["en"]["description"],
            "zh": locale["zh"]["description"],
        },
        "icon": f"https://cdn.jsdelivr.net/npm/{pkg['name']}@{version}/icon.svg",
        "author": author,
        "homepage": f"https://github.com/{owner}/{pkg['name']}",
        "repository": {"url": f"https://github.com/{owner}/{pkg['name']}"},
        "metadata": {
            "category": CATEGORY,
            "keywords": KEYWORDS,
            "labels": LABELS,
            "sortKeys": {"downloads": 0, "stars": 0, "added": ts},
        },
        "versions": [{
            "version": version,
            "publishTimestamp": ts,
            "source": {"type": "npm"},
            "engines": {"dsh": pkg["engines"]["dsh"]},
        }],
    }

    text = json.dumps(entry, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        io.open(args.output, "w", encoding="utf-8", newline="\n").write(text)
        print(f"✅ 已写入 {args.output}")
    else:
        print(text, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
