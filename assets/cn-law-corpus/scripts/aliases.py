"""常用简称与别名对照。

律师口语里的简称，法条库要认。库里的 `doc_alias` 来自各数据源的原始字段，
覆盖不全 ——「民诉法」「刑诉法」「合同法」这类高频简称常常查不到，
让人以为该法不在库里。

本表在 `seed` / `import` 之后由 `apply_aliases()` 补写进 `doc_alias`。
匹配方式：简称 → 关键词 → 唯一命中即绑定。

用法（由 cnlaw.py seed 自动调用，也可单独跑）：
    python scripts/aliases.py            # 写入别名
    python scripts/aliases.py --list     # 只看对照表
"""

from __future__ import annotations

import json
import os
import re
import sqlite3

HERE = os.path.dirname(os.path.abspath(__file__))

# 简称 → 用于在法规标题里找的关键词
ALIASES: dict[str, str] = {
    # 基本法
    "宪法": "中华人民共和国宪法",
    "民法典": "中华人民共和国民法典",
    "刑法": "中华人民共和国刑法",
    "刑诉法": "中华人民共和国刑事诉讼法",
    "民诉法": "中华人民共和国民事诉讼法",
    "行政诉讼法": "中华人民共和国行政诉讼法",
    "民事诉讼法": "中华人民共和国民事诉讼法",
    "刑事诉讼法": "中华人民共和国刑事诉讼法",
    "仲裁法": "中华人民共和国仲裁法",
    "公司法": "中华人民共和国公司法",
    "合伙企业法": "中华人民共和国合伙企业法",
    "个人独资企业法": "中华人民共和国个人独资企业法",
    "企业破产法": "中华人民共和国企业破产法",
    "证券法": "中华人民共和国证券法",
    "证券投资基金法": "中华人民共和国证券投资基金法",
    "商业银行法": "中华人民共和国商业银行法",
    "保险法": "中华人民共和国保险法",
    "票据法": "中华人民共和国票据法",
    "反不正当竞争法": "中华人民共和国反不正当竞争法",
    "消费者权益保护法": "中华人民共和国消费者权益保护法",
    "物权法": "中华人民共和国物权法",
    "合同法": "中华人民共和国合同法",
    "侵权责任法": "中华人民共和国侵权责任法",
    "民法总则": "中华人民共和国民法总则",
    "婚姻家庭编": "中华人民共和国民法典婚姻家庭编",
    "人格权编": "中华人民共和国民法典人格权编",
    "合同编": "中华人民共和国民法典合同编",
    "物权编": "中华人民共和国民法典物权编",
    "侵权责任编": "中华人民共和国民法典侵权责任编",
    "继承编": "中华人民共和国民法典继承编",
    "总则编": "中华人民共和国民法典总则编",
    "劳动合同法": "中华人民共和国劳动合同法",
    "劳动法": "中华人民共和国劳动法",
    "劳动争议调解仲裁法": "中华人民共和国劳动争议调解仲裁法",
    "社会保险法": "中华人民共和国社会保险法",
    "工伤保险条例": "工伤保险条例",
    "最低工资规定": "最低工资规定",
    "劳动合同法实施条例": "中华人民共和国劳动合同法实施条例",
    "安全生产法": "中华人民共和国安全生产法",
    "产品质量法": "中华人民共和国产品质量法",
    "消费者权益保护法实施条例": "中华人民共和国消费者权益保护法实施条例",
    # 行政与经济
    "行政处罚法": "中华人民共和国行政处罚法",
    "行政许可法": "中华人民共和国行政许可法",
    "行政复议法": "中华人民共和国行政复议法",
    "国家赔偿法": "中华人民共和国国家赔偿法",
    "行政强制法": "中华人民共和国行政强制法",
    "行政处罚法实施条例": "中华人民共和国行政处罚法实施条例",
    "税收征收管理法": "中华人民共和国税收征收管理法",
    "发票管理办法": "中华人民共和国发票管理办法",
    "招标投标法": "中华人民共和国招标投标法",
    "政府采购法": "中华人民共和国政府采购法",
    "土地管理法": "中华人民共和国土地管理法",
    "城乡规划法": "中华人民共和国城乡规划法",
    "房地产管理法": "中华人民共和国城市房地产管理法",
    "环境保护法": "中华人民共和国环境保护法",
    "大气污染防治法": "中华人民共和国大气污染防治法",
    "水污染防治法": "中华人民共和国水污染防治法",
    "食品安全法": "中华人民共和国食品安全法",
    "药品管理法": "中华人民共和国药品管理法",
    "特种设备安全法": "中华人民共和国特种设备安全法",
    "公司法": "中华人民共和国公司法",
    "建筑法": "中华人民共和国建筑法",
    "招标投标法实施条例": "中华人民共和国招标投标法实施条例",
    "劳动合同法": "中华人民共和国劳动合同法",
    # 诉讼与执行
    "证据规定": "最高人民法院关于民事诉讼证据的若干规定",
    "民诉解释": "最高人民法院关于适用《中华人民共和国民事诉讼法》的解释",
    "民诉法解释": "最高人民法院关于适用《中华人民共和国民事诉讼法》的解释",
    "民诉解释一": "最高人民法院关于适用《中华人民共和国民事诉讼法》的解释",
    "证据司法解释": "最高人民法院关于民事诉讼证据的若干规定",
    "程序法解释": "最高人民法院关于适用《中华人民共和国刑事诉讼法》的解释",
    "执行程序解释": "最高人民法院关于适用《中华人民共和国民事诉讼法》的解释",
    "民诉法解释": "最高人民法院关于适用《中华人民共和国民事诉讼法》的解释",
    "仲裁法解释": "最高人民法院关于适用《中华人民共和国仲裁法》的解释",
    "诉讼费用交纳办法": "诉讼费用交纳办法",
    # 常用司法解释简称
    "两高": "最高人民法院、最高人民检察院",
}


def _norm(s: str) -> str:
    return re.sub(r"\s+", "", (s or "").strip()).lower()


def apply_aliases(conn: sqlite3.Connection, verbose: bool = True) -> int:
    """把常用简称写入 doc_alias。返回新增条数。"""
    added = 0
    for alias, keyword in ALIASES.items():
        an = _norm(alias)
        if not an:
            continue
        # 优先精确匹配全称，其次取最短标题（避免「合同法」命中「劳动合同法」）
        rows = conn.execute(
            "SELECT doc_id FROM doc WHERE title = ?",
            (keyword,),
        ).fetchall()
        if not rows:
            rows = conn.execute(
                "SELECT doc_id FROM doc WHERE title LIKE ? AND title NOT LIKE '%解释%' "
                "AND title NOT LIKE '%规定%' AND title NOT LIKE '%办法%' "
                "AND title NOT LIKE '%条例%' AND title NOT LIKE '%决定%' "
                "AND title NOT LIKE '%批复%' AND title NOT LIKE '%通知%' "
                "ORDER BY length(title) ASC LIMIT 1",
                (f"%{keyword}%",),
            ).fetchall()
        if not rows:
            # 找不到不含"解释/规定"的纯净主体时放宽
            rows = conn.execute(
                "SELECT doc_id FROM doc WHERE title LIKE ? ORDER BY length(title) ASC LIMIT 1",
                (f"%{keyword}%",),
            ).fetchall()
        if not rows:
            if verbose:
                print(f"  · 别名「{alias}」未找到匹配法规（{keyword}）")
            continue
        doc_id = rows[0]["doc_id"]
        cur = conn.execute(
            "INSERT OR IGNORE INTO doc_alias(alias_norm, doc_id, alias_kind) VALUES (?,?,?)",
            (an, doc_id, "abbrev"),
        )
        if cur.rowcount:
            added += 1
            if verbose:
                print(f"  ✓ 别名「{alias}」→ {keyword}")
    conn.commit()
    return added


def list_aliases() -> None:
    print(json.dumps(ALIASES, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    import argparse

    ap = argparse.ArgumentParser(description="常用法规简称别名")
    ap.add_argument("--db", help="语料库路径")
    ap.add_argument("--list", action="store_true", help="只打印对照表")
    args = ap.parse_args()

    if args.list:
        list_aliases()
        raise SystemExit(0)

    db_path = args.db or os.path.join(os.path.dirname(HERE), "data", "corpus.db")
    if not os.path.exists(db_path):
        raise SystemExit(f"语料库不存在：{db_path}")
    c = sqlite3.connect(db_path)
    c.row_factory = sqlite3.Row
    n = apply_aliases(c)
    print(f"\n共写入 {n} 条别名")
    c.close()
