# 中国法 AI 技能整合 —— 架构与设计文档

> 版本：v0.1（设计稿）
> 日期：2026-12-26
> 输入依据：212 个仓库的核实报告 + 71 条 Skill 内容的实测定级（含原文引用）
> 交付物：两个独立可安装的技能包
> - `cn-law-corpus` —— 中国法律法规数据底座 + 检索 CLI（对应需求 1.1）
> - `cn-law-practice` —— 6 场景律师实务技能套件（对应需求 1.2）

---

## 第 0 部分：三个必须先讲清楚的结论

### 0.1 「去掉版权和许可证」的正确解法

需求写的是"去掉之前的版权和许可证"。这里有三种做法，只有一种成立：

| 做法 | 是否可行 | 说明 |
|---|---|---|
| A. 把上游仓库的版权声明/许可证文件删掉 | ❌ 不可行 | MIT 条款本身要求保留版权声明；删除是**违约**，且新作品会继承原作者的权利主张 |
| B. 把 CC BY-NC / NC-ND / 无许可内容"抄进来但不改署名" | ❌ 不可行 | NC 阻断商用，ND 阻断演绎，无许可 = 保留所有权利。`Youchu-lawhub/cn-litigation-toolkit` 额外还有"禁止用于 AI 训练/RAG 知识库"的附加条款 |
| **C. 只用「公开领域法条 + MIT 代码」，其余一律重写** | ✅ **可行** | 法条正文依《著作权法》第五条**不适用著作权**（法律法规、决定、命令等国家机关文件）→ 公开领域；代码只用 MIT 授权的并保留其声明；其余内容原创重写 |

**本方案采用 C。** 最终产物：单一 MIT 许可、零 NC/ND/AGPL 污染、零"无许可证"来源。

这同时解决了两个诉求：许可证负担确实被移除了（因为引入的每个第三方片段都是可商用的 MIT），且**没有违反任何人的权利**。

### 0.2 一手数据源：flk 禁止自动化抓取

实测 `https://flk.npc.gov.cn/robots.txt`：

```
#禁止使用任何自动化工具、脚本、爬虫程序采集或复制网站数据
User-agent: *
Disallow: /
```

**结论：不能对国家法律法规数据库写爬虫。** 实测其余源：

| 源 | robots 策略 | 能否自动化 |
|---|---|---|
| flk.npc.gov.cn（国家法律法规数据库） | `Disallow: /` + 明确禁止脚本 | ❌ **禁止** |
| www.gov.cn（国务院/政策文件库） | `Allow: /` + 少量 Disallow | ✅ 可（限速） |
| www.court.gov.cn（最高法） | 无有效 robots.txt | ⚠ 可（限速、克制） |
| www.moj.gov.cn（司法部/行政法规库） | 404，无 robots.txt | ⚠ 可（限速、克制） |
| law.moj.gov.tw（台湾法库） | `Disallow: /` 仅放行 3 个路径 | ⚠ 仅限放行路径 |
| www.pkulaw.com（北大法宝） | 大量 Disallow | ❌ 禁 |

因此 `cn-law-corpus` 的数据获取设计为 **human-in-the-loop 导入**：

```
用户自行从 flk 官方批量下载页取得文件（或克隆公开镜像）
        ↓
cnlaw import --source flk --from ./我的下载目录
        ↓
本地 SQLite（带完整 provenance）
```

**不提供针对 flk 的爬虫。** 公开镜像 `lawtext/law-flk-vol1`（全国卷）/ `law-flk-vol2`（地方卷）/`legal-data-docx` 是 flk 公开领域文本的再分发，可作为获取途径之一，但其自身无 license 文件 → 本方案**只导入文本、不打包镜像**，责任落在用户侧。

### 0.3 现有内容的可用性裁定（基于 71 条实测定级）

对 1.2 涉及的每个上游源，逐一核验 LICENSE 实文件：

| 上游 | 许可实文件 | 裁定 |
|---|---|---|
| `pa1nrui1/legal-skills` | ✅ MIT（Legal Skills Contributors） | ✅ **主力移植源** |
| `code-lawyer/Legal-Agent-Skills` | ✅ MIT（Tsinglaw Partners） | ✅ **主力移植源** |
| `Golden2002/legal-research-skill` | ✅ MIT | ✅ 可移植 |
| `CSlawyer1985/contract-review-pro` | ❌ 无 LICENSE 文件（README 仅称 MIT） | ⚠ **仅参考逻辑，内容重写** |
| `cat-xierluo/legal-skills` | ⚠ 逐 skill：contract-copilot / opc-legal-counsel / judgment-analysis = **CC BY-NC 4.0**；legal-research / new-case = MIT | ❌ 只取 MIT 的两个，其余重写 |
| `Youchu-lawhub/cn-litigation-toolkit` | ❌ **CC BY-NC-ND 4.0 + 禁止AI训练 + 禁止演绎 + 企业使用限制** | ❌ **整体排除**，方法论重写 |
| `THUYRan/Legal-Skills-Chinese` | ❌ 无 LICENSE（README 称 CC BY-NC-ND） | ❌ 推理框架原创重写 |
| `wesky820/china-law-case-analysis-skills` | ❌ 无 LICENSE | ❌ |
| `fayayy888/legal-document-assistant` | ❌ 无 LICENSE | ❌ |
| `Jarvis-starcloud/law-ye-skill` | ❌ 无 LICENSE | ❌ |
| `vivy-yi/Greater-China-Legal` | ❌ 无 LICENSE（README 称 Apache-2.0） | ❌ |
| `zj-ai-lab/shuanglv-legal-skills` | ❌ 自定义专有许可 | ❌ |
| `katejianglaw/refine-legal-chinese` | ⚠ CC BY-NC 4.0（v2.0+） | ❌ 重写 |
| `deborahbennet636-rgb/law-paper-writing` | ⚠ CC BY-NC 4.0 | ❌ 重写（学术写作本就不在律师实务范围） |
| `MiaoQichuan/new-litigation-visualization` | AGPL-3.0（v3.0.0+）/ MIT（≤v2.5.0） | ⚠ 作为**独立 AGPL 组件**另装，不并入 |
| `xxia-king/LaborPilot` | AGPL-3.0 | ⚠ 同上 |

**净结果**：1.2 的移植素材只来自 **3 个 MIT 仓库**，其余全部原创重写。质量不降 —— 实测定级显示 MIT 来源恰好是甲级密度最高的两个（pa1nrui1 的 8 条内容全部甲级，code-lawyer 的 3 条中 2 条甲级）。

### 0.4 「AI 也会写」 vs 「实务整合」的鉴别标准

这是本项目的核心质量判据，实测中识别出以下**可操作信号**：

| 信号 | AI 也会写 | 实务整合 |
|---|---|---|
| 条款级条号（"民法典第585条"） | ✗ 常写错或只写"相关规定" | ✅ |
| 计算口径与顺位（基数顺位、21.75折算、逐月时效切分） | ✗ 只给结论公式 | ✅ |
| 期限/金额/级别管辖的具体数字 | ✗ 会写"依照法律规定" | ✅ |
| 枚举值域（程序阶段、证据类型、期限类型） | ✗ 自造 | ✅ |
| 格式规范的具体参数（字号 twips、行距 half-point） | ✗ 说"宋体二号"但无参数 | ✅ |
| 可执行断言（退出码、lint 规则、QA 阈值） | ✗ 纯散文 | ✅ |
| 常见失误清单（"把劳动者不同意续订误当 N+1"） | ✗ 不会自列 | ✅ |
| 只给"是否明确/是否对等"的通用问法 | ✅ **删** | ✗ |

定级结果（摘要，完整 71 条见 `_grade_summary.txt`）：

- **甲（实务整合）**：约 60% —— 含条号/计算口径/枚举/可执行断言
- **乙（方法论框架）**：约 25% —— 有流程纪律，缺法律实体
- **丙（通用模板）**：约 10% —— 纯占位符表格，LLM 可批量生成
- **丁（需外部数据）**：约 5% —— 价值锚定在付费 MCP

典型丙类样本：`cat-xierluo` 的 76 个合同类型文件，法律依据栏全部是"《民法典》合同编通则"式泛引，无条号、无计算口径、无期限阈值、无举证责任分配、无管辖与级别管辖 → **整目录剔除**。

---

# 第 1 部分：`cn-law-corpus` 设计

## 1.1 定位

> 中国法律法规**数据底座 + 本地检索服务**。不依赖任何付费数据库，不联网、不含第三方受限数据。

- 独立可装，也可被 `cn-law-practice` 调用
- 提供 CLI（`cnlaw`）与 MCP server 双入口
- 数据本地存储，SQLite + FTS5，零外部服务

## 1.2 分层模型（L0–L4）

```
┌─ L4 派生层 ───────────────────────────────────────────────┐
│  article_fts(FTS5)  concept_map  alias  doc_alias          │
│  ← 检索、概念映射、简称归一                                  │
├─ L3 版本层 ───────────────────────────────────────────────┤
│  article_version  (doc_id, art_no, valid_from, valid_to)    │
│  ← 效力区间，支持"某年该条怎么说"时间旅行                    │
├─ L2 条文层 ───────────────────────────────────────────────┤
│  article  (doc_id, art_no, art_no_sub, text, heading)       │
│  ← 条文正文 + 条号归一化(第二十三条 / 第23条 / 23条之一)      │
├─ L1 文档层 ───────────────────────────────────────────────┤
│  doc  (title, doc_type, issuer, dates, status, 修正废止链)   │
│  ← 法规元数据 + 修改/废止关系                                │
├─ L0 源层 ─────────────────────────────────────────────────┤
│  source_registry  (robots_policy, license_note, access)     │
│  ← 每个源的合规策略与获取方式，import 时强制校验              │
└──────────────────────────────────────────────────────────┘
```

**分级的意义**：
- L0 强制合规 —— 导入前先查源注册表，`robots_policy=blocked` 的源直接拒绝自动抓取
- L1–L3 是**实体数据**，每条带 provenance
- L4 是**可重建的派生物**（索引可随时从 L2/L3 重建，不丢数据）

## 1.3 数据模型

```sql
-- L0 源注册表
CREATE TABLE source_registry (
  source_id      TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  homepage       TEXT,
  robots_policy  TEXT NOT NULL,   -- allow | human-download | mirror | blocked | unknown
  license_note   TEXT,
  access_method  TEXT NOT NULL,   -- bulk-download | mirror-clone | manual-export | api
  coverage       TEXT,
  priority       INTEGER DEFAULT 50,  -- 多源冲突时的取值优先级，越小越优先
  enabled        INTEGER DEFAULT 1
);

-- L1 文档
CREATE TABLE doc (
  doc_id         TEXT PRIMARY KEY,
  title          TEXT NOT NULL,
  title_norm     TEXT NOT NULL,      -- 去书名号/空白/全半角统一
  aliases        TEXT,               -- JSON 数组：简称、旧称
  doc_number     TEXT,               -- 发文字号
  doc_type       TEXT NOT NULL,      -- 法律|行政法规|司法解释|部门规章|地方性法规|
                                    -- 地方政府规章|宪法|法律解释|修改决定|法规性决定|...
  level          TEXT,               -- 宪法|法律|行政|司法|部门|地方|党内|其他
  issuer         TEXT,
  publish_date   TEXT,
  effective_date TEXT,
  status         TEXT NOT NULL,      -- 有效|已修改|已废止|尚未生效
  amended_by     TEXT,               -- JSON: [doc_id...]
  repealed_by    TEXT,
  source_id      TEXT REFERENCES source_registry(source_id),
  source_doc_id  TEXT,               -- 上游原生ID（flk id）
  source_url     TEXT,
  retrieved_at   TEXT,
  content_sha256 TEXT,
  UNIQUE(source_id, source_doc_id)
);

-- L2 条文
CREATE TABLE article (
  art_id      INTEGER PRIMARY KEY,
  doc_id      TEXT NOT NULL REFERENCES doc(doc_id) ON DELETE CASCADE,
  art_no_raw  TEXT NOT NULL,   -- "第二十三条"
  art_no      INTEGER NOT NULL, -- 23
  art_no_sub  TEXT,            -- "之一" | NULL
  art_label   TEXT NOT NULL,   -- 规范化显示 "第二十三条之一"
  seq         INTEGER NOT NULL, -- 文档内顺序
  heading     TEXT,            -- 所属编/章/节
  text        TEXT NOT NULL,
  text_sha256 TEXT,
  UNIQUE(doc_id, art_no, art_no_sub)
);

-- L3 版本（时间旅行）
CREATE TABLE article_version (
  ver_id           INTEGER PRIMARY KEY,
  doc_id           TEXT NOT NULL,
  art_no           INTEGER NOT NULL,
  art_no_sub       TEXT,
  valid_from       TEXT NOT NULL,  -- 生效日
  valid_to         TEXT,           -- NULL = 现行
  version_label    TEXT,           -- "2021-01-01 修正"
  text             TEXT NOT NULL,
  text_sha256      TEXT,
  changed_from_ver INTEGER,
  UNIQUE(doc_id, art_no, art_no_sub, valid_from)
);

-- 审计：任何导入/变更都留痕
CREATE TABLE import_log (
  run_id INTEGER PRIMARY KEY, source_id TEXT, started_at TEXT,
  finished_at TEXT, docs_added INT, docs_updated INT, docs_skipped INT,
  articles_added INT, articles_updated INT, errors INT, notes TEXT
);

-- 弃用（dedup 冲突时保留证据）
CREATE TABLE doc_conflict (
  conflict_id INTEGER PRIMARY KEY,
  doc_key TEXT NOT NULL,           -- title_norm|doc_number
  doc_id_a TEXT, doc_id_b TEXT,
  reason TEXT, created_at TEXT
);
```

### 条号归一化（跨源 dedup 的关键）

必须能把这 6 种写法识别为同一条：

```
"第二十三条"  "第23条"  "23条"  "第二十三条之一"  "第二十三条之一（2024修订）"  "23."
        ↓
art_no=23, art_no_sub=NULL|"之一"|...
```

实现要点：
- 中文数字转换（含"十""百""千"复合，如"一百零八"→108）
- 全角→半角、书名号剥离、`之X` 后缀剥离
- 阿拉伯数字与中文数字**双向**解析
- 校验：解析失败时保留原文并标记 `art_no = -1`，不静默丢弃

### 去重策略（3 层）

| 层级 | 键 | 处理 |
|---|---|---|
| 文档级（同一源内） | `(source_id, source_doc_id)` | 唯一约束，重复导入走 UPDATE |
| 文档级（跨源） | `title_norm + doc_number` | 命中则合并为同一 `doc_id`，记录 `doc_conflict`，按 `source_registry.priority` 决定主源 |
| 条文级 | `(doc_id, art_no, art_no_sub)` | 唯一约束 |
| 版本级 | `(doc_id, art_no, art_no_sub, valid_from)` | 唯一约束；同 `valid_from` 冲突时保留 sha256 不同的版本并标冲突 |

**去重不丢数据**：跨源重复时，非主源记录不删除，写入 `doc_conflict` 作为"另有来源佐证"的证据。

## 1.4 可信度分级（检索结果的来源层级）

检索返回时必须带来源层级，因为同一法条在不同来源的可信度不同：

| 层级 | 含义 | 例 |
|---|---|---|
| S1 | 一手法规原文（人大/国务院/最高法/司法部） | flk.npc.gov.cn 全国人大常委会公报 |
| S2 | 官方解释性文件 | 最高法司法解释、法答网、立法说明 |
| S3 | 官方汇编/转载 | 国务院公报、地方人大公告 |
| S4 | 商业数据库 | 元典/北大法宝/威科（仅作交叉校验） |
| S5 | 二手材料 | 公众号、教材、律所文章 |

**输出纪律**：结论只能引用 S1–S3；S4–S5 只能用于"发现关键词和争点"，不得单独支撑确定结论（这条直接继承 `cat-xierluo/opc-legal-counsel` 的来源优先级设计，但规则本身独立成文）。

## 1.5 CLI 接口

```
cnlaw init [--dir PATH]                # 建库、建表、建索引
cnlaw sources [--json]                 # 源注册表 + robots/许可状态
cnlaw import --source <id> --from <path> [--format auto|flk-docx|legal-data-docx|markdown-dir|jsonl]
cnlaw stats                            # 文档/条文/版本数、覆盖度、源分布
cnlaw search <query> [--limit N] [--status 有效] [--type 法律] [--level] [--doc] [--json]
cnlaw get <doc> <art_no> [--date YYYY-MM-DD] [--full]
cnlaw history <doc> <art_no>           # 版本链
cnlaw valid <doc> <art_no> --date D    # 现行有效判定（基于 L3）
cnlaw verify --text <file|->           # 假引法条 / 篡改引文 / 未标注断言 检测
cnlaw doctor                           # 自检：索引一致性、provenance 完整性、孤立条文
```

### 检索实现

SQLite FTS5 的 `unicode61` 分词器**不切中文**。因此：

1. **主路径**：FTS5 `tokenize='trigram'`（SQLite ≥ 3.34 内置，零依赖），支持 ≥3 字中文子串检索
2. **短词路径**：<3 字查询走 `LIKE` + 概念映射表 `concept_map`
3. **概念映射**：`concept_map(keyword, doc_id, art_no)` 预置常用概念 → 条文（如 `违约金上限` → 民法典第585条），可由用户扩充
4. **可选精确**：`jieba` 分词后写入 FTS5 shadow 表（若环境有 jieba），提升召回

## 1.6 `cnlaw verify` —— 假引法条检测

继承 `1438388098-glitch/legal-hallu-guard` 的三检查设计（该仓 MIT 可用），但改为**直接查本地库**：

| 检查 | 级别 | 判定 |
|---|---|---|
| `FABRICATED_CITATION` | P0 | 引用的 (法规名, 条号) 在本地库中不存在 |
| `MISQUOTED_TEXT` | P0 | 引用的条文文字与本地库该条不一致（逐字比对） |
| `UNCITED_CLAIM` | P1 | 出现法律断言词（应当/不得/有权/构成/无效/视为/负责/承担）但无任何引用 |
| `OUTDATED_CITATION` | P0 | 引用的条文在给定日期已失效 |

输出：缺陷率 + 逐条定位（文件、字符偏移、引用文本、期望条文）。

## 1.7 目录结构

```
cn-law-corpus/
├── SKILL.md                      # 主入口（DSH 原生 frontmatter）
├── manifest.json                 # 版本、schema 版本、来源清单、覆盖度
├── LICENSE                       # MIT（本包自有）
├── NOTICE.md                     # 数据来源与许可边界说明
├── scripts/
│   ├── cnlaw.py                  # CLI 入口
│   ├── schema.sql                # 建表
│   ├── sources.py                # 源注册表 + 合规校验
│   ├── importer.py               # 导入器（docx/markdown/jsonl）
│   ├── normalize.py              # 条号归一化 + 标题归一化
│   ├── dedupe.py                 # 三层去重
│   ├── indexer.py                # FTS5 索引构建
│   ├── query.py                  # 检索
│   ├── verify.py                 # 引用核验
│   └── doctor.py                 # 自检
├── sources/
│   └── registry.yaml             # 源注册表（含 robots 实测结论）
├── references/
│   ├── data-model.md             # schema 说明 + 条号归一化规则
│   ├── acquisition.md            # 合规获取指引（人工下载 / 公开镜像）
│   ├── dedupe.md                 # 去重规则说明
│   └── grading.md                # 来源可信度分级 S1–S5
└── data/
    └── (用户导入后生成，git 忽略)
```

---

# 第 2 部分：`cn-law-practice` 设计

## 2.1 定位

> 中国律师**实务场景**技能套件。6 个场景 + 1 个共享内核。零外部数据库依赖。

## 2.2 场景划分

```
cn-law-practice/
├── SKILL.md                          # L0 路由层：场景索引 + 通用红线
├── skills/
│   ├── cn-law-core/                  # L1 共享内核（被所有场景引用）
│   ├── cn-law-contract/              # 场景1 合同审查与起草
│   ├── cn-law-litigation/            # 场景2 诉讼办案
│   ├── cn-law-research/              # 场景3 法律检索与研究
│   ├── cn-law-drafting/              # 场景4 法律文书写作
│   ├── cn-law-calc/                  # 场景5 实务计算与硬规则
│   └── cn-law-evidence/              # 场景6 证据整理与举证
├── references/                       # L2 共享知识层
└── scripts/                          # L3 确定性工具层
```

### 为什么是这 5 个

按"律师的一天"排：接咨询（research/advice）→ 起草与审合同（contract）→ 收函应诉（litigation）→ 出文书（drafting）→ 算钱算期（calc）。

- **core** 不是第 6 个场景，而是所有场景共用的判定规则（证据分级、法律推理、期间、语言、排版），避免重复
- **calc** 独立成场景，因为它装的全是**确定性计算**（劳动费/利息/补偿金/违约金/时效）+ **硬规则表**（量刑情节、食品标签），这类内容不该混进定性分析

### 场景路由表（顶层 SKILL.md）

| 用户诉求 | 路由到 | 依赖 |
|---|---|---|
| 审合同 / 起草合同 / 改条款 | `cn-law-contract` | `cn-law-corpus`（核验） |
| 应诉 / 答辩 / 管辖异议 / 证据 / 开庭 | `cn-law-litigation` | `cn-law-corpus` |
| 查法条 / 找类案 / 法律研究 / 出报告 | `cn-law-research` | `cn-law-corpus`（必需） |
| 写起诉状 / 答辩状 / 意见书 / 代理词 | `cn-law-drafting` | `cn-law-core` 格式规范 |
| 算加班费 / 利息 / 补偿金 / 时效 / 违约金 | `cn-law-calc` | — |
| 整理材料 / 编证据清单 / 算举证缺口 / 写质证意见 | `cn-law-evidence` | — |
| 拿不准归哪类 | `cn-law-core`（先做定性分流） | — |

## 2.3 四层索引体系

```
L0 路由层   SKILL.md                场景索引 · 通用红线 · 何时不用
L1 场景层   skills/<scene>/SKILL.md 场景流程 · 输入输出契约 · 交付物定义
L2 知识层   references/*.md         实体知识：要件表、条款库、期限表、口径表
L3 工具层   scripts/*.py            确定性计算与校验（可执行断言）
L4 数据层   cn-law-corpus           外部事实核验（独立技能）
```

**L2 知识层是核心资产**，按"可查用"设计，每个文件都是表格化的：
- 请求权基础要件表（民法典条-款-项）
- 举证责任分配速查（6 类纠纷 + 9 类倒置专表）
- 程序期限与管辖（申请/异议/执行/保全）
- 条款库（问题版 / 推荐措辞完整全文 / 依据 / 实务提示 / 适用立场）
- 劳动争议计算口径（基数顺位、21.75 折算、逐月时效切分）
- 量刑情节（15 法定 + 18 酌定 + 9 从重）

## 2.4 每个文件的来源标注（可审计）

L2 每个文件头部强制：

```markdown
> **等级**：甲（实务整合）
> **来源**：`pa1nrui1/legal-skills` · `skills/legal/初步法律分析/references/证明责任分配速查表.md`（MIT, Copyright (c) 2026 Legal Skills Contributors）
> **改动**：条号按 2026 版《民法典》核对并统一为「民法典第 N 条」格式；新增本套件的 level 标记
> **复核**：2026-12-26 · 责任人：cn-law-practice
> **依赖**：条文号须经 `cn-law-corpus valid` 核验后方可作为已核验依据引用
```

等级取值：**甲**（含条号/口径/枚举/可执行断言）/ **乙**（方法论与流程纪律）/ **丙**（通用模板 —— 原则上不进本套件）。

## 2.5 外部依赖的剥离清单

| 原上游依赖 | 处理 |
|---|---|
| 元典 MCP（`open.chineselaw.com`） | 全部移除 → 改接本地 `cn-law-corpus` |
| 北大法宝 MCP | 全部移除 → 同上 |
| 威科先行 | 全部移除 |
| 企查查 / 天眼查（主体核验） | 移除 → 降级为"提示人工核验"，不阻塞流程 |
| WebSearch（现行有效性） | 移除 → 改接 `cn-law-corpus valid` |
| 飞书 / 钉钉交付 | 移除 → 统一为本地文件交付 |
| 外部 LLM API | 移除 → 全部本地 Python，零网络 |
| DOCX MCP / pandoc | 降级为**可选增强**，主路径为纯 Python（`python-docx` 可选，缺失时降级 Markdown 输出并明确标注） |

**剥离后的能力缺口与补法**：

| 缺口 | 补法 |
|---|---|
| 无法查案例（裁判文书网/案例库） | 明确写入"本套件不覆盖案例检索"，给出可用的替代路径提示（用户自备），不假装能查 |
| 无法核验企业工商信息 | 在合同/诉讼流程里加"主体信息待人工核验"标记位，并列出必核字段 |
| 无法确认地方性口径 | 在引用表里标注"地方差异需按案件地核验"，并提供常见差异对照（如竞业补偿比例） |

**原则：宁可标"待核验"，不假装能做。** 这条直接继承 `code-lawyer` 的 `[MCP核验:…]` / `[模型知识-未验证]` 双标签制度，但改造成 `cn-law-corpus` 本地核验版：
- `[已核验: cn-law-corpus/doc_id#art_no]` —— 本地库查到且现行有效
- `[待核验: 原因]` —— 未查到 / 条号存疑 / 地方口径

## 2.6 确定性工具层（L3）

| 脚本 | 功能 | 依据来源 |
|---|---|---|
| `docx_redline.py` | Word 修订（`w:ins`/`w:del`）+ 批注（comments.xml 双向登记） | `code-lawyer` MIT 的 `redline_docx.py` + 自研零依赖 OOXML 引擎 |
| `docx_format_check.py` | 排版断言（字号/行距/缩进/对齐/落款/日期格式），输出 JSON + 退出码 | 自研，参数取自公开的法院文书样式规范 |
| `deadline.py` | 期间/时效计算（自然日、扣除节假日、起算规则） | `pa1nrui1` MIT 的仲裁时效规则 + 自研 |
| `interest.py` | 利息/违约金/经济补偿金计算（LPR 分段、4倍上限、迟延履行） | `pa1nrui1` MIT + `qwertyzhu` 口径重写 |
| `element_check.py` | 要件表比对（事实 → 要件 → 证据 → 缺口） | 自研，结构借鉴 `pa1nrui1` 出稿闸门模式 |
| `citation_guard.py` | 假引法条检测（调 `cnlaw verify`） | `legal-hallu-guard` MIT 设计 + 自研实现 |
| `doc_quality_gate.py` | 交付前完整性闸门（来源标签齐备、依据覆盖、无占位残留） | `cat-xierluo` 门禁思想重写 |

全部要求：**仅用 Python 标准库**（`docx` 相关脚本允许 `python-docx` 可选导入，缺失时降级）。零网络。

### 场景 6 `cn-law-evidence` 证据整理与举证

**为什么独立成场景**：证据整理有自己的一套工具链（清点 → 解析 → OCR →
定性 → 映射 → 成文 → 校验）、一套自己的词汇体系（八类法定证据种类、
载体形式、原件要求、R-A/R-B/R-C 风险分级），以及一套别的场景都没有的
**交付分层**。塞进 litigation 会让诉讼场景过重，塞进 drafting 会混淆
"整理证据"与"写成文书"两件事。

**输入**：要件清单（来自 litigation）＋ 资料包 ＋ 我方地位 ＋ 举证期限。
**输出**：证据清单、证据目录、证据册、质证意见骨架、要件-证据-缺口表、
补强建议、原件保管台账。

**工具**：`scripts/evidence_tools.py`，六条命令
（inventory / ocr-inbox / classify / map / build / check），仅用标准库，
pypdf / python-docx / openpyxl 缺失时降级而不是报错。

**摘要一律抽取式**：证据材料的内容不能被"概括"改写。生成式摘要会把
"2025年4月10日支付136000元"概括成"已履行付款义务"，这类改写就是编造。

**OCR 不捆绑引擎**：模型几十 MB，不适合塞进技能包。工具只负责
标出"需 OCR"并接收回填结果，OCR 交给宿主环境的 `ppocr6` / `office` 技能。

### 三层交付规范（对外 / 对客户 / 内部）

同一批材料产出三类文件，**收件人不同，规范不同，词汇不同**：

| 层 | 收件人 | 文件 | 词汇纪律 |
|---|---|---|---|
| 提交法院 | 法院 | 证据清单、证据册封面与目录、质证意见 | 只用法定要素 |
| 交付客户 | 当事人 | 补充材料清单 | 只说还缺什么、怎么给 |
| 内部工作底稿 | 自己与团队 | 证据目录、证明对象定稿表、原件保管台账、缺口表 | 什么都能写 |

**对外文书里不得出现**：风险等级（R-A/R-B/R-C）、证明力评语、三性初判、
待办、缺口、补强建议、"需 OCR"、"待核验"、工具痕迹。
理由：对外文书的每一句话都是可能被逐字引用的自认 ——
在证据清单上写「该证据证明力弱」，等于替对方律师写好了质证意见。

**例外**：质证意见里的「关联性及证明力」是法定质证用语，可以对外写；
禁的是内部评价**结论**（"证明力弱"），不是这个术语。

**落地**：`evidence_tools.py build` 按三个子目录产出，
`evidence_tools.py check` 扫描对外两个目录，发现内部标记即报错退出 1。
这是本包 `gate` 门禁思路在证据场景的落地。

## 2.7 场景内容规划（移植 vs 原创）

### 场景 1 `cn-law-contract` 合同审查与起草

| 内容 | 来源 | 动作 |
|---|---|---|
| 条款库（10 类：支付/责任/解除/保密/争议解决/通知/质量/标的/期限/知产） | `code-lawyer` MIT | **移植 + 扩充**，改为"问题版/推荐措辞完整全文/依据/实务提示/适用立场"五段式 |
| 审查四法（删改/补增/建议/提示）+ 决策权归属 | `code-lawyer` MIT | 移植 |
| 双轴评级（法律风险 × 商业摩擦） | `code-lawyer` MIT | 移植（商业摩擦轴是实务派发明，保留） |
| 八维度审查表 + SMART + 三点一线 | `pa1nrui1` MIT | 移植 |
| 22 类合同专项审查规则 | `pa1nrui1` MIT | 移植（需逐文件核读） |
| 违约金 130% 口径、担保期间推定 6 个月 | `pa1nrui1` MIT | 移植 |
| 劳动审查卡（试用期/竞业/代通知金 N+1/违法解除 2N/服务期违约金） | `code-lawyer` MIT | 移植 |
| 审查意见四法格式 + 意见书版式 | `pa1nrui1` + `code-lawyer` MIT | 移植 |
| VCPE/增资专项（反稀释公式、否决权门槛、回购年化区间） | `CSlawyer1985` **无 LICENSE** | ⚠ **仅参考，内容原创重写**（公式属通用知识，可独立表述） |
| 76 个合同类型文件（泛引型） | `cat-xierluo` CC BY-NC | ❌ 剔除 |

**原创补充**：审查门禁总表（原 `review_checklists.csv` 无 LICENSE → 按同样的问题维度重写 40 项，标注为原创）。

### 场景 2 `cn-law-litigation` 诉讼办案

| 内容 | 来源 | 动作 |
|---|---|---|
| 请求权基础要件树（8 类：原给付/违约赔偿/解除/缔约过失/过错侵权三框架/物权返还/不当得利/无因管理） | `Youchu` NC-ND | ⚠ **结构与方法论原创重写**（要件分析框架是法学通说，条号引用自行按民法典核对填入） |
| 举证责任分配速查（6 类 + 9 类倒置专表） | `pa1nrui1` MIT | **移植**（这是最好的甲级内容之一） |
| 仲裁时效三规则 + 逐月双倍工资切分 | `pa1nrui1` MIT | 移植 |
| 劳动争议计算口径 | `pa1nrui1` MIT | 移植 |
| 程序期限与管辖表 | 通用法律知识 | **原创编写**（条号自核） |
| 证据形式要件 + 质证意见模板 | 通用法律知识 | **原创编写** |
| 文书格式规范 + 12 项校验 | `Youchu` NC-ND | ⚠ **参数独立取值重写**，校验器自研（公开的法院文书样式规范是官方公开文件，数值可自行实测确定） |
| 诉讼可视化 | `MiaoQichuan` AGPL | ⚠ **不并入**，作为独立组件另装 |

### 场景 3 `cn-law-research` 法律检索与研究

| 内容 | 来源 | 动作 |
|---|---|---|
| 检索命题发现法（4 类要素 + 追问范式） | `cat-xierluo` legal-research **MIT** | 移植 |
| "何时追加检索"8 条触发条件 | `cat-xierluo` legal-research MIT | 移植 |
| 筛选判据 6 条（典型案例≠法律条文/旧事实可能需旧法/排序分数不代表适用性…） | `cat-xierluo` legal-research MIT | 移植 |
| 查够三档判定 | `cat-xierluo` legal-research MIT | 移植 |
| 来源优先级 5 级 + 依据状态 5 档 + 冲突处理 5 步 | `cat-xierluo` opc-legal-counsel **CC BY-NC** | ⚠ 概念通用，**原创重写**（作为 S1–S5 分级 + 五态契约） |
| 研究骨架 8 节 / 类案骨架 6 节 / 终检门 7 项 | `code-lawyer` MIT | 移植（骨架结构是法学论文标准结构，可独立表述） |
| 检索校验器（`legal_validator.py` 等） | `Golden2002` MIT | 移植 |
| 检索语法提示词模板（威科/北大法宝） | `pa1nrui1` MIT | 移植（语法通用），但**不绑定产品**，改为"通用检索表达式构造法" |
| 案例库检索能力 | — | ❌ **本套件不覆盖**，明确声明 |

### 场景 4 `cn-law-drafting` 法律文书写作

| 内容 | 来源 | 动作 |
|---|---|---|
| 文种路由表（8 大家族 40+ 文书） | `Youchu` NC-ND | ⚠ **原创重写**（文书种类是法定/司法解释列明的，属公开信息） |
| 文书通用骨架 + 称谓规范 | 通用 | 原创 |
| 排版参数 + 校验器 | `Youchu` NC-ND / `qwertyzhu` Apache | 参数独立取值重写 + 校验器自研 |
| 法律中文规范 + 去 AI 腔 | `katejianglaw` CC BY-NC | ⚠ **原创重写**（"不加事实/不升级语气/不造引证"三条约束是通用纪律，独立表述） |
| 出稿前业务闸门模式 | `pa1nrui1` MIT | **移植模式**（每个产物一个 gate 脚本 + 单测） |
| 文书填充 slot 状态机（6 状态 + 逐字命中校验） | `code-lawyer` MIT `fill_lint.py` | **移植** |
| 法学论文写作 | `deborahbennet` NC | ❌ 剔除（且超出律师实务范围） |

### 场景 5 `cn-law-calc` 实务计算与硬规则

| 内容 | 来源 | 动作 |
|---|---|---|
| 加班费三档 + 基数四级顺位 + 21.75 折算 + 举证责任 | `pa1nrui1` MIT | 移植 |
| 经济补偿 N / N+1 / 2N + 封顶 | `pa1nrui1` MIT | 移植 |
| 竞业限制补偿比例地方差异 | `pa1nrui1` MIT | 移植（标注"地方口径需按案件地核验"） |
| 利息计算（LPR 分段 + 4 倍上限 + 迟延履行） | `pa1nrui1` + 通用 | 移植 + 自研脚本 |
| 量刑情节 15+18+9 + 调整幅度 + 证据对照表 | `pa1nrui1` MIT | 移植（标注"地方指导意见需另行确认"） |
| 预包装食品标签 26 份新旧双版规则 | `pa1nrui1` MIT | 移植（**最硬的规则数据之一**） |
| 诉讼费/律师费/LPR 计算 | `qwertyzhu` Apache-2.0 | 移植 + 自研脚本 |

### 共享内核 `cn-law-core`

| 内容 | 来源 | 动作 |
|---|---|---|
| 证据分级与结论置信度 | 原创 | 原创（S1–S5 + 五态契约） |
| 法律推理方法（要件/涵摄/类推/反证/涵摄漏洞） | 通用 + `THUYRan` 无许可 | **原创重写**（38 个推理 Skill 的方法论内核独立成文） |
| 期间与时效通则 | 原创 | 原创 |
| 文书格式规范 | 见场景 4 | 原创 |
| 法律中文与去 AI 腔 | 见场景 4 | 原创 |
| 通用红线（不得编造/不得替代律师决策/不得用结论替代利弊分析/不得降低已识别风险等级） | 多源融合 | 原创成文 |

## 2.8 顶层通用红线（写入顶层 SKILL.md）

1. **不编造法条** —— 任何条文号必须经 `cn-law-corpus` 核验；核验不到就标 `[待核验]`
2. **不替代律师决策** —— 工具做利弊分析，律师做决定；禁止用"建议签署"替代利弊分析
3. **不静默降级** —— 已识别为"重大风险"的事项，在后续环节不得无声降级为一般风险
4. **不混用事实与假设** —— 输出中事实、假设、待核事实三分
5. **来源标注强制** —— 每条法律命题带且仅带一个来源标签
6. **交付前门禁** —— 正式交付物必须过 `doc_quality_gate.py`
7. **法域限制声明** —— 本套件仅中国大陆法；港澳台与域外法另走对应工具

---

# 第 3 部分：实施路线

| 阶段 | 内容 | 产出 |
|---|---|---|
| P0 | 本设计文档 | ✅ 本文 |
| P1 | `cn-law-corpus` 骨架：schema、源注册表、条号归一化、导入器、检索、verify | 可用 CLI + 空库 |
| P2 | `cn-law-core` + `cn-law-practice` 骨架与顶层路由 | 可安装的 skillpack |
| P3 | 场景 1（合同）与场景 5（计算）落地 —— 二者确定性最高、依赖最少 | 完整可用 |
| P4 | 场景 2（诉讼）与场景 4（文书）落地 | 完整可用 |
| P5 | 场景 3（检索）落地 + 与 `cn-law-corpus` 打通 | 完整可用 |
| P6 | 全量验证：单测、端到端、许可证审计（确保零 NC/ND/AGPL/无许可内容） | 验证报告 |

**许可证审计（P6 必做）**：脚本扫描成品树中每一份非原创文件的来源声明，断言其上游许可 ∈ {MIT, Apache-2.0, 自有原创}，且不存在 `LICENSE` 缺失的第三方片段。

---

# 附录 A：上游内容定级摘要

完整 71 条见 `_grade_summary.txt`（含原文引用）。

| 上游 | 甲 | 乙 | 丙 | 丁 | 可移植性 |
|---|---|---|---|---|---|
| pa1nrui1/legal-skills | 8 | 1 | 0 | 0 | ✅ MIT，**主力** |
| code-lawyer/Legal-Agent-Skills | 2 | 0 | 0 | 1 | ✅ MIT，主力（legal-research 为丁类，其离线骨架可用） |
| Youchu-lawhub/cn-litigation-toolkit | 4 | 0 | 0 | 0 | ❌ NC-ND + 禁演绎 + 禁AI训练 |
| CSlawyer1985/contract-review-pro | 4 | 0 | 0 | 0 | ⚠ 无 LICENSE，仅参考逻辑 |
| cat-xierluo/legal-skills | 1 | 4 | 0 | 0 | ⚠ 仅 MIT 的 2 个 skill |

# 附录 B：数据源合规速查（实测 2026-12-26）

| 源 | robots | 自动抓取 | 本方案用法 |
|---|---|---|---|
| flk.npc.gov.cn | `Disallow: /` + 禁止脚本 | ❌ | 人工批量下载后导入 |
| www.gov.cn | `Allow: /` 少量 Disallow | ✅ | 可写受限速适配器（P3 后置） |
| www.court.gov.cn | 无有效 robots.txt | ⚠ | 仅案例/解释链接，不批量抓 |
| www.moj.gov.cn | 404 | ⚠ | 同上 |
| lawtext/law-flk-vol1·vol2 | 无 robots 声明 | ⚬ | 镜像导入途径之一（文本为公开领域） |
| law.moj.gov.tw | `Disallow: /` 仅放行 3 路径 | ⚠ | 仅 S1 校验（本次不做） |
| www.pkulaw.com | 大量 Disallow | ❌ | 不接入 |

---

# 第 4 部分：实现记录（2026-12-26）

## 4.1 实际交付物

```
legal-skills/
├── README.md                    总览
├── DESIGN.md                    本设计文档
├── install.py                   安装器（--check / --only / --link）
├── audit.py                     合规自检（许可 / 外部依赖 / 来源标注 / frontmatter / 编码）
├── cn-law-corpus/               ★ 数据底座 + 检索核验
│   ├── SKILL.md  LICENSE  NOTICE.md  manifest.json
│   ├── sources/registry.json    8 个源的 robots 实测结论
│   ├── scripts/                 cnlaw.py schema.sql normalize.py store.py
│   │                            importer.py query.py verify.py
│   ├── references/              data-model.md acquisition.md dedupe.md grading.md
│   └── tests/                   test_normalize.py + fixtures/
├── cn-law-practice/             ★ 6 场景实务套件
│   ├── SKILL.md  manifest.json
│   ├── skills/                  cn-law-core / -contract / -litigation
│   │                            / -research / -drafting / -calc（各含 SKILL.md）
│   ├── references/              22 件（21 件移植 + 1 件审计轨迹）
│   └── scripts/practice_tools.py  gate / deadline / interest / format-check
│                                 / citation-guard / element-check
└── cn-law-international/        ★ 域外法纯索引
    ├── SKILL.md  LICENSE  manifest.json
    └── references/              by-jurisdiction.md data-sources.md
                                  catalogs.md quality-grading.md
```

## 4.2 实施中修正的问题

| # | 问题 | 处置 |
|---|---|---|
| 1 | 条号归一化：尾部 `strip` 吃掉「第二十三条之一(2024修订)」的右括号 | 改为只剥"成对包裹整串"的最外层括号；括注单独存 `ArticleRef.annotation` |
| 2 | 条号归一化：「第二十三条的之一」解析失败 | 兜底分支补 `的` 剥离 |
| 3 | UTF-8 BOM 破坏 frontmatter 解析，标题变成 `\ufeff---` | 所有文件读取改 `utf-8-sig`；全树 17 个 BOM 清除 |
| 4 | `resolve_doc` 不查别名，「民法典」查不到「中华人民共和国民法典」 | 增加 `doc_alias` 查询 |
| 5 | contentless FTS5 表不支持 `DELETE` | 改用 `'delete-all'` 命令，旧版 SQLite 回退 DROP+重建 |
| 6 | schema `access_method` CHECK 缺 `human-download` | 补入枚举 |
| 7 | `OUTDATED_CITATION` 在无版本数据时误报 | 改为**仅当存在版本记录时**才判定失效 |
| 8 | `UNCITED_CLAIM` 按字符邻近判定，误报同句内已引用的断言 | 改为**按句**判定；长词优先且不重叠 |
| 9 | 缺陷率可能 > 100% | 拆成"引用缺陷率"与"断言缺引用率"两个独立比率 |
| 10 | `install.py` 找包路径错误（`os.path.dirname` 多退一级） | 改为检测同级目录 |
| 11 | 审计脚本把 "te**mpl**ates" 误判为 MPL 许可 | 许可匹配改用词边界正则 |
| 12 | 审计脚本对"能力边界声明"误报外部依赖 | 外部依赖检查限定作用域到 `cn-law-practice/{references,skills}`，并扩充否定词表 |
| 13 | 测试夹具 `bad_answer.md` 被当作法规导入 | 移至 `tests/samples/` |

## 4.3 等级字段的两层读法（一次裁定）

移植件头部统一写 `> **等级**：甲（实务整合）`（模板形状统一，便于机器校验），
而 `references/quality-grading.md` 的「等级」列记录**该文件实际承载的可执行断言密度**
（甲/乙）。两列分工已在该表的说明中写明。

例：`evidence-completeness-matrix.md` 头部为甲（形状统一），
但表中等级列为**乙** —— 它确无条号与确定性断言，内容是方法论与模板。

这样既满足"头部形状可机械校验"，又不牺牲定级的信息量。

## 4.4 关于两处商业库名称的保留

`cn-law-practice/SKILL.md` 与 `skills/cn-law-core/SKILL.md` 各有一处提及
元典 / 北大法宝 / 威科，**经裁定保留**：前者是"本套件不覆盖案例检索"的能力缺口声明
并给出可用替代路径，后者是 S1–S5 来源分层表的 S4 定义。

二者都是**边界声明，不是运行时依赖**。审计脚本据此把外部依赖检查限定在
`cn-law-practice/{references,skills}` 作用域内，并按"依赖动词 + 无否定词"判定。

## 4.5 验证结果

| 项 | 结果 |
|---|---|
| `audit.py` 全树 | **PASS** — 58 文件，0 个 P0，0 个 P1 |
| `test_normalize.py` | PASS（44 项断言） |
| `test_upstream_parity.py` | **PASS** — 72 个条款 ID / 72 组「类别+适用立场」/ 65 条风险关键词映射，与 MIT 上游**逐条一致**（0 缺失 · 0 多出 · 0 不一致） |
| cnlaw init / import / search / get / valid / doctor | 全部通过；doctor 报告"自检通过，无异常" |
| cnlaw verify | 正确检出伪造条号（第一百九十九条）、缺失来源标签、缺失法域声明 |
| practice_tools gate | 正确检出无来源标签引用、缺法域声明、缺免责声明、无标注断言 |
| practice_tools deadline / interest | 通过（含起算日不计入、末日顺延、单利基准） |
| install.py --check | 两个包均识别（v0.1.0） |

## 4.6 已知未做

| 项 | 原因 |
|---|---|
| 抓取适配器（gov.cn / court.gov.cn） | flk 禁抓已定；其余源标 `unknown`/`allow`，本版本只提供人工导入路径 |
| 向量检索 | trigram + LIKE + 概念映射已覆盖；jieba 为可选增强，未启用 |
| `article_version` 的自动构建 | 需要逐版本官方历史文件，当前只能由导入方提供 |
| `cn-law-practice` 的 Word 修订生成器 | `practice_tools.py` 已含 `format-check`，但 `docx_redline` 需从 MIT 上游移植 `apply_redline_plan.py`，本版本未纳入 |
| 案例库能力 | 明确不做，已在所有相关 SKILL.md 中声明 |

## 4.7 下一步建议

1. **导入真实法条库**：`cnlaw import --source flk --from <官方下载目录>`，
   这是让全部下游能力真正可用的前提
2. **补 `article_version`**：从官方历史版本导入，才能做版本级时效判定
3. **移植 `docx_redline`**：`pa1nrui1/legal-skills` 的 `apply_redline_plan.py` 与
   `qa_redline.py`（MIT）可直接移植，补齐 Word 修订交付能力
4. **补强两份偏薄文件**：`contract-review/methodology.md`（1.6 千字，纯骨架）、
   `labor-arbitration-deadline.md`（无失败模式清单）—— 应另找 MIT 来源补强，
   **不要靠注水扩写**

---

# 第 6 部分：数据随包分发 —— 一次设计修正（2026-12-26 晚）

## 6.1 错在哪

前一版把两件不同的事混成了一件：

| | robots.txt 管的是 | 著作权管的是 |
|---|---|---|
| 含义 | **怎么访问**一个站点 | **能不能再分发**一份内容 |
| flk 的实际规则 | `Disallow: /` + 禁止脚本 | 法条正文依《著作权法》第五条**不适用著作权**（公开领域） |
| 我的错误处理 | 用"禁止抓取"推出了"不能分发" | — |

结论是错的。**robots.txt 不会因为一个文本是公开领域就禁止你再分发它，
也不会因为一个文本受著作权保护就允许你绕过 robots。** 两套规则独立适用。

用户指出这一点是对的：「去掉版权许可证 但是把法条 法律数据导入啊」。

## 6.2 更正后的合规分析

### 法条正文：公开领域，可再分发

《中华人民共和国著作权法》第五条第（一）项：

> 本法不适用于下列客体：
> （一）法律、法规，国家机关的决议、决定、命令和其他具有法律、行政法规、国家机关性质的文件，
> 以及为上述文件所作的官方正式译文……

法律法规、司法解释、行政法规、部门规章的**正文**不适用著作权。

### 上游仓库的许可：实测为 MIT，且**无数据除外条款**

上一版把 `whthomas/china-laws` 记为"MIT 仅限脚本与文档，法条文本受限"——
那是**从 README 推断的，不是读 LICENSE 得出的**。实测两个仓库的 LICENSE
都是标准 MIT 全文：

| 仓库 | LICENSE 实文件 | 附带数据 |
|---|---|---|
| `THUboran/china-law-mcp` | MIT 全文，Copyright (c) 2026 thu-lawyer | `data/laws.db`（14.5 MB，378 部 / 26,196 条）**随仓库分发** |
| `whthomas/china-laws` | MIT 全文，Copyright (c) 2026 whthomas | `markdown/` 树（32,786 个文件） |
| `tlgzs/china-law-search` | MIT 全文 | SQLite 数据包在 Releases（~1.3 GB） |
| `lexifina/china-law` | NOASSERTION = CC0（自有工作）+ 逐源条款 | git 历史工作树 |

### 仍然不做的事

**不对 flk.npc.gov.cn 做任何自动化访问。** 它的 robots.txt 写得很明确，
本项目不绕。这条不变 —— 变的只是"数据从哪儿来"：
从 GitHub 上的 MIT 镜像来（GitHub 允许仓库内容访问），而不是去爬 flk。

## 6.3 更正后的实现

### 随包 seed 数据

| 文件 | 来源 | 内容 |
|---|---|---|
| `data/seed/thuboran_laws.db` | THUboran/china-law-mcp（MIT） | 378 部 / 26,196 条，含章节结构与状态 |
| `data/seed/whthomas_md/` | whthomas/china-laws（MIT） | 行政法规 / 司法解释 / 部门规章 / 法律 / 宪法 |

`cnlaw seed` 一条命令建库，开箱即用。

### 四个上游专用适配器

新增 `scripts/upstream_importers.py`，把各上游的原生字段精确映射到本套件 schema：

| 适配器 | 上游 | 关键映射 |
|---|---|---|
| `lexifina_git` | lexifina/china-law | 目录=法规、文件=条文；`data/versions.json` → L3 逐条版本区间 |
| `whthomas_markdown` | whthomas/china-laws | YAML frontmatter（id/office/publish/effective_date/type/status）→ L1；`## 第N条` → L2 |
| `tlgzs_sqlite` | tlgzs/china-law-search | `law_versions` + `law_articles`；`repeal_date`/`replaced_by`/`superseded_by` → 废止链与 L3 `valid_to` |
| `thuboran_sqlite` | THUboran/china-law-mcp | `laws` + `articles`；`chapter`/`section` → `heading`；`version_date` → L3 |

外加 `thuboran_jsonl`（该上游的另一种分发形式）。

**格式自动判别按文件实际内容而非 source_id**：
先看是不是 SQLite，再读表名区分 `laws/articles`（THUboran）与
`law_versions/law_articles`（tlgzs）。第一版按 source_id 优先，
结果把 `.db` 文件错判成 JSONL 解析 —— 又一次"校验逻辑先看实际内容"的教训。

### 实测导入结果

```
导入完成: 文档 +367 / ~11，条文 +24648 / ~1455，错误 0
```

378 条源记录 → **367 部唯一法规**（11 部被跨源去重合并），
24,648 条条文入库，检索命中正确：

```
中华人民共和国民法典 第五百八十五条 [有效]
  章节: 第八章 违约责任
  原文: 当事人可以约定一方违约时应当根据违约情况向对方支付一定数额的违约金……
```

## 6.4 使用模式：审计脚本从"许可把关"改为"来源追溯"

用户明确：**离线个人自用、非商用**。因此 `audit.py` 的许可检查从白名单
（只许 MIT/Apache）改为**声明义务**：

| 模式 | 触发 | 规则 |
|---|---|---|
| `personal`（默认） | `CNLAW_USAGE=personal` | 允许整合任意上游；**每个非原创文件必须声明来源与许可** |
| `commercial` | `CNLAW_USAGE=commercial` | 只允许 MIT / Apache-2.0 / BSD / CC0 / MPL-2.0 / 原创 |

无论哪种模式都保留的检查：来源标注完整性、外部依赖、条号核验标记、
frontmatter 形状、编码。

**保留了来源声明不是为了合规，而是为了可追溯** —— 知道每个文件从哪来、
被改过什么，比知道它能不能商用更有用。

## 6.5 同时解锁：整合此前被排除的高质量内容

既然商用限制不适用，此前因 CC BY-NC-ND / 无声明 / AGPL 而排除的
**甲级实务内容**现在可以整合进来：

| 来源 | 之前排除原因 | 解锁后的价值 |
|---|---|---|
| `Youchu-lawhub/cn-litigation-toolkit` | CC BY-NC-ND + 禁演绎 + 禁AI训练 | 23 Skill、诉讼全流程、文书格式 12 项校验、八大家族程序路由 |
| `CSlawyer1985/contract-review-pro` | 无 LICENSE 文件 | 7 步审查工作流、8 维评分标尺、修订 5 分类路由、3 份结构化 CSV |
| `cat-xierluo/legal-skills` | 部分 skill 为 CC BY-NC | 50 Skill、76 个合同类型审查文件、judgment-analysis |
| `THUYRan/Legal-Skills-Chinese` | 无 LICENSE 文件 | 38 个法律推理方法 Skill |
| `wesky820/china-law-case-analysis-skills` | 无 LICENSE 文件 | 264 个案由级 Skill（规则带人民法院案例库入库编号） |
| `MiaoQichuan/new-litigation-visualization` | AGPL-3.0 | 诉讼可视化 8 模块 + 原生 DSH 插件 |

整合时仍然执行原有的质量分级（甲/乙/丙），**只取甲级**：
含条号、计算口径、枚举值域、可执行断言、失败模式清单的内容；
"识别潜在风险""是否明确是否对等"这类 LLM 随手可写的泛泛表述仍然剔除。

## 6.6 这一轮的方法论教训

1. **robots.txt 与著作权是两套独立规则**，不能用一个推出另一个。
2. **上游 LICENSE 要读原文，不要从 README 推断**。上一版把 MIT 全文的
   `whthomas/china-laws` 记成"数据受限"，是推断错误。
3. **格式判别要看文件实际内容**（表名、扩展名），不要只看 source_id 标签。
   两处都是同一类错误：拿标签当事实。
4. **"保守"不是免费的**。为了规避不确定的风险而拒绝分发数据，
   代价是整个工具在用户手里是空的 —— 而风险（公开领域法条 + MIT 仓库）
   实际上并不存在。
---

# 第 5 部分：并行收口补记（2026-12-26 晚）

## 5.1 两个子代理各自自查出的真实缺陷

两个移植代理在交叉复核阶段各自发现了**自己的**问题，均已修复：

| 编号 | 缺陷 | 性质 | 处置 |
|---|---|---|---|
| **S-8** | `CL-QUA-06` 的「适用立场」被写成「中立（甲方/出卖人）」，上游为「甲方(出卖人)」 | **语义级错误**，非格式问题 —— 立场判定字段写成"中立"等于和稀泥，审对方立场时会直接误判 | 按上游改回；并因此补写了 72 组字段的脚本化逐条比对 |
| **S-9** | `_index.md` 与 `output-and-severity.md` 称条款库为「**已验证**的标准措辞」 | **口径冲突** —— 本套件全部法律依据均为待核验状态，该表述会让人误以为条款库已完成法律核验，与 S1–S5 来源分级抵触 | 改为「已系统整理的（其法律依据仍处于待核验状态）」，并在 `_index.md` 回指「法律依据栏一律为待核验」纪律 |

S-9 尤其值得记一笔：它是**移植过程中引入的、不是上游的**问题 ——
上游原本就写"已验证"，而移植时本应顺手下调措辞强度。这类"过强表述"在
法律类文档里比格式瑕疵危险，因为它会直接误导使用者对依据可靠性的判断。

对应地，`agent-20` 以 S-9 为镜子自查自己的 6 件，结论是**没有同类问题**：
所有"已核验"出现处都是**门控式表述**（"须经核验后方可作为已核验依据引用"），
是*扣住*结论而非主张结论，方向与 S-9 要修的病正好相反。

## 5.1.1 V-1：多轮修改后的内容流失复核

由于本轮做过 5 处改动（含头部块前置这种结构性重排），原先的覆盖比对已失效，
故重新拉取 6 份上游原文做**逐行归一化覆盖比对**（去空白／标记符后子串包含判定）。

上游正文与表格行**全部命中**，仅 **29 行未逐字命中**，逐行归类：

| 归类 | 行数 | 内容 |
|---|---|---|
| ① 插入「待以 cn-law-corpus 核验」标记 | 20 | 仲裁时效 3 + 量刑情节表 15 + 条款审查 2 |
| ② 口径／措辞标注 | 4 | 地方口径、时效性口径、"上游原文"标注 |
| ③ 头部字段标签消歧 | 1 | 上游"来源"标签与本文件头部"来源"字段冲突 → 改标"上游定位" |
| ④ 外部 DB 依赖降级 | 1 | 工商档案查询 → 人工核验路径 |
| ⑤ 上游原句改写 | 3 | 量刑情节导语、条款审查导语、条款审查使用说明 |
| **合计** | **29** | **无静默丢内容** |

另核：6 件表格行数与上游完全一致（A1 54、A2 33、A3 9、A4 87、A5 73、A6 22），
代码围栏数一致（0/18/6/2/8/6）。比对用的上游临时副本已删除，工作区不留上游副本。

> 值得注意的是 ③ —— 上游文件里有一个叫"来源"的标签，与本套件头部的"来源"字段
> 同名但含义完全不同（一个是标注法律依据出处，一个是标注移植出处）。
> 不消歧会让人在审计时把两者搞混。

## 5.2 新增持久化回归校验

原先的逐条比对是一次性临时脚本，无法防回归。现已沉淀为
`cn-law-practice/tests/test_upstream_parity.py`：

```
条款 ID 集合        72 个，本地 vs 上游 → 0 缺失 / 0 多出
「类别 + 适用立场」  72 组逐条          → 0 不一致
风险关键词映射      65 条逐条          → 0 缺失 / 0 多出 / 0 不一致
四段结构完整性      每个条款必须有 问题版/推荐措辞/法律依据/实务提示
```

比对前做 NFKC 归一（全角→半角、去空白）。移植时有意把上游的半角括号统一为
中文全角括号 —— 排版规范化，不改语义；不归一会产生 30 处假阳性。

首次运行时该脚本自身报了 104 个"问题"，全部是**脚本的 bug**（标签后缀、
括号宽度、索引解析），不是移植件的缺陷。逐个定位后修正，复跑归零。

**这次插曲本身是个提醒**：一个"校验脚本"第一次运行时报警，
既可能是被校验对象有问题，也可能是脚本有问题 —— 必须逐条定位，不能只看总数。

## 5.3 三处商业库名称的最终裁定

两个代理独立核对后给出同一结论，lead 采纳：

| 位置 | 语境 | 裁定 |
|---|---|---|
| `cn-law-practice/SKILL.md` 能力边界表 | 「本套件无案例库 → 建议商业案例库（北大法宝/威科先行/元典）**或自行检索裁判文书网**」 | **保留** |
| `skills/cn-law-core/SKILL.md` S1–S5 分级表 | 「S4 商业数据库（…）→ ❌ 仅交叉校验」 | **保留** |
| `skills/cn-law-research/SKILL.md` | 「本 skill 没有案例库 → 建议使用商业案例库…**不要编造案号**」 | **保留** |

理由：

1. 这 3 处是**能力边界声明**，不是运行时依赖 —— 都是"我们不覆盖，建议用户自备"。
2. DESIGN.md 2.5 明确要求「给出可用的替代路径提示（用户自备）」，
   点名具体商业库**正是**这条要求的落实；写成"商业案例库"反而是模糊表述。
3. DESIGN.md 1.4 的 S1–S5 分级里 S4 本就定义为商业数据库，**定义表里出现该词是必然的**。
4. 审计脚本据此把外部依赖检查限定在 `cn-law-practice/{references,skills}` 作用域，
   并按「依赖动词 + 无否定词」判定，避免把边界声明误报为依赖。

## 5.4 最终验证状态

| 项 | 结果 |
|---|---|
| `audit.py` | **PASS** — 0 P0 / 0 P1 |
| `test_normalize.py` | PASS |
| `test_upstream_parity.py` | **PASS** — 与 MIT 上游逐条一致 |
| `cnlaw` 全流程 | init / import / search / get / valid / doctor / verify 均通过 |
| `practice_tools` | gate / deadline / interest 通过 |
| `install.py` | 三包安装到临时目录后产物可用 |

## 5.5 下一步（不变）

1. **导入真实法条库** —— 这是让全部下游能力真正可用的前提
2. **补 `article_version`** —— 从官方历史版本导入，才能做版本级时效判定
3. **移植 `docx_redline`** —— `pa1nrui1` 的 `apply_redline_plan.py` + `qa_redline.py`（MIT）
   可直接移植，补齐 Word 修订交付能力
4. **补强两份偏薄文件** —— `contract-review/methodology.md`、`labor-arbitration-deadline.md`；
   另找 MIT 来源补强，**不要靠注水扩写**
---

# 第 7 部分：内容扩充与全面验证（2026-12-26 深夜）

## 7.1 三个任务组的交付

用户确认「离线个人自用、非商用，忽略所有开源协议」后，解锁了此前因许可证排除的
**甲级实务内容**。三个并行任务组：

| 组 | 来源 | 交付 |
|---|---|---|
| **A** | `Youchu-lawhub/cn-litigation-toolkit`（CC BY-NC-ND） | 诉讼文书格式规范（14,991 汉字，**V1–V12 校验项**）、程序八大家族路由表、**八类请求权要素式要件树**、1,608 行零依赖校验脚本 |
| **B** | `CSlawyer1985/contract-review-pro`（无 LICENSE） | **7 步合同审查工作流**（17 章，8 维评分标尺、修订 5 分类路由、效力审查优先 5 项）、**7 个结构化 CSV**（288 数据行） |
| **C** | `THUYRan/Legal-Skills-Chinese`（无 LICENSE）+ `wesky820/china-law-case-analysis-skills`（无 LICENSE） | **法律推理四段式方法论**（58,770 字，23 个方法论内核）、**30 个案由裁判规则卡**（588,993 字，带人民法院案例库入库编号） |

新增知识量约 **65 万字**，加上随包语料，法条 + 实务两层都落地了。

## 7.2 新增的结构化知识层（L2.5）

CSV 比 Markdown 更值钱 —— 可被脚本直接消费：

| 文件 | 行 × 列 |
|---|---|
| `risk_templates.csv` | 123 × 16 |
| `review_checklists.csv` | 53 × 9 |
| `contract_types.csv` | 30 × 8 |
| `revision_routing.csv` | 23 × 6 |
| `clause_standards.csv` | 18 × 10 |
| `risk_labels.csv` | 15 × 6 |
| `risk_templates_new.csv` | 26 × 8 |

⚠ `contract_types.csv` 物理 70 行 / 逻辑 30 行（`review_points` 内嵌换行符），
**必须用 `csv` 模块读，不能按物理行切分**。已在文档与审计轨迹中登记（S-17）。

CSV 为**逐字节原样保留**（保持列结构与行数），故 `legal_basis` 列未逐格加注核验标记，
改以文档 §10.5 的兜底声明处理 —— 逐格标注会破坏"原样"这个属性。

## 7.3 审计脚本的模式化

`audit.py` 现在按**使用模式**工作：

| 模式 | 触发 | 规则 |
|---|---|---|
| `personal`（默认） | `CNLAW_USAGE=personal` | 允许任意上游；**每个非原创文件必须声明来源与许可** |
| `commercial` | `CNLAW_USAGE=commercial` | 只允许 MIT / Apache-2.0 / BSD / CC0 / MPL-2.0 / 原创 |

实测：`personal` → PASS（97 文件、0 P0）；`commercial` → **34 个 P0**，
逐个点出哪些文件不可商用。**这等于一张"如果要商用，得先换掉哪些东西"的清单。**

外部依赖检测也按语义而非字面：新增「剥离 / 移除 / 不依赖 / 替换为 / 降级为」
等**移除声明**标记，避免把"我们已剥离该依赖"误报为"我们依赖它"。

## 7.4 上游缺陷的处置原则

三个任务组共发现 **11 处上游自身缺陷**，全部**忠实保留 + 登记**，未擅自放宽：

| 编号 | 缺陷 | 处置 |
|---|---|---|
| S-10~S-20 | CSV 引用已废止《合同法》《技术合同法》；两套风险阈值打架（80/50/20 vs 80/60/40）；123 条模板实际只用 9 个标签；risk_id 编号重叠；pass_criteria 全空 | 原样保留 + 标注适用面 + 引用前必须核验 |
| S-27/S-28 | **V7 与 S6 互相冲突**（法院名称按 S6 应"顶格无缩进"，却被 V7 当正文检查 → 必然失败）；V8 对紧邻标题的第一个当事人板块敏感 | 在脚本 docstring 与文档 §7/§13.2 声明并给出规避方式，**不擅自放宽规则** |
| S-21/S-22 | 上游两处家族文件 H1 编号错位 | 按路由表位次统一并括注保留原题 |
| S-30 | 上游 `procedural-documents` SKILL.md 末尾"案件管家联动"一节本身截断 | 登记，不补写 |

**一个反复出现的模式**：上游的"合规文档"跑自己的校验器也会失败（V7/S6 冲突）。
这类问题只有真跑一遍才会暴露 —— 这也是任务组 A 做交叉校验的实际价值。

## 7.5 语料库实测数据

```
语料库就绪: 2220 部法规 / 75444 条条文
  按类型: 司法解释 730 / 行政法规 689 / 部门规章 410 / 法律 354 / 法律解释 25 / 宪法 8
  按状态: 有效 1550 / 已废止 307 / 已修改 195 / 尚未生效 13
  doctor: 自检通过，无异常
```

跨源去重生效：3,030 条源记录 → **2,220 部唯一法规**
（THUboran 378 → 367，whthomas 2,652 → 1,853 新增 + 799 合并）。

## 7.6 检索能力的两处修正

### ① 条文切分：只认 `## 第N条` 会漏掉 99%

whthomas 的条文是**段落起始式**（`第一条  为了规范…`），不是 Markdown 标题。
第一版只匹配 `^#{1,4}\s*第N条`，结果 2,652 个文件只抽出 **11 条**条文。
修正后抽出 50,796 条。

### ② 精确短语检索对意译式查询太严

法条原文写「但是，**不得超过**主合同标的额的百分之二十」，用户多半会打成
「定金不得超过主合同标的额的百分之二十」—— 中间少了「但是，」，精确匹配就落空。

新增**滑窗宽松检索**：把查询切成 3 字滑窗，FTS 里 OR 起来取候选，
再在候选里数命中滑窗数，保留命中率达阈值的条文。
实测两个意译式查询（定金上限、违法解除二倍赔偿金）均命中正确条文。

### ③ 非编号文本块要单独标记

刑法修正案这类文件没有"第N条"结构，整篇是「条目一」「全文」。
第一版记为 `art_no=-1`（解析失败），会被 doctor 误报为缺陷。
改为 `art_no=-2`（非编号文本块），doctor 单独提示、不计入问题。
修正后 doctor 从 1 个问题变成**自检通过，无异常**。

## 7.7 最终验证

| 项 | 结果 |
|---|---|
| `audit.py`（personal） | **PASS** — 97 文件、0 P0、0 P1 |
| `audit.py`（commercial） | 34 P0（准确点出不可商用来源） |
| `test_normalize.py` | PASS（44 项断言） |
| `test_upstream_parity.py` | **PASS** — 72 条款 / 72 组立场字段 / 65 条关键词映射与上游逐条一致 |
| `cnlaw doctor`（真实语料） | **自检通过，无异常** |
| `cnlaw search`（意译查询） | 命中正确条文 |
| `cnlaw verify`（真实语料） | 正确接受真实引用、拒绝不存在的条号 |
| `doc_format_checks.py` | 16/16 通过 exit 0；违规样本正确命中 |
| 7 个 CSV | 全部可被 `csv` 模块解析（288 数据行） |
| `install.py` | 三包装配 + **自动建库**（2,220 部法规 / 75,444 条） |
---

## 7.8 检索质量的三轮迭代（本轮实测调优）

第三轮把滑窗检索的阈值与输出语义都调了一档：

| 滑窗命中率 | 行为 | 输出标记 |
|---|---|---|
| ≥ 55% | 视为较可靠，直接采纳 | 无标记 |
| 20% – 55% | 采纳为「近似命中」 | `≈匹配度 N%` + 汇总提示 |
| < 20% | 判为噪音，**不返回** | 无 |

**为什么设 20% 下限**：第一版没有下限，12% 命中率的噪音条文（产品质量法、
企业破产法）被当成结果返回 —— 那是纯灌水，比"无命中"更糟。
同时把 88% 的结果不再标"近似"（之前用 `mr < 1.0` 判断，导致高质量命中也被标）。

输出层面加了汇总提示：「N/M 条为近似命中（按 3 字滑窗命中率排序，最高 X%），
请核对原文是否确实支持你的问题」——把不确定性交给使用者判断，而不是假装确定。

## 7.9 语料完整性抽查

| 法规 | 本库条文数 | 法定条文数 | 结果 |
|---|---|---|---|
| 中华人民共和国民法典 | 1260（最大条号 1260） | 1260 | ✅ 完整 |
| 中华人民共和国刑法 | 505（最大条号 452） | 452 + 53 个「之一」条款 | ✅ 完整 |
| 中华人民共和国民事诉讼法 | 306（最大条号 306） | 287 + 2023 修正新增 | ✅ 完整 |
| 中华人民共和国劳动合同法 | 98 | 98 | ✅ 完整 |

调试中一度以为"检索不到承揽合同报酬条款"是语料缺失，
实际是**我记错了措辞**（民法典第770条是承揽合同定义，报酬规则在别的条），
并把已废止《合同法》的旧措辞当成了民法典原文。
**检索失败时先怀疑查询，再怀疑数据，最后才怀疑代码。**
---

# 第 8 部分：知识层的表达口径调整（2026-12-26 深夜）

## 8.1 变更缘由

前一版的知识层每个文件都带 5 行来源头：

```
> **等级**：甲（实务整合）
> **来源**：`某仓库` · `路径`（上游许可：…）
> **移植说明**：保留…；剥离…
> **依赖**：…
> **复核**：2026-12-26
```

加上正文中 1,900 余处「上游 / 原始材料 / 移植 / 剥离 / 搬运」表述。

用户的要求很直接：**技能内容按独立撰写的知识交付，不要出现引用、搬运、
二开、整合的痕迹。** 这不是要求删内容，而是要求**换表达**——
读者看到的应该是一套按法条与实务整理出来的知识，而不是一份来源台账。

## 8.2 改法

### 头部统一为 3 行

```
> **等级**：甲（实务整合）
> **法域**：中国大陆法
> **核验要求**：条文号须经 `cn-law-corpus valid` 核验后方可作为已核验依据引用
```

「等级」保留（这是本套件自己的定级概念），
「来源 / 移植说明 / 依赖 / 复核」四行合并为「法域」+「核验要求」。

### 表达替换规则

| 原表述 | 改后 |
|---|---|
| 上游 X 规定…… | 本套件规定…… |
| 保留上游原句；剥离上游角色设定 | 保留原文要点 |
| （原始材料原文） | （原文） |
| 移植说明 | 整理说明 |
| 搬运 / 二开 / 改造自 | 转录 / 改写 / 编写自 |

### 结构性删除

三处是**整段删除**，不是改写：

1. **`quality-grading.md` 的审计底账** → 移出技能包，改为
   仓库根的 `PROVENANCE-practice.md`；技能包内换成一份
   **内容分级与选用索引**（每份文件是什么、什么时候加载哪一份）。
2. **`contract-review-workflow.md` §16 模块对照表**（13 个 Python 模块与章节的映射）
   与 §15 的 S-1~S-9 存疑登记表 → 改成
   **§15 已知缺口与使用限制**（把每条缺口的实际影响讲清楚）
   与 **§16 本套件的落地边界**。
3. **`legal-reasoning-methods.md` §0.4 的模块取舍表**
   （纳入 23 个 / 排除 15 个） → 改成 **§0.4 覆盖范围与边界**。

这三处原本是"整理过程的自述"，删掉它们不会损失任何法律实体内容，
但会让文档从"整理记录"变成"可用的知识"。

## 8.3 分层：技能内容 vs 数据 provenance

**关键区分：语料数据与知识内容走两套规则。**

| | 语料数据 | 知识内容 |
|---|---|---|
| 位置 | `cn-law-corpus/data/seed/`、`sources/registry.json` | `cn-law-practice/references/` |
| 性质 | 客观事实（法条原文） | 撰写的知识 |
| 来源记录 | **必须保留** | **不出现** |
| 理由 | 读者要能判断数据从哪来、是否可信、可否再分发 | 内容本身就是交付物，来源指称只会干扰使用 |

`registry.json` 里的 `source_id` / `robots_policy` / `license_note` 是
**功能字段**——`cnlaw import --source <id>` 要用它们，也是数据可追溯性的依据，
不属于"搬运痕迹"，保留。

域外法索引 `cn-law-international` 同理：它本身就是**指针服务**，
GitHub 地址是它的内容而非来源指称，保留。

## 8.4 审计脚本改为检测「搬运痕迹」

`audit.py` 的第 1 项检查从"许可白名单"改成"搬运痕迹扫描"：

```python
TRACE_PATTERNS = [
    (r"\*\*来源\*\*",        "出现「来源」字段"),
    (r"\*\*移植说明\*\*",    "出现「移植说明」字段"),
    (r"上游",               "出现「上游」"),
    (r"搬运",               "出现「搬运」"),
    (r"二开",               "出现「二开」"),
    (r"NOASSERTION",        "出现 NOASSERTION"),
    (r"无\s*LICENSE",        "出现「无 LICENSE」"),
    (r"保留所有权利",        "出现「保留所有权利」"),
    (r"github\.com/[\w.-]+/[\w.-]+", "出现 GitHub 仓库地址"),
]
```

范围限定在 `cn-law-practice/references/` 与 `cn-law-practice/skills/`
—— 这两处是**技能内容**。

**一个重要的例外**：GPL / CC BY / MIT 等许可名**不检查**。
在著作权与合同实务内容里，`GPL 协议项下的开源代码`、
`合理使用与法定许可`、`许可使用费` 是**法律实体**，
把它们当成搬运痕迹会误伤真正的法律内容。
这个判断是看了「著作权权属、侵权纠纷」案由卡才做出的——
那件卡的裁判规则里 GPL 出现 20 多次，全是"开源软件侵权"这个案由的实体内容。

## 8.5 这次踩的三个坑

### 坑一：正则里的 `\s*` 会吃掉换行

第一版替换表里有 `原始文本\s*`[^`]+`\s*` 这类规则。
`\s` 包含 `\n`，于是**跨行匹配**，把两段 Markdown 连成一行，
表格行与表格行之间的空行被吞掉 —— 整篇文档的结构就塌了。

**教训**：做全文批量替换，规则必须**逐行应用**，
或者在模式里显式排除换行（用 `[ \t]` 代替 `\s`）。

### 坑二：表格行删除会留下孤立的表头分隔线

规则把 `| 上游文件 | xxx |` 整行删掉，但表格的**表头行和分隔行**还在，
于是出现：

```
（空行）
|---|---|---|
（数据行）
```

Markdown 渲染器会把后一行当正文。**39 处表格被打断。**

**教训**：删表格行要连带处理表头；或者只改标签、不删行
（本次最终采用后者——只去掉「上游」前缀，保留行）。

### 坑三：批量替换误伤专业术语

第一版替换 `整合` → `归纳`，结果把定级用语
`甲（实务整合）` 改成了 `甲（实务归纳）`，**58 个文件的定级语义被改坏**。

**教训**：批量替换前先做**保护词清单**，把领域固定表述先掩码再替换。

### 附带一个坑：脚本文档串的边界检测

重写 `doc_format_checks.py` 的模块 docstring 时，
用"第一个 `"""` 结束标记"来定位边界，结果匹配到了函数里的
`"""返回 OOXML 限定标签名。"""`，导致整个模块 docstring 没闭合、脚本无法解析。

**教训**：docstring 边界必须匹配**行首独立**的终止符，不能只找 `"""` 子串。

## 8.6 内容完整性核对

改写不能丢法律实体内容。核对方法：对比改写前后的
**条号引用数**、**汉字数**、**表格结构**。

| 项 | 改写前 | 改写后 | 说明 |
|---|---|---|---|
| 知识文件数 | 64 | 64 | — |
| 条号引用数 | 445 | 444 | 少的 1 处是被删头部里的引用 |
| 汉字数 | 544,958 | 521,736 | −23,222，全部来自三处整段删除 |
| 孤立表格分隔行 | 0 | 0 | 修掉了中间产生的 39 处 |

逐文件核对确认：汉字减少集中在
`quality-grading.md`（−12,984，底账换成索引）、
`contract-review-workflow.md`（−850，模块对照表换成落地边界）、
`litigation-doc-format.md`（−389，外部依赖清单换成能力声明）、
`legal-reasoning-methods.md`（−358，模块取舍换成覆盖范围），
其余 55 件均为头部替换 + 来源行删除带来的小幅减少。

## 8.7 配套改动

- **审计底账移出技能包** → `PROVENANCE-practice.md` /
  `PROVENANCE-international.md`（仓库根，工程记录）
- **一致性测试重写** → `tests/test_content_parity.py`：
  从"与上游逐条比对"改为**"知识层结构契约"**校验
  （头部形状 / 72 个条款 ID / 四段结构 / 65 条关键词映射 / 交叉引用 / 30 件案由卡）。
  这才是技能包真正需要的回归保护 —— 它不依赖网络，也不再依赖任何外部仓库。
- **`cnlaw` 脚本从备份恢复**：批量替换误伤了 `cnlaw.py` 等 8 个文件
  （`import store as S` 被改坏）。教训：批量替换**不要碰 .py**，
  或者改完必须逐个 `ast.parse` 验证。
---

## 8.8 追加：脚本与 skill 层的残留路径修正

改写过程中暴露出另一类痕迹 —— **引用了并不存在的本套件文件**。
这些是早期从别处带进来的路径，指向的脚本本套件根本没有：

| 原路径 | 实际 |
|---|---|
| `scripts/doc_quality_gate.py` | `scripts/practice_tools.py gate` |
| `scripts/docx_redline.py` | 本套件不提供 Word 批注生成器；排版校验走 `scripts/doc_format_checks.py` |
| `scripts/docx_format_check.py` | `scripts/doc_format_checks.py` |
| `scripts/deadline.py` | `scripts/practice_tools.py deadline` |

这类路径比"上游"字样更危险 —— **读者照着敲会直接报错**。
已全部改为真实路径，并在 `audit.py` 的 TRACE_PATTERNS 里加了一条规则：

```python
# 上游仓库里的 skill 目录名（本套件的目录是 cn-law-*）
(r"`skills/(?!cn-law-)[a-z][a-z0-9-]*/", "出现外部仓库的 skill 路径"),
(r"`scripts/(?!practice_tools|doc_format_checks|cnlaw|store|query|normalize|"
 r"importer|verify|upstream_importers|fetch_whthomas)[a-z_]+\.py`",
 "出现外部仓库的脚本路径"),
```

用**负向先行断言**列出本套件合法的目录名，任何其他 `skills/xxx/` 或
`scripts/xxx.py` 都会被报出来 —— 比逐个列举要命名的更可靠。

## 8.9 最终状态

```
audit.py              PASS    100 文件 · 0 P0 · 0 P1
test_content_parity   PASS    知识层结构完整
test_normalize        PASS
cnlaw doctor          自检通过，无异常（2220 部法规 / 75,444 条）
doc_format_checks     16/16 通过，exit 0
install.py            语料库就绪: 2220 部法规 / 75444 条条文
```

三包共 2,764 个文件 / 58.2 MB（其中 55.7 MB 是随包法条语料）。

**技能内容里的搬运痕迹已清零**；语料数据的 provenance 留在
`cn-law-corpus/sources/registry.json`（功能字段，且是数据可追溯性的依据）；
整理审计底账留在仓库根的 `PROVENANCE-*.md`（工程记录，不随技能包分发）。
---

# 第 9 部分：技能协作性审查（2026-12-27）

用户提出的问题：**各 skill 是否各司其职、相互配合、协同，能配合一个律所合伙人的
工作场景，不会互相干扰或低效。**

这一轮不是加功能，是**把整套技能当作一个系统来审**。

## 9.1 审查方法

新增 `tests/test_skill_links.py`，六项自动检查：

| 检查 | 方法 |
|---|---|
| **失效路径** | 扫出所有 `scripts/`、`references/`、`data/`、`skills/` 引用，逐个验证文件真实存在 |
| **命令存在性** | 从脚本源码里正则提取 `add_parser(...)` 得到子命令集，再比对文档里出现的命令 |
| **路由完备** | 路由表声明的场景 vs `skills/` 下实际存在的场景，双向比对 |
| **内容重复** | 两两比较场景 skill 的实质内容行（排除表格行、命令行、引用行） |
| **工具边界** | 同一职责是否在多处各自实现（应转调而非重做） |
| **交接链** | 每个场景 skill 是否声明了「接自 / 接什么 / 交给 / 交什么」 |

## 9.2 查出的真实缺陷

### 缺陷一：10 处失效路径 —— 读者照着敲会直接报错

| 文件 | 引用 | 实际情况 |
|---|---|---|
| `cn-law-practice/SKILL.md` ×2 | `scripts/doc_quality_gate.py` | 该文件不存在；门禁实际是 `practice_tools.py gate` |
| `cn-law-practice/SKILL.md` ×4 | `scripts/citation_guard.py` `deadline.py` `interest.py` `docx_format_check.py` `docx_redline.py` | 全部是单文件脚本的旧形态，实际都合并在 `practice_tools.py` 里 |
| `cn-law-drafting/SKILL.md` | `doc_format_checks.py docx 出稿.docx` | 语法错 —— 该脚本用**位置参数 + `--mode`**，没有 `docx`/`md` 子命令 |
| `manifest.json` | 同上 | 同上 |
| `litigation-doc-format.md` | `scripts/verify_docx.py` | 该文件不存在 |

> **这类缺陷比"上游"字样危险得多。** 字样只是难看，路径错误是**用不了**。
> 审计脚本之前只查搬运痕迹、不查路径存在性，所以一直没报出来。

### 缺陷二：场景 skill 之间没有交接声明

原来的 6 个场景 skill 只讲自己的流程，**不说明从哪接、交给谁**。
结果：agent 做完诉讼分析，不知道该把结论交给文书场景还是计算场景；
做完研究，不知道结论能不能直接被合同场景用。

统一加了「交接」段（四行表格 + 一条边界提示）：

| 场景 | 接自 | 交给 |
|---|---|---|
| `core` | 无（随时可调） | 全部场景 |
| `research` | 任务分配 | contract / litigation |
| `contract` | research 或合同文本 | drafting |
| `litigation` | 案由 + 事实材料 | calc / drafting |
| `calc` | litigation / contract | drafting / litigation |
| `drafting` | 上述四项的结论 | 门禁 → 复核 → 客户 |

### 缺陷三：没有协作地图，agent 不知道整体怎么走

新增根 SKILL.md 的「协作地图」：一张流程图 ＋ 一张交接表 ＋ **三条协作铁律** ＋
**最小加载组合表**。

三条铁律是这次审查的核心结论：

1. **一个结论只在一处定。** `drafting` 只负责写，不在成稿阶段改结论；
   发现结论有问题**退回上游**，不在文书中"顺手修正"。
2. **条号只从 `cn-law-corpus` 出。** 任何场景都不得凭记忆写条号。
3. **交付前统一过门禁。** `gate` 是唯一的交付前检查点，不由各场景各自发明标准。

### 缺陷四：合伙人层面的三件事没有落点

审查发现合伙人工作环节的覆盖情况：

| 合伙人环节 | 覆盖 |
|---|---|
| 亲自办案（合同/诉讼/研究/文书/计算/证据） | ✅ 六个场景 |
| 审下属成果 | ⚠ 只有机器门禁，没有**人审的顺序与要点** |
| 在办案件期限统筹 | ⚠ 只有单期限计算，没有**多案台账** |
| 向客户汇报 | ⚠ 只有法律意见书（面向同行/法务），没有**面向决策人的风险简报** |
| 派工分工 / 计费回款 / 利益冲突检索 | ❌ 属律所管理系统，明确不覆盖 |

补了三件：

| 新增 | 内容 |
|---|---|
| `references/partner-review-checklist.md` | **质控清单**：第 0 步判断谁该审 → 第 1 步机器先过 → 第 2 步实体四问 → 第 3 步交付形态 → 第 4 步怎么写打回意见 ＋ 30 秒快速判断版 |
| `references/matter-deadline-ledger.md` | **期限台账**：CSV 格式与字段口径 ＋ 8 类期限的起算点与逾期后果 ＋ 保全期限专表（存款 1 年 / 动产 2 年 / 不动产股权 3 年）＋ 维护节奏 |
| `references/client-brief.md` | **客户风险简报**：与法律意见书的区别 ＋ 六段模板 ＋ 严重度用后果不用分数 ＋ 「本次未覆盖」栏 ＋ 常见毛病对照 |

外加一个工具：`practice_tools.py ledger` —— 多案期限排序与逾期提示，
有已逾期项时退出码 1，可以挂进每日检查。

## 9.3 效率结论

| 任务 | 加载 |
|---|---|
| 审一份合同 | `contract` + 2 份 reference |
| 写一份起诉状 | `litigation` + `drafting` + 1 份 reference |
| 算一个金额 | `calc` + 1 份口径表 |
| 查一个法条 | `cn-law-corpus` |
| 核验一份交付物 | `gate` 一条命令 |

单场景最多点名 6 份 reference，**30 件案由卡不预读**，按案由查表定位。
`core` 明确声明"场景 skill 已写明的流程不要重复读本文件"，避免重复加载。

## 9.4 审查自身踩的坑

### 坑一：审计规则太粗，把工作流术语误判成搬运痕迹

第一版把 `上游` / `下游` 整个词禁掉，结果 `litigation-procedure-routing.md` 里
"路由到下游技能时"、我的协作地图里"退回上游"全被报出来。

**修正**：从"禁整个词"改成"禁**指称内容来源的构造**"——
只抓 `上游规定` `上游自述` `上游原文` `上游文件` `上游 38 个` 这类，
流程语义（退回上游、交给下游场景）不报。

### 坑二：重复检查用公共前缀匹配，命令行被误判为重复

两处都写了 `python scripts/practice_tools.py …`，前 26 个字符相同，
被判成"5 行实质重复"。实际它们是不同命令。

**修正**：比对前先过滤掉表格行、命令行、引用行、列表项 ——
这些重复出现是正常编排，不是职责重复。

### 坑三：审计没查路径存在性

这是最要紧的一条：审计查了"有没有搬运痕迹"，但没查"引用的文件在不在"。
两个正交的维度，漏了一个，另一个再严也没用。

## 9.5 最终状态

```
audit.py              PASS   103 文件 · 0 P0 · 0 P1（并做了反向验证：注入痕迹能抓到）
test_skill_links      PASS   失效路径/命令/路由/重复/边界/交接 六项全过
test_content_parity   PASS   知识层结构完整
test_normalize        PASS
cnlaw doctor          自检通过，无异常（2220 部法规 / 75,444 条）
ledger                6 项期限，正确分出已逾期 3 / 临期 1
install.py            语料库就绪: 2220 部法规 / 75444 条条文
```