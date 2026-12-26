#!/usr/bin/env python3
"""安装 cn-law-practice 与 cn-law-corpus 到 DSH skills 目录。

    python install.py                       # 安装两个包
    python install.py --only corpus         # 只装 cn-law-corpus
    python install.py --only practice
    python install.py --target <dir>        # 指定目标目录（默认 ~/.dsh/skills）
    python install.py --link                # 用目录联接/符号链接代替复制（便于更新）
    python install.py --check               # 只做环境检查，不安装

不联网，不改动除目标目录外的任何文件。
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
# 三个技能包在仓库里的位置：assets/<pkg>/（bundle 布局）或仓库根（旧布局）
ASSETS = os.path.join(REPO, "assets")
if os.path.isdir(os.path.join(ASSETS, "cn-law-corpus")):
    ROOT = ASSETS
else:
    ROOT = REPO

PACKS = {
    "corpus": os.path.join(ROOT, "cn-law-corpus"),
    "practice": os.path.join(ROOT, "cn-law-practice"),
    "international": os.path.join(ROOT, "cn-law-international"),
}

SKIP_NAMES = {"__pycache__", ".git", ".pytest_cache", "node_modules"}
# 只跳过**构建产物**，不跳过随包分发的 seed 数据（data/seed/）
SKIP_SUFFIX = (".pyc", ".db-wal", ".db-shm")
SKIP_EXACT = {"corpus.db", "corpus.db-wal", "corpus.db-shm",
              "test.db", "test.db-wal", "test.db-shm"}


def default_target() -> str:
    env = os.environ.get("DSH_SKILLS_DIR")
    if env:
        return env
    return os.path.join(os.path.expanduser("~"), ".dsh", "skills")


def _ignore(_dir, names):
    out = []
    for n in names:
        if n in SKIP_NAMES or n.endswith(SKIP_SUFFIX) or n in SKIP_EXACT:
            out.append(n)
    return out


def copy_pack(src: str, dst: str, link: bool) -> str:
    os.makedirs(dst, exist_ok=True)
    if link:
        try:
            subprocess.run(["cmd", "/c", "mklink", "/J", dst, src],
                           check=True, capture_output=True)
            return "junction"
        except Exception:
            try:
                os.symlink(src, dst, target_is_directory=True)
                return "symlink"
            except Exception:
                pass
    for name in os.listdir(src):
        if name in SKIP_NAMES or name.endswith(SKIP_SUFFIX) or name in SKIP_EXACT:
            continue
        s = os.path.join(src, name)
        d = os.path.join(dst, name)
        if os.path.isdir(s):
            shutil.copytree(s, d, dirs_exist_ok=True, ignore=_ignore)
        else:
            shutil.copy2(s, d)
    return "copy"


def check_env() -> int:
    print("环境检查")
    print("-" * 60)
    print(f"  Python      : {sys.version.split()[0]}  "
          f"{'✅' if sys.version_info >= (3, 9) else '❌ 需要 3.9+'}")
    try:
        import docx  # noqa: F401
        print("  python-docx : ✅ 已安装（Word 相关脚本可用）")
    except ImportError:
        print("  python-docx : ⚠ 未安装（Word 相关脚本会明确报错，不会静默跳过）")
    print(f"  目标目录    : {default_target()}")
    for key, path in PACKS.items():
        ok = os.path.isdir(path)
        mani = os.path.join(path, "manifest.json")
        ver = "?"
        if ok and os.path.exists(mani):
            try:
                ver = json.load(open(mani, encoding="utf-8")).get("version", "?")
            except Exception:
                ver = "?"
        print(f"  {key:<10}: {'✅' if ok else '❌'} {path}  (v{ver})")
    return 0


def run_seed(target: str) -> None:
    """安装后自动建库（用随包 seed 数据）。失败不阻断安装。"""
    corpus = os.path.join(target, "cn-law-corpus")
    if not os.path.isdir(corpus):
        return
    script = os.path.join(corpus, "scripts", "cnlaw.py")
    if not os.path.exists(script):
        return
    print("\n构建语料库（随包 seed 数据）…")
    try:
        r = subprocess.run([sys.executable, script, "seed"],
                           capture_output=True, text=True, timeout=1800,
                           encoding="utf-8", errors="replace")
        out = (r.stdout or "").strip()
        if out:
            for line in out.splitlines():
                print("  " + line)
        if r.returncode != 0:
            print("  ⚠ seed 未成功，稍后可手动执行："
                  f"python {script} seed")
            if r.stderr:
                print("  " + r.stderr.strip().splitlines()[-1])
    except Exception as e:
        print(f"  ⚠ seed 跳过：{e}")


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="安装 cn-law-* 技能包")
    p.add_argument("--target", help="目标 skills 目录（默认 ~/.dsh/skills）")
    p.add_argument("--only", choices=["corpus", "practice", "international"],
                   help="只安装其中一个")
    p.add_argument("--link", action="store_true", help="用目录联接代替复制")
    p.add_argument("--check", action="store_true", help="只检查环境")
    p.add_argument("--no-seed", action="store_true", help="安装后不自动建库")
    args = p.parse_args(argv)

    if args.check:
        return check_env()

    target = os.path.abspath(args.target or default_target())
    os.makedirs(target, exist_ok=True)
    print(f"目标目录: {target}\n")

    selected = [args.only] if args.only else ["corpus", "practice", "international"]
    for key in selected:
        src = PACKS[key]
        if not os.path.isdir(src):
            print(f"❌ 找不到 {src}")
            continue
        dst = os.path.join(target, f"cn-law-{key}")
        if os.path.exists(dst):
            if os.path.islink(dst) or os.path.isfile(os.path.join(dst, ".junction")):
                try:
                    if os.path.islink(dst):
                        os.unlink(dst)
                    else:
                        shutil.rmtree(dst)
                except Exception:
                    pass
            else:
                shutil.rmtree(dst)
        mode = copy_pack(src, dst, args.link)
        print(f"✅ cn-law-{key} → {dst}  ({mode})")

    if not args.no_seed and (not args.only or args.only == "corpus"):
        run_seed(target)

    print("\n完成。检查安装：")
    print(f"  ls {target}")
    print("\n验证数据底座：")
    print(f"  python {os.path.join(target, 'cn-law-corpus', 'scripts', 'cnlaw.py')} stats")
    return 0


if __name__ == "__main__":
    sys.exit(main())
