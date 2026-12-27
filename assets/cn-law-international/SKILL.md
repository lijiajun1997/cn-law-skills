---
name: cn-law-international
description: >
  国际法（域外法）资源索引：按法域、需求或资源类型给出权威来源。用户需要查美国法、英国法、欧盟法、德国法、
  日本法、韩国法、巴西法等域外法条或判例，需要做跨境合规，需要比较不同法域的处理，
  或需要找可安装的法律 AI 技能、MCP 服务器、法律知识库时触发。
  适用场景：按法域定位官方一手数据源、按需求定位可安装的 Skill/MCP/知识库、
  识别某个国际法律 AI 项目是否值得用、跨境尽调的域外法线索收集。
  本 skill **只做资料索引：给出该去哪里找，不重建这些资源，也不内嵌任何法律数据**。
  它给出仓库地址、官方数据源地址、以及每个资源的可信度定级与已知坑，
  具体安装与使用由用户自行完成。
  典型触发：「美国法有哪些开源工具」「欧盟 AI Act 在哪查」「跨境合同要查哪几个法域」
  「有没有能查英国判例的 MCP」。
argument-hint: "[法域 | 需求描述 | 资源类型]"
whenToUse: >
  用户问到**中国大陆法以外**的法律时使用。中国大陆法请走 cn-law-corpus（检索核验）
  与 cn-law-practice（实务分析）。本 skill 不做法律分析，只回答"该去哪里找"。
---

# cn-law-international —— 域外法资源索引

> 本 skill 是**索引**，不是工具集。它不重建域外法能力，
> 只回答两个问题：**某个法域的一手数据在哪**、**某个具体需求该用哪个开源项目**。

## 适用与不适用

| | |
|---|---|
| ✅ 适用 | 定位域外法的官方一手数据源；定位可安装的法律 AI Skill / MCP / 知识库；评估某个项目值不值得用；跨境项目的法域清单梳理 |
| ❌ 不适用 | 具体法律问题的解答；具体法条的原文调取（那要用它指向的那个项目）；中国大陆法（走 `cn-law-corpus`）；案例的类案检索方法论 |

## 用法

```
问「美国法条怎么查」      → references/data-sources.md 的 US 行 → 给官方 API 地址
问「有什么英国判例 MCP」  → references/by-jurisdiction.md 的 UK 段 → 给出仓库 + 定级 + 坑
问「想装个合同审查技能」  → references/catalogs.md → 给出目录型项目
问「这个项目能用吗」      → 先看 references/quality-grading.md 的定级口径
```

## 三条硬规则

### 规则一：域外法不能靠模型记忆

模型对英美法条的记忆**不可靠**，具体条号尤其容易出错。
任何域外法的具体引用，都必须由它指向的官方数据源或权威数据库核验。

### 规则二：先找官方源，再找 AI 项目

本索引把资源分成两层：**官方一手数据源**（数据的家）和
**AI 项目**（数据的加工者）。能用官方源直连的，优先官方源。

### 规则三：注意许可与付费

本索引中的项目许可各异（MIT / Apache-2.0 / AGPL-3.0 / CC BY-NC / 自定义 / 无许可），
且相当一部分**需要付费订阅**。安装前必须确认两件事：**能不能商用**、**要不要钱**。

各项目的具体许可见 `references/by-jurisdiction.md` 的「许可」列。

## 三个交付物

| 文件 | 内容 |
|---|---|
| `references/data-sources.md` | 各法域官方一手数据源对照（URL、robots、许可、是否需 Key） |
| `references/by-jurisdiction.md` | 分法域的 AI 项目完整索引（仓库、★、定级、关键能力、已知坑） |
| `references/catalogs.md` | 目录型资源（一次看全）与跨法域平台 |
| `references/quality-grading.md` | 定级口径（甲/乙/丙/丁）与使用建议 |

## 快速定位表

| 法域 | 首选官方源 | 首选 AI 项目 |
|---|---|---|
| 美国 | CourtListener (Free Law Project) | `Mahender22/legal-mcp`、`JamesANZ/us-legal-mcp` |
| 英国 | legislation.gov.uk + National Archives Find Case Law | `paulieb89/uk-legal-mcp`、`i-dot-ai/lex` |
| 欧盟 | EUR-Lex | `legalve-ai/awesome-legal-skills` 中的欧盟法 Skill |
| 德国 | Gesetze im Internet | `borghei/AI-Skills-German-Law` |
| 芬兰 | Finlex | `akunikkola/claude-for-legal-finland` |
| 法国 | Légifrance | `librejustice/librejustice` |
| 意大利 | Normattiva | `LexCraft-IT/mcp-legal-it` |
| 日本 | e-Gov 法令検索 | `kentaroajisaka/tax-law-mcp` / `labor-law-mcp` |
| 韩国 | 국가법령정보센터 | `chrisryugj/korean-law-mcp` |
| 巴西 | LexML | `mazulo/leis-mcp` |
| 波兰 | ISAP | `jamarpl21/prawo-pl-eli` |
| 瑞士 | Fedlex | `jonashertner/opencaselaw` |
| 加拿大 | CanLII | `Alhwyn/canlii-mcp` |
| 土耳其 | Mevzuat Bilgi Sistemi | `ZekaiSuni/claude-for-legal-turkish` |
| 印度 | India Code | `ishwarjha/legalant` |
| 越南 | VanBan.chinhphu.vn | `mhfed/vn-law-check` |
| 哈萨克斯坦 | Adilet | `kaashyyn/kz-legal-skills` |
| 印尼 | —— | `ilhamfp/pasal` |
| **跨法域** | —— | `worldwidelaw/legal-sources`（2340 个采集脚本 / 237 法域）、`lawve-ai/awesome-legal-skills`（479 条目）、`lexifina/global-law`（git 化的全球法） |

## 与中国法技能的关系

```
cn-law-corpus        中国大陆法 · 数据底座 + 检索核验（有代码）
cn-law-practice      中国大陆法 · 5 场景实务套件（有代码 + 知识层）
cn-law-international 域外法     · 纯索引（无代码，无数据）
```

三者在同一个 skill 目录下并列。用户问到中国大陆法时优先用前两个；
问到域外法时用本 skill 定位资源，**不要**用 `cn-law-practice` 的中国大陆法知识去套域外法。

## 免责声明

本索引不提供法律意见。列出的项目可能随时变更许可、停止维护或改变接口，
**使用前请自行到仓库复核当前状态**。索引中的定级是调研当时的判断，不是永久结论。

数据与代码均来自公开的 GitHub 仓库；本 skill 不分发、不再分发其中任何内容。
