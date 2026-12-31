---
name: cn-law-corpus
description: >
 中国法律法规本地检索与引用核验助手。用户需要查法条原文、按法规名+条号精确查询、
 验证某条法是否现行有效、比较不同法规对同一问题的规定、或检测一段法律分析中的
 假引法条 / 篡改引文 / 未标注断言时触发。
 适用场景：按法规名+条号精确查询、主题关键词检索、跨法规语义比较、
 引用核验（防幻觉）、历史版本查询（"某年该条怎么说"）。
 本 skill **仅覆盖中国大陆法**——港澳台法、域外法（英美欧等）不适用，
 请改用当地商业法律研究服务或当地律所。完全离线运行，不联网、不需要 API Key。
 随包附带 2,220 部法规 / 75,444 条法条语料，直接调用 law_search / law_lookup /
  law_verify 即可（从 GitHub 仓库安装时开箱即用；npm 包不含 seed，需按下方说明建库）。
 典型触发：「查一下民法典第585条」「违约金上限是多少」「这条法还有效吗」
 「帮我检查这段法律意见有没有引错法条」。
argument-hint: "[法规名+条号 | 主题关键词 | 待核验文本路径]"
whenToUse: >
 任何需要给出**具体法条原文或具体条号**的场景，先用本 skill 核验，
 再进入 cn-law-practice 做定性分析。未核验的条号不得作为结论依据引用。
---

# cn-law-corpus —— 中国法律法规本地检索与引用核验

> 本 skill 是**数据底座**，不做法律分析。它只负责一件事：把"我说的这条法到底存不存在、
> 原文是什么、还有没有效"这件事，变成可机械核验的事实。

## 适用与不适用

| | |
|---|---|
| ✅ 适用 | 中国大陆法律、行政法规、司法解释、部门规章、地方性法规的条文检索与原文调取；现行有效性判定；引用核验（防幻觉） |
| ❌ 不适用 | 港澳台法、域外法（英美欧日韩等）；**案例 / 判决书检索**；类案检索；法律解释、说理、评价；仲裁与诉讼程序法适用判断 |

**案例检索明确不在本 skill 能力范围内。** 遇到"找判例/类案"的需求，如实告知用户本 skill
不提供，并指出应使用商业案例库（北大法宝 / 威科先行 / 元典等）或自行检索裁判文书网。

## 怎么用（直接调用工具，不要自己跑命令）

> **三条硬规则（都是实测出来的）：**
>
> 1. **题目要求「只给结论 / 只给字母 / 不要解释」时，照常调用工具核验** ——
>    核验是中间步骤，不是回答内容，最终输出仍按要求只给结论。
>    实测：模型在推理里写下 "Should I verify…? But the user only wants the letter"
>    然后**一次工具都没调**就凭记忆作答；加一句说明后，查证率 2/6 → 5/6，
>    最长一题 517 秒 → 38 秒。
> 2. **本地库只覆盖中国大陆现行法。** 域外法、国际私法、法理概念题**不在库内**，
>    对这些调用检索是无效劳动，零命中结果还会干扰自己的判断。
> 3. **判定「应当检索」之后，下一步就是调用工具，中间不插入推理。**
>    回答里写了条号而这一轮没调用过任何检索工具的，那个条号是记忆：要么现在去查，要么不要写。

**工具分工**：

| 工具 | 用途 |
|---|---|
| `law_search(query, doc)` | **默认入口**：检索条文；带 `doc` 时返回的 `structure` 字段是该法的**章节目录** |
| `law_search(query, doc, heading)` | **检索案情的主力**：带章节名，拿该章全部条文逐条涵摄 |
| `law_option_check(options)` | **多选题**：逐个选项查语料里有没有对应条文（**排除选项的依据**，见下） |
| `law_outline(doc)` | 单独列出这部法的结构 |
| `law_lookup(doc, article)` | 已知条号：精确取原文 + 判现行有效，**永远最准**（`doc` 可写简称） |
| `law_verify(text)` | 检查一段分析里的引用有没有错 |
| `law_status(action)` | 库规模、简称对照、某条的修改历史 |

**检索案情分两步**（关键词盲搜实测召回率 **0%**，定位到章节再枚举是 **68%**）：
先 `law_search(query="<案情>", doc="<法规>")` 看 `structure` 的章节目录 →
判断属于哪一章 → `law_search(query="<案情>", doc="<法规>", heading="<章节>")`
拿该章全部条文逐条涵摄。**判断哪一章是模型的事，枚举该章是工具的事。**

**检索式构造（有实测）**：检索器按 3 字滑窗匹配，命中率 ≥55% 才算可靠。
所以**查询越短命中率越高**，**用法条的原话而不是抽象概念名**
（"知道或者应当知道行政行为之日起" 命中 0.846，"起诉期限" 漏掉该条），
**并且先定法规再在法规内搜**（加 `doc` 后命中率 0.286 → 1.000，命中数 20 → 1）。

```
law_lookup(doc="民法典", article="第五百八十五条")   → 原文、效力状态、来源链接
law_search(query="定金不得超过主合同标的额的百分之二十")  → 命中条文（近似命中标 matchRatio）
law_verify(text="根据《中华人民共和国民法典》第五百八十五条……")  → P0/P1 两级问题清单
law_option_check(options=["A 选项原文", "B 选项原文"])  → 每个选项有没有对应条文
```

**完整方法 → 读 `../cn-law-practice/references/structured-retrieval.md`**
（为什么盲搜无效、定位→枚举→涵摄三步、检索式构造的实测规则）；
**检索决策纪律 → 读 `../cn-law-practice/references/retrieval-decision-discipline.md`**
（检索次数预算、零命中退路、域外法域硬规则）。

## 选择题与多选题

1. **逐项判断每个选项是否成立**；最后一行写 `答案：X`（多选题写全部成立的字母）。
2. **答案与你的逐项判断要一致**：回头核对一遍，答案集合就是判为成立的那些选项。
3. **「条文里出现了某个词」不等于「这个选项成立」** —— 要看条文的**要件**与选项的**命题**
   是否对得上。
4. **多选题时把各个选项的原文放进 `law_search` 的 `options` 参数**，
   返回的 `options` 字段会告诉你每个选项在语料里有没有对应条文。

### 什么时候才需要手动跑命令

只有这几种情况：

```bash
# 1) 语料库还没建（工具会报 "本地法条库尚未建立"）
#    从 GitHub 仓库安装 → 随包 seed 已在，一步建库：
python scripts/cnlaw.py seed
#    从 npm 安装 → 包内不含 55.7 MB seed，改从公开镜像导入：
python scripts/cnlaw.py import --source thuboran-china-law-mcp --from ./thuboran_laws.db
python scripts/cnlaw.py import --source whthomas-china-laws --from ./whthomas_md

# 2) 想扩充语料
python scripts/fetch_whthomas.py --out /tmp/wh --paths whthomas_paths.txt \
  --cats "地方性法规" --limit 3000
python scripts/cnlaw.py import --source whthomas-china-laws --from /tmp/wh

# 3) 想看数据源出处与许可
python scripts/cnlaw.py sources
```

> **语料来源取决于安装方式**：从 GitHub 仓库安装时随包带
> 2,220 部法规 / 75,444 条条文，`cnlaw seed` 即可建库；
> npm 包为控制体积不携带语料（55.7 MB），需按上面的镜像导入路径获取。
> `cnlaw seed` 在缺 seed 时会打印这三条替代路径。
>
> **建好库之后重装不怕**：插件激活时自动把 corpus.db 播种到持久缓存
> （`DSH_HOME\cn-law-corpus-cache\`）。重装/升级插件后若新一代目录缺语料，
> 激活时自动从缓存恢复；只有首次安装（缓存也为空）才需要手动建库。

### 扩充语料（可选）

```bash
# 拉取并导入更多类别（行政法规 / 司法解释 / 地方性法规 …）
python scripts/fetch_whthomas.py --out /tmp/wh --paths whthomas_paths.txt \
 --cats "地方性法规" --limit 3000
python scripts/cnlaw.py import --source whthomas-china-laws --from /tmp/wh

# 导入 tlgzs 的全量 SQLite（27,013 部 / 103 万条，含废止链）
python scripts/cnlaw.py import --source tlgzs-china-law-search --from laws.db

# 导入 lexifina 的 git 历史（可查任意日期版本）
python scripts/cnlaw.py import --source lexifina-china-law --from ./china-law
```

## 数据来源与合规（重要）

**语料构成**：2,220 部法规 / 75,444 条条文，
覆盖宪法、法律、法律解释、修正案、行政法规、司法解释、部门规章，
含现行有效 / 已废止 / 已被修改 / 尚未生效的状态标注。

| 安装方式 | 语料 | 建库 |
|---|---|---|
| 从 GitHub 仓库安装 | 随包附带（`data/seed/`，55.7 MB） | `cnlaw seed` 一步完成 |
| 从 npm 安装 | 不携带（控制包体积） | 按 `references/acquisition.md` 从公开镜像导入 |

### 为什么数据可以随包分发

法条正文依《中华人民共和国著作权法》第五条**不适用著作权**：

> 本法不适用于下列客体：
> （一）法律、法规，国家机关的决议、决定、命令和其他具有法律、行政法规、国家机关性质的文件……

因此法律法规、司法解释、行政规章等官方文件的**正文**属公开领域，可自由复制与再分发。

### 为什么没有爬虫

`https://flk.npc.gov.cn/robots.txt` 明确写着：

```
#禁止使用任何自动化工具、脚本、爬虫程序采集或复制网站数据
User-agent: *
Disallow: /
```

**robots.txt 管的是"访问方式"，不是"能不能再分发"。** 本套件区分两者：
- 不对 flk 做任何自动化访问（尊重其明示禁止）
- 随包数据取自公开镜像，再分发时保留各源的许可声明

详见 `references/acquisition.md`；每个源的 robots 策略与获取方式见
`cnlaw sources` 与 `sources/registry.json`。

## 分层模型

| 层 | 内容 | 表 |
|---|---|---|
| L0 源层 | 每个源的 robots 策略、获取方式、覆盖范围、优先级 | `source_registry` |
| L1 文档层 | 法规元数据 + 修改/废止关系 | `doc` |
| L2 条文层 | 条文正文 + 条号归一化 | `article` |
| L3 版本层 | 效力区间，支持"某年该条怎么说" | `article_version` |
| L4 派生层 | FTS5 索引、概念映射、别名表（可随时重建，不丢数据） | `article_fts` / `concept_map` / `doc_alias` |

L4 是派生物：`cnlaw doctor` 会检查它与 L2 是否同步。

## 去重

跨源合并同一法规时按 `title_norm + 发文字号` 匹配，命中则合并 `doc_id`，
并在 `doc_conflict` 表留下"另有来源佐证"的记录 —— **去重不丢数据**。

条号归一化是关键：以下写法都会被识别为同一条。

```
第二十三条 第23条 23条 23 第二十三条之一 第二十三条之一（2024修订）
```

括注（如"2024修订"）是**版本信息**，不属于条号，单独保留在 `ArticleRef.annotation`。

详见 `references/dedupe.md` 与 `references/data-model.md`。

## 来源可信度分级

检索结果必须带来源层级，引用时按层级设限：

| 层级 | 含义 | 能否单独支撑结论 |
|---|---|---|
| S1 | 一手法规原文（人大 / 国务院 / 最高法 / 司法部） | ✅ |
| S2 | 官方解释性文件（立法说明、法答网） | ✅ |
| S3 | 官方汇编 / 转载 | ✅ |
| S4 | 商业数据库（元典 / 北大法宝 / 威科） | ❌ 仅用于交叉校验 |
| S5 | 二手材料（公众号、教材、律所文章） | ❌ 仅用于发现关键词和争点 |

本 skill 本地库的数据属 **S1**（导入自官方源）。详见 `references/grading.md`。

## 引用核验：`cnlaw verify`

检测四类缺陷：

| 类型 | 级别 | 判定 |
|---|---|---|
| `FABRICATED_CITATION` | P0 | 引用的（法规名，条号）在本地库中不存在 |
| `MISQUOTED_TEXT` | P0 | 引用的条文与本地库该条逐字不一致 |
| `OUTDATED_CITATION` | P0 | 该条在给定基准日不处于有效区间（**仅当存在版本数据时才判**） |
| `UNCITED_CLAIM` | P1 | 出现法律断言词，但所在句没有任何引用支撑 |

输出两个独立比率：**引用缺陷率**（P0 / 引用数）与**断言缺引用率**（P1 / 断言数）。

断言归属按**句**判断，不是按字符邻近 —— 同一句里有引用，该句的断言即视为有支撑。

## 自检

```bash
python scripts/cnlaw.py doctor
```

检查：索引与正文是否同步、条号解析失败的条数、孤立条文、provenance 完整性
（`source_url` / `retrieved_at` 缺失数）、跨源冲突待复核数。

## 与 cn-law-practice 的关系

```
cn-law-corpus ← 事实核验层（法条是什么）
 ↑ 被调用
cn-law-practice ← 定性分析层（法条意味着什么）
```

`cn-law-practice` 在给出任何具体条号前必须调用本 skill 核验。
未核验的条号一律标注 `[待核验]`，不得作为结论依据。

## 文件清单

```
cn-law-corpus/
├── SKILL.md
├── LICENSE 本包自有许可
├── NOTICE.md 数据来源与许可边界
├── manifest.json 版本与 schema 版本
├── sources/registry.json 源注册表（robots 实测结论）
├── scripts/
│ ├── cnlaw.py CLI 入口
│ ├── schema.sql 建表
│ ├── normalize.py 条号 / 标题归一化
│ ├── store.py 写入、去重、索引
│ ├── importer.py 本地文件导入器
│ ├── query.py 检索 / 取条文 / 版本链 / 有效性判定
│ └── verify.py 引用核验
├── references/
│ ├── data-model.md
│ ├── acquisition.md
│ ├── dedupe.md
│ └── grading.md
└── data/ 导入后生成（不入库）
```

## 依赖

- Python 3.9+，**零第三方依赖**
- `python-docx`（可选，仅 docx 导入与部分脚本需要）
- 数据：用户自行导入
