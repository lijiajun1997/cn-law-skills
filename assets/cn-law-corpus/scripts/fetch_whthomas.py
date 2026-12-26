#!/usr/bin/env python3
"""从 whthomas/china-laws 按需下载 Markdown 法规（raw.githubusercontent）。

只走 GitHub 的 raw 接口 —— GitHub 自身允许仓库内容访问，
不触碰 flk.npc.gov.cn 的 robots 限制。

    python fetch_whthomas.py --out DIR --cats 司法解释,行政法规,部门规章,法律,宪法
    python fetch_whthomas.py --out DIR --list paths.txt --limit 500
"""

from __future__ import annotations

import argparse
import concurrent.futures as cf
import os
import sys
import time
import urllib.error
import urllib.request

RAW = "https://raw.githubusercontent.com/whthomas/china-laws/HEAD/"
USER_AGENT = "cn-law-corpus/0.1 (personal offline use)"
MAX_WORKERS = 8


def fetch_one(rel: str, out_root: str) -> tuple[str, bool, str]:
    dest = os.path.join(out_root, rel.replace("/", os.sep))
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return rel, True, "cached"
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    url = RAW + urllib.request.quote(rel)
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=60) as r:
                data = r.read()
            with open(dest, "wb") as fh:
                fh.write(data)
            return rel, True, f"{len(data)}B"
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return rel, False, "404"
            time.sleep(1.5 * (attempt + 1))
        except Exception as e:
            time.sleep(1.5 * (attempt + 1))
    return rel, False, "failed"


def main(argv=None) -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--paths", help="路径清单文件（每行一个相对路径）")
    p.add_argument("--cats", help="逗号分隔的类别名，与 --root 组合")
    p.add_argument("--root", default="markdown")
    p.add_argument("--limit", type=int, default=0)
    args = p.parse_args(argv)

    paths: list[str] = []
    if args.paths:
        with open(args.paths, encoding="utf-8-sig") as fh:
            paths = [ln.strip() for ln in fh if ln.strip()]
    # --cats 是对候选清单的**筛选**，不是追加
    if args.cats:
        cats = [c.strip() for c in args.cats.split(",") if c.strip()]
        paths = [p for p in paths
                 if any(p.startswith(f"{args.root}/{c}/") for c in cats)
                 and p.endswith(".md")]
    paths = sorted(set(paths))
    if args.limit:
        paths = paths[: args.limit]

    print(f"待下载 {len(paths)} 个文件 → {args.out}", flush=True)
    ok = fail = 0
    errors: list[str] = []
    done = 0
    with cf.ThreadPoolExecutor(max_workers=MAX_WORKERS) as ex:
        futs = {ex.submit(fetch_one, rel, args.out): rel for rel in paths}
        for fu in cf.as_completed(futs):
            rel, good, note = fu.result()
            done += 1
            if good:
                ok += 1
            else:
                fail += 1
                if len(errors) < 20:
                    errors.append(f"{rel}: {note}")
            if done % 200 == 0:
                print(f"  {done}/{len(paths)}  成功 {ok} 失败 {fail}", flush=True)
    print(f"\n完成：成功 {ok} / 失败 {fail}")
    for e in errors:
        print("  -", e)
    return 0 if fail == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
