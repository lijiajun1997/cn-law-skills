# 数据取得与扩充

> **随包已含一份可用语料**（`cnlaw seed` 即可建库）。本文件说明：
> ① 随包数据的构成与许可依据；② 如何扩充到全量。

## 一、随包 seed 数据

| 文件 | 来源 | 许可 | 内容 |
|---|---|---|---|
| `data/seed/thuboran_laws.db` | `THUboran/china-law-mcp` | MIT (c) 2026 thu-lawyer | 378 部：法律 330 + 立法解释 25 + 修正案 12 + 宪法 7 + 修改决定 4；26,196 条，含章节结构与状态（现行有效/已废止/已被修改/历史版本） |
| `data/seed/whthomas_md/` | `whthomas/china-laws` | MIT (c) 2026 whthomas | 行政法规 / 司法解释 / 部门规章 / 法律 / 宪法 的 Markdown + YAML frontmatter |

### 许可依据

**法条正文属公开领域。** 《中华人民共和国著作权法》第五条第（一）项：

> 法律、法规，国家机关的决议、决定、命令和其他具有法律、行政法规、国家机关性质的文件，
> 以及为上述文件所作的官方正式译文

不适用著作权。两个原始仓库本身也是**标准 MIT License 全本**（无"数据除外"条款），
其许可声明随数据文件保留。

### robots.txt 与再分发是两件不同的事

`flk.npc.gov.cn/robots.txt` 写有「禁止使用任何自动化工具、脚本、爬虫程序采集或复制网站数据」
且 `Disallow: /`。

- **robots.txt 管的是"怎么访问"** —— 本套件因此**不对 flk 做任何自动化访问**
- **再分发权来自著作权** —— 法条正文无著作权，故可自由再分发

所以：数据从 GitHub 上的 MIT 镜像取得（GitHub 允许仓库内容访问），再分发时保留声明。

## 二、扩充到全量

### 途径 A：whthomas 全量 Markdown（27,272 地方性法规 + 2,319 修改废止决定 + …）

仓库总大小约 200 GB，直接克隆不现实。**按需拉取**：

```bash
# 1) 取路径清单（一次 API 调用）
python scripts/fetch_whthomas.py --help

# 2) 按类别下载（只走 raw.githubusercontent，不碰 flk）
python scripts/fetch_whthomas.py --out /tmp/wh --paths ./whthomas_paths.txt \
 --cats "地方性法规" --limit 3000

# 3) 导入
python scripts/cnlaw.py import --source whthomas-china-laws --from /tmp/wh
```

`whthomas_paths.txt` 可由 GitHub 树 API 生成：

```
```

### 途径 B：tlgzs 全量 SQLite（27,013 部 / 1,039,720 条）

含**废止链**（`repeal_date` / `replaced_by` / `superseded_by`）与版本表，
是四个中**覆盖最全**的一个。数据包在 GitHub Releases（约 1.3 GB）。

```bash
python scripts/cnlaw.py import --source tlgzs-china-law-search --from /path/to/laws.db
```

### 途径 C：lexifina 的 git 历史（版本链最佳）

一部法规一文件、一版一 commit，可查"某年该条怎么说"。

```bash
python scripts/cnlaw.py import --source lexifina-china-law --from ./china-law
```

其 `data/versions.json` 提供逐条版本区间，导入后 L3 版本层即可用。

### 途径 D：flk 官方人工下载

1. 打开 <https://flk.npc.gov.cn/> 检索与下载页面
2. 按需要下载法规的 DOCX / PDF
3. 导入：

```bash
python scripts/cnlaw.py import --source flk --from /path/to/下载目录
```

### 途径 E：手工整理

按 jsonl / markdown 格式整理，用 `--source local` 导入：

```bash
python scripts/cnlaw.py import --source local --from ./我的整理结果
```

## 三、导入格式

| `--format` | 适用 |
|---|---|
| `auto`（默认） | 按文件类型与表结构自动判定 |
| `thuboran_sqlite` | THUboran 的 `laws` + `articles` 库 |
| `tlgzs_sqlite` | tlgzs 的 `law_versions` + `law_articles` 库 |
| `whthomas_markdown` | whthomas 的 Markdown 树 |
| `lexifina_git` | lexifina 的 git 工作树 |
| `thuboran_jsonl` | THUboran 的 JSONL 语料 |
| `jsonl` | 每行一条 JSON（格式见下） |
| `markdown-dir` | 每部法规一个 `.md`，frontmatter 带元数据，`## 第N条` 分条 |
| `docx-dir` | 每部法规一个 `.docx`（需 `python-docx`） |

### jsonl 格式

```json
{
 "title": "中华人民共和国民法典",
 "doc_type": "法律",
 "level": "法律",
 "doc_number": "中华人民共和国主席令第四十五号",
 "issuer": "全国人民代表大会",
 "publish_date": "2020-05-28",
 "effective_date": "2021-01-01",
 "status": "有效",
 "aliases": ["民法典"],
 "source_doc_id": "原生ID",
 "source_url": "https://...",
 "articles": [
 {"art_no_raw": "第五百八十五条", "text": "当事人可以约定……"}
 ],
 "versions": [
 {"art_no": "585", "valid_from": "2021-01-01", "valid_to": null,
 "version_label": "2021-01-01 施行", "text": "……"}
 ]
}
```

## 四、更新

重复导入同一来源即可增量更新：`upsert` 以 `(source_id, source_doc_id)` 为主键，
同源同 ID 走 UPDATE，正文哈希变化才计数为"更新"。跨源同一法规会合并 `doc_id`
并在 `doc_conflict` 留证 —— **去重不丢数据**。

版本数据（`article_version`）需从官方历史版本分别导入。

## 五、导入后自检

```bash
python scripts/cnlaw.py stats # 看覆盖度
python scripts/cnlaw.py doctor # 索引同步、provenance 完整性、跨源冲突
```
