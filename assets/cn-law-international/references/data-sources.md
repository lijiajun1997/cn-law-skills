# 各法域官方一手数据源

> 原则：能用官方源直连的，优先官方源。以下地址与状态调研于 2026-12-26，
> 使用前请自行复核。

## 通用说明

- 大多数官方源提供**公开 API 或开放数据**，但部分需要申请 Key。
- **robots 与使用条款各家不同**，爬取前必须逐站确认。
- 本索引**不提供爬虫**，只给出官方入口。

## 索引

| 法域 | 官方源 | 内容 | 接入方式 | Key |
|---|---|---|---|---|
| 美国 | CourtListener / RECAP（Free Law Project） | 联邦+州判决、 docket、法条引用 | REST API v4 | 免费需注册 |
| 美国 | govinfo.gov | 联邦公报、USLM 国法典 | 批量 XML / API | 免费 |
| 美国 | eCFR | 联邦法规（现行） | 批量 XML / API | 免费 |
| 美国 | CourtListener | 引证核验（eyecite） | Python 库 | 免费 |
| 英国 | legislation.gov.uk | 成文法、修订历史、extent | XML / SPARQL | 免费 |
| 英国 | National Archives · Find Case Law | 判决与裁决定 | REST | 免费 |
| 英国 | Hansard | 议会记录 | API | 免费 |
| 欧盟 | EUR-Lex | 欧盟法规、指令、判决 | CELLAR SPARQL / FORMEX | 免费 |
| 欧盟 | EUR-Lex CELEX | 文件统一编号 | URL 模式 | 免费 |
| 德国 | Gesetze im Internet | 联邦法律 | 批量 XML | 免费 |
| 德国 | buzer.de | 合并版本（现行文本） | 网页 | 免费 |
| 德国 | dejure.org / lexetius | 判例 | 网页 | 免费 |
| 法国 | Légifrance Codes | 法典（API）、判例 | REST API | 免费（需申请） |
| 意大利 | Normattiva | 现行规范 | API | 免费（需申请） |
| 西班牙 | BOE | 官方公报 | API | 免费 |
| 芬兰 | Finlex | 芬兰法典与判例 | 开放数据 / API | 免费 |
| 波兰 | ISAP / API Sejm | 波兰法 | 网页 / API | 免费 |
| 瑞士 | Fedlex | 联邦法 | 下载 / API | 免费 |
| 瑞士 | OpenCaseLaw | 1M+ 判决、10M 引用图 | CC0 Parquet | 免费 |
| 日本 | e-Gov 法令検索 | 法令全文 | API | 免费 |
| 日本 | 国税庁 通達 | 行政解释 | 公开 PDF | 免费 |
| 韩国 | 국가법령정보센터（国家法令信息中心） | 法令、判例、条例 | Open API | 免费（需申请） |
| 韩国 | ALIO | 公共机构内部规定 | Open API | 免费 |
| 巴西 | LexML / Planalto | 法律、判例 | 网页 | 免费 |
| 加拿大 | CanLII | 判例与立法 | 网页 / API | 免费 |
| 土耳其 | Mevzuat Bilgi Sistemi | 法规 | 网页 | 免费 |
| 印度 | India Code | 现行法典 | 网页 / 下载 | 免费 |
| 越南 | VanBan.chinhphu.vn | 法规 | 网页 | 免费 |
| 哈萨克斯坦 | Adilet | 法典与法规 | 网页 | 免费 |
| 荷兰 | wetten.overheid.nl | 法规 | API | 免费 |
| 瑞典 | riksdagen / 数据 | 法规与判例 | 下载 | 免费 |
| 印尼 | —— | 公开度低 | —— | —— |
| 中国台湾 | law.moj.gov.tw 全國法規資料庫 | 法规（仅 3 个路径可爬） | 网页 | 免费 |
| 中国大陆 | flk.npc.gov.cn | 国家法律法规数据库 | **人工下载**（robots 禁止自动化） | 免费 |

## 跨境与多法域

| 源 | 内容 | 说明 |
|---|---|---|
| worldwidelaw/legal-sources | 2,340 个官方源采集脚本 / 237 法域 | 统一 schema，含样本文档 |
| lexifina/global-law | 全球法做成 git 历史 | 可查任意日期版本，提供免费 MCP 与免 key 检索 API |
| ykarapazar/fontes | 130 法域判决与立法实时检索 | MCP，Beta |
| opensanctions | 制裁 / PEP / 监控名单 337 源 | 跨境合规筛查必备 |
| legal-tools.org | 全球法律数据工具与语料 | 老牌资源 |

## 选源建议

- **要条文原文** → 优先该法域的官方公报 / 官方法库（CELLAR、e-Gov、Finlex、Normattiva…）
- **要判例** → CourtListener（美）、Find Case Law（英）、OpenCaseLaw（瑞）、
  国家法令信息中心（韩）、国家法律法规数据库案例库（中）
- **要做引证核验** → eyecite（美）、OpenCaseLaw 引用图（瑞）、DingDuff 引证校验器（美）
- **要跨法域覆盖** → worldwidelaw 的脚本集合，或 lexifina/global-law
