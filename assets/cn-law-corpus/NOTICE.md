# NOTICE —— 数据来源与许可边界

## 本包包含什么

- **代码**：原创实现，MIT License（见 `LICENSE`）。
- **数据**：`data/seed/` 下随包分发一份可直接使用的法条语料
 （法律 + 宪法 + 行政法规 + 司法解释 + 部门规章，约 3 万条）。
 - `seed/thuboran_laws.db` —— 来自 `THUboran/china-law-mcp`（MIT License,
 Copyright (c) 2026 thu-lawyer），378 部法律 / 26,196 条
 - `seed/whthomas_md/` —— 来自 `whthomas/china-laws`（MIT License,
 Copyright (c) 2026 whthomas），行政法规 / 司法解释 / 部门规章 / 法律 / 宪法
- **文档**：`SKILL.md`、`references/` 下为原创撰写。

## 数据的权利状态

### 法条正文：公开领域

《中华人民共和国著作权法》第五条规定：

> 本法不适用于下列客体：
> （一）法律、法规，国家机关的决议、决定、命令和其他具有法律、行政法规、国家机关性质的文件，以及为上述文件所作的官方正式译文；
> ……

因此法律法规、司法解释、行政法规等官方文件的**正文**不适用著作权，属公开领域，
可自由复制与再分发。两个原始仓库本身也是标准 MIT License（仓库根 LICENSE 为 MIT 全文，
**无"数据除外"条款**），其许可声明随本包保留在 `data/seed/` 内。

### robots.txt 与再分发是两件事

`flk.npc.gov.cn/robots.txt` 写有「禁止使用任何自动化工具、脚本、爬虫程序采集或复制网站数据」
且 `Disallow: /`。

**本包因此不对 flk 做任何自动化访问。** 但 robots.txt 规范的是*访问方式*，
不构成对已处于公开领域之文本的再分发限制。本包的数据取自 GitHub 上的 MIT 镜像
（GitHub 允许仓库内容访问），再分发时保留许可声明。

### 整理形态与工具

本包不重新分发任何第三方语料的**快照**以外的形态：导入后写入本包自有 schema，
每条记录保留 `source_id` / `source_url` / `retrieved_at` / `content_sha256`，
`cnlaw doctor` 会检查 provenance 完整性 —— 这是为了**可回溯与可复核**。

## 本包不包含什么

- 任何针对国家法律法规数据库（flk.npc.gov.cn）的爬虫
- 任何商业数据库（北大法宝 / 威科先行 / 元典 / CourtListener 等）的客户端代码或语料
- 第三方仓库的源码副本（仅保留其数据文件与许可声明）

## 第三方数据源的 robots 与许可状态

`cnlaw sources` 输出的注册表记录了每个源的实测 robots 策略（实测日期 2026-12-26）。

| 源 | robots | 许可 | 本包的处理 |
|---|---|---|---|
| flk.npc.gov.cn（国家法律法规数据库） | `Disallow: /` + 明确禁止脚本 | 公开领域 | **只接受人工下载后导入；不提供爬虫** |
| THUboran/china-law-mcp | GitHub 镜像 | MIT | **随包分发 `data/seed/thuboran_laws.db`** |
| whthomas/china-laws | GitHub 镜像 | MIT | **随包分发 `data/seed/whthomas_md/`** |
| tlgzs/china-law-search | GitHub 镜像 | MIT | 体积大（~1.3GB），按需下载后导入 |
| lexifina/china-law | GitHub 镜像 | CC0 + 逐源条款 | 版本链最佳，按需克隆后导入 |
| lawtext/law-flk-vol1·vol2 | GitHub 镜像 | 无 LICENSE（文本为公开领域） | 体积巨大（数百 GB），按需克隆 |
| www.gov.cn | `Allow: /` | 公开领域 | 标注可自动化，本版本未实现适配器 |
| www.court.gov.cn / www.moj.gov.cn | 无有效 robots.txt | 公开领域 | 保守按人工导入处理 |
| www.pkulaw.com（北大法宝） | 大量 Disallow | 商业授权 | 不接入 |

## 商标与品牌

本包不使用任何第三方商标。插件名 `cn-law-corpus` 为本项目自有名称。

## 商业数据库凭证

本包不包含、不要求、不存储任何 API Key 或订阅凭证。若使用者自行接入商业数据库，
凭证由使用者在其本地环境中管理，且**不得**写入本包目录或提交到版本库。
