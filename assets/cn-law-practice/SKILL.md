---
name: cn-law-practice
description: >
 中国大陆律师实务场景助手（合同审查、诉讼办案、法律检索、法律文书写作、实务计算与硬规则）。
 用户需要审查或起草合同、应诉答辩与管辖异议、安排证据与开庭、查法条与找裁判规则、
 写起诉状答辩状法律意见书、算加班费利息补偿金时效违约金时触发。
 适用场景：合同条款风险分析与修改建议、请求权基础与要件分析、举证责任分配、
 程序期限与管辖判断、类案检索方法与检索报告、法律文书起草与排版、
 劳动争议与利息补偿金的确定性计算、量刑情节与合规规则查询。
 本 skill **仅覆盖中国大陆法**，且**不含案例库**——裁判文书与类案检索不在能力范围内。
 所有具体条号必须先经 cn-law-corpus 核验；未核验的一律标注[待核验]，不得作为结论依据。
 典型触发：「帮我审一下这份合同」「这个案子我方有哪些抗辩」「答辩状怎么写」
 「加班费怎么算」「时效还剩多久」「这个法条还有效吗」。
argument-hint: "[场景 | 材料 | 具体问题]"
whenToUse: >
 中国大陆法律实务问题的默认入口。先做定性分流（哪个场景），
 再按场景加载对应的 skill/ 子目录与 references/ 知识层。
 需要具体法条原文时，先调 cn-law-corpus 核验；涉及域外法时改用 cn-law-international。
---

# cn-law-practice —— 中国律师实务技能套件

> 6 个场景 + 1 个共用基础。零外部数据库依赖，全部离线可用。

## 先做分流

| 用户诉求 | 场景 | 入口文件 |
|---|---|---|
| 审合同 / 起草合同 / 改条款 / 挑毛病 | **合同审查与起草** | `skills/cn-law-contract/SKILL.md` |
| 应诉答辩、管辖异议、证据质证、开庭、程序期限 | **诉讼办案** | `skills/cn-law-litigation/SKILL.md` |
| 查法条、找裁判规则、做法律研究、出检索报告 | **法律检索与研究** | `skills/cn-law-research/SKILL.md` |
| 写起诉状、答辩状、法律意见书、代理词 | **法律文书写作** | `skills/cn-law-drafting/SKILL.md` |
| 算加班费、利息、补偿金、违约金、时效、量刑 | **实务计算与硬规则** | `skills/cn-law-calc/SKILL.md` |
| 整理证据材料、编证据清单与证据目录、算举证缺口、写质证意见 | **证据整理与举证** | `skills/cn-law-evidence/SKILL.md` |
| 刑事案件：会见、取保候审、非法证据排除、调查取证申请 | **刑事辩护文书（知识层）** | `references/criminal-defense-documents.md` |
| 律所委托手续、授权委托书、风险代理边界 | **委托手续（知识层）** | `references/law-firm-engagement.md` |
| 专利：交底书、申请文件、检索、解读、审查答复、布局、对照表 | **专利实务** | `skills/cn-law-patent/SKILL.md` |
| 拿不准归哪类 / 需要通用纪律 | **共用基础** | `skills/cn-law-core/SKILL.md` |

分流原则：**先定性，再加载**。不要一上来就把所有 reference 读进来。

## 协作地图（各场景怎么接、怎么交）

```
                    ┌──────────────── cn-law-core ────────────────┐
                    │  纪律 · 证据分级 · 推理方法 · 期间通则       │
                    │  排版规范 · 写作口味（横向，被所有场景调用）  │
                    └───────────────┬───────────────────────────┘
                                    │
  案由 / 问题 ──→ research ──┬──→ contract ──┐
                     找依据   │   审合同      │
                              └──→ litigation ─┼──→ drafting ──→ gate ──→ 交付
                                   办案件       │      写文书        交付前检查
                                   │            │        ↑
                            evidence ─┘        │    证据清单/目录/质证意见
                             整理证据           │    金额 / 期限回填
                                   calc ────────┘
                                 算金额、算期限
```

| 场景 | 接自 | 交给 | 产出 |
|---|---|---|---|
| `research` | 任务分配 | contract / litigation | 已核验的条号清单 + 检索/研究报告 |
| `contract` | research 或合同文本 | drafting | 问题清单 + 风险评级 + 修订建议 |
| `litigation` | 案由 + 事实材料 | calc / evidence / drafting | 程序结论 + 要件-证据-缺口表 |
| `evidence` | litigation 的要件清单 + 资料包 | drafting / calc / research | 证据清单 + 证据目录 + 缺口表 + 补强建议 |
| `calc` | litigation / contract | drafting / litigation | 数值 + 口径 + 敏感性提示 |
| `drafting` | 上述五项的结论 | 交付前检查 → 复核 → 客户 | 文书成稿 + 依据清单 |
| `core` | 无（随时可调） | 全部 | 通用红线（不出成果） |

**三条协作铁律**

1. **一个结论只在一处定。** 结论在 `research`/`contract`/`litigation` 里定，
   `drafting` 只负责写，不在成稿阶段改结论。发现结论有问题，**退回上游**，不在文书中"顺手修正"。
2. **条号只从 `cn-law-corpus` 出。** 任何场景都不得凭记忆写条号；
   `cnlaw get` → `cnlaw valid` → 写入文书，三步走。
3. **交付前统一过交付前检查。** `scripts/practice_tools.py gate` 是唯一的交付前检查点，
   不由各场景各自发明检查标准。

### 最小加载组合（效率）

| 任务 | 加载 | 通常不再加载 |
|---|---|---|
| 审一份合同 | `contract` + `contract-review-workflow.md` + `clause-library/_index.md` | core（红线已在上层） |
| 写一份起诉状 | `litigation` + `drafting` + `claim-elements.md` | 其余全部 |
| 算一个金额 | `calc` + 对应口径表（如 `labor-calculation.md`） | 其余全部 |
| 查一个法条 | `cn-law-corpus` + `cnlaw.py` | practice 全套 |
| 核验一份成果 | `practice_tools.py gate` | 任何 reference |

**单次任务通常只需 1 个场景 skill ＋ 1–2 份 reference。**
30 件案由卡不预读，按案由查表定位。

### 合伙人工作台

| 合伙人环节 | 走哪个 skill | 说明 |
|---|---|---|
| 接案前的法律尽调（管辖、争议解决、能否风险代理） | `research` + `litigation` | 标的额、可执行性、管辖与执行路径 |
| 派工与分工 | — | 属律所管理，本套件不管 |
| 亲自办案 | `contract` / `litigation` / `research` / `drafting` / `calc` / `evidence` | 六个场景 |
| 审下属成果 | `partner-review-checklist.md` + `practice_tools.py gate` | 质控清单 ＋ 机器交付前检查 |
| 期限统筹 | `matter-deadline-ledger.md` + `practice_tools.py ledger` | 在办案件期限台账 |
| 向客户汇报 | `drafting`（法律意见书）／ `client-brief.md`（风险简报） | 两种交付形态 |
| 计费与回款 | — | 属律所管理系统，本套件不管 |
| 知识沉淀 | `clause-library/` + `case-types/` | 可复用资产，但**无沉淀流程** |

**明确不覆盖**：利益冲突检索（需律所系统）、计时与计费（需律所系统）、
客户关系管理、案件分配与团队绩效。**这些不是法律技能，别指望本套件做。**

## 四层结构

```
L0 分流层 SKILL.md ← 你在这里：分流 + 通用红线
L1 场景层 skills/<场景>/SKILL.md ← 流程、输入输出契约、成果定义
L2 知识层 references/*.md ← 实体知识：要件表、条款库、期限表、口径表
 references/case-types/ ← 30 个案由的裁判规则卡
L2.5 表层 data/*.csv ← 结构化知识表（可直接被脚本消费）
L3 工具层 scripts/*.py ← 确定性计算与检查（可执行断言）
L4 数据层 cn-law-corpus ← 事实核验（独立技能）
```

L2 的每个文件都带 3 行头部（等级 / 法域 / 核验要求），内容索引见
`references/quality-grading.md`。

L2.5 的 CSV 是**可直接被脚本读取**的结构化知识（审查检查项、条款标准、修订分流、
合同类型、风险模板、风险标签），不是给人读的文档 —— 用 Python `csv` 模块读，
不要按物理行切分（`contract_types.csv` 的 `review_points` 字段内嵌换行符）。

## 通用红线（七条，不可协商）

1. **不编造法条。** 任何条文号必须先经 `cn-law-corpus` 核验（`cnlaw get` / `cnlaw valid`）。
 核验不到就写 `[待核验: 原因]`，**绝不**凭记忆写条号。

2. **不替代律师决策。** 你做利弊分析，律师做决定。
 **禁止**用"建议签署""可以签"替代利弊分析；必须给出取舍与风险敞口。

3. **不静默降级。** 已识别为"重大/致命风险"的事项，在后续任何环节
 （摘要、结论、成果）都不得无声降级为"一般/轻微"。

4. **不混用事实与假设。** 输出中把**已知事实**、**当前假设**、**待核事实**三者分开标注。

5. **来源标注强制。** 每条法律命题带且仅带一个来源标签：
 - `[已核验: cn-law-corpus/<doc_id>#<art_no>]` —— 本地库查到且现行有效
 - `[待核验: <原因>]` —— 未查到 / 条号存疑 / 地方口径待确认
 - `[材料缺口: <缺什么>]` —— 事实层面缺证据

6. **交付前过交付前检查。** 正式成果必须过 `scripts/practice_tools.py gate`：
 来源标签齐备、依据覆盖、无占位残留。

7. **法域限制声明。** 本套件仅中国大陆法。港澳台法与域外法另走对应工具
 （域外法见 `cn-law-international`；台湾法律另有专门工具）。

## 能力边界（明确说做不到的）

| 不覆盖 | 为什么 | 怎么办 |
|---|---|---|
| **案例 / 判决书 / 类案检索** | 本套件无案例库，裁判文书网有反爬与访问限制 | 明说做不到；建议商业案例库（北大法宝 / 威科先行 / 元典）或自行检索裁判文书网 |
| **主体工商信息核验** | 无联网核验能力 | 改为向当事人调取营业执照、登记信息等证明文件，由律师线下核实并留存核验说明 |
| **地方性口径** | 各省市差异大，静态表会过期 | 标注"地方口径，需按案件地核验"，并列出常见差异对照 |
| **实时法规动态** | 离线库不联网 | 用 `cnlaw import` 增量更新本地库 |

**原则：宁可标"待核验"，不假装能做。**

## 知识层速览（L2）

### 通用与场景共用

| 文件 | 等级 | 内容 |
|---|---|---|
| `references/structured-retrieval.md` | 甲 | **结构化检索**：为什么关键词盲搜在法律上无效（实测召回 0%）、定位→枚举→涵摄三步（实测 68.8%）、检索式构造的实测规则（短查询高命中、用法条原话、先定法规再搜） |
| `references/legal-reasoning-methods.md` | 甲 | **法律推理四段式**：解释（文义/体系/目的/历史）+ 推理（演绎/归纳/类比/溯因/反事实/形式法律后果/冲突解决）+ 论证（论证链/强度评估/证据效力/风险排序）+ 判断（要素提取/争点识别/判决预测）。每法附验证规则、致命错误表、常见陷阱 |
| `references/evidence-burden-of-proof.md` | 甲 | 六类纠纷举证责任速查 + **9 类特殊侵权倒置专表** + 规范说四分法 |
| `references/labor-calculation.md` | 甲 | 加班费三档公式、21.75 折算、**双倍工资逐月时效切分**、竞业补偿 |
| `references/labor-arbitration-deadline.md` | 甲 | 仲裁时效持续侵害/中断/中止三规则 + 中断情形证据要求 |
| `references/criminal-sentiments.md` | 甲 | 量刑情节 15 法定 + 18 酌定 + 9 从重 + 取证指引 |
| `references/criminal-defense-documents.md` | 甲 | 刑事辩护文书骨架：会见笔录分阶段问题清单、取保候审 / 非法证据排除 / 调查令等申请类栏目、委托手续 |
| `references/law-firm-engagement.md` | 甲 | 律所委托手续与法律服务合同：授权委托书要素、委托代理合同八段、风险代理边界、常年顾问要点 |
| `references/contract-review-standards.md` | 甲 | 八维度审查表、SMART、三点一线、审查意见四法 |
| `references/evidence-completeness-matrix.md` | 乙 | 要件→证据闭合检验树 + 缺证情形清单 |
| `references/document-fill-slot-contract.md` | 甲 | 文书填充六态 slot 契约 + 逐字命中强约束 |
| `references/docx-template.md` | 甲 | Word 模板执行（`{{KEY}}` 填充）、内容锁定、模板一致性门禁、结构与标点审计 |
| `references/docx-comments.md` | 甲 | Word 原生批注交付：findings.json、加批注与校验（正文零改动）、不能批注的位置 |
| `references/redaction.md` | 甲 | 对外提交前脱敏与还原：13 类规则、映射文件保管、人工复核清单 |
| `references/patent-practice.md` | 甲 | 专利实务方法：交底、查新、申请文件、检索、解读、审查答复、布局、对照表 |
| `references/source-span-extraction.md` | 甲 | 来源区间抽取：字段值绑定源文件哈希 + 精确字符区间 + 引文；check 失败条件 |
| `references/interest-calculation.md` | 甲 | 复杂利息计算：分段 / LPR 浮动与定点 / 还本 / 排除期间 / 迟延履行加倍部分 + 可交付导出 |

### 合同场景

| 文件 | 等级 | 内容 |
|---|---|---|
| `references/contract-review-workflow.md` | 甲 | **7 步合同审查工作流**：立场声明 → 效力审查优先 5 项 → 框架审阅 4 问 → 逐条审查 → **8 维评分标尺** → **修订 5 分类分流 + 4 问自检** → 三件套交付 |
| `references/clause-library/_index.md` | 甲 | **65 条"风险关键词→条款ID"映射** |
| `references/clause-library/*.md` (10) | 甲 | 支付/责任/解除/争议/通知/保密/质量/标的/期限/知产 标准条款全文 |
| `references/contract-review/labor-review-card.md` | 甲 | 劳动合同审查卡 + 失败模式 + deal-breaker |
| `references/contract-review/methodology.md` | 乙 | 审查方法论骨架 |
| `references/contract-review/output-and-severity.md` | 甲 | 双轴评级 + 13 字段问题卡 + 来源/状态双标签体系 |

### 诉讼场景

| 文件 | 等级 | 内容 |
|---|---|---|
| `references/claim-elements.md` | 甲 | **八类请求权的要件分解模板**（原给付/违约赔偿/解除后返还/缔约过失/过错侵权/物权返还/不当得利/无因管理） |
| `references/litigation-procedure-routing.md` | 甲 | **程序八大家族分流表** + 易混淆消歧 + 落盘位置对照 |
| `references/litigation-doc-format.md` | 甲 | **诉讼文书格式规范**（字号/行距/缩进/对齐/落款/日期/称谓）+ **V1–V12 检查项** + Markdown 侧 R/S 规则 |

### 案由库（30 件，`references/case-types/`）

每个案由一份卡：**常见争点 / 请求权与抗辩要点 / 证据要点与形式要件 /
常见败诉原因 / 裁判规则（含人民法院案例库入库编号）/ 问答示例**。

入库编号支撑较厚的：买卖合同纠纷(80)、借款合同纠纷(95)、建设工程合同纠纷(42)、
租赁合同纠纷(37)、服务合同纠纷(34)、劳动争议(36)、劳动合同纠纷(30)、
商标权权属侵权纠纷(87)、著作权权属侵权纠纷(107)。

**较薄或无入库编号的（用前先看文件内标注）**：自然人民间借贷纠纷、所有权纠纷、
机动车交通事故责任纠纷、继承纠纷、房屋租赁合同纠纷、人格权纠纷。

### L2.5 结构化表（`data/*.csv`）

| 文件 | 行 × 列 | 用途 |
|---|---|---|
| `review_checklists.csv` | 53 × 9 | 按合同类型的审查检查项 |
| `risk_templates.csv` | 123 × 16 | 风险模板（**含已废止《合同法》《技术合同法》的引用，引用前必须核验**） |
| `risk_templates_new.csv` | 26 × 8 | 风险模板增量（**与主库 risk_id 编号重叠，无去重规则**） |
| `contract_types.csv` | 30 × 8 | 合同类型与审查要点（`review_points` 内嵌换行符） |
| `clause_standards.csv` | 18 × 10 | 条款标准文本与依据 |
| `revision_routing.csv` | 23 × 6 | 修订 5 分类分流规则 |
| `risk_labels.csv` | 15 × 6 | 风险标签枚举 |

> ⚠ CSV 里的 `legal_basis` 列**一律处于待核验状态**，引用前必须经 `cn-law-corpus` 核验。
> CSV 为逐字节原样保留（保持列结构与行数），故未逐格加注，改以本表兜底声明。

**L2 使用方式**：**按需加载，不要通读**。每个文件顶部都写明适用场景。

## 工具速览 —— 直接调用，不要自己拼命令行

**这几个工具是现成的。直接调，不要先去找解释器、找脚本、拼命令行参数。**

| 要做的事 | 调用 |
|---|---|
| 查法条原文 + 现行有效 | `law_lookup(doc, article, asOf?)` |
| 按关键词找法条 | `law_search(query, limit?)` |
| 交付前检查（占位 / 缺来源标注 / 结论越界 / 缺声明） | `law_review(text 或 file)` |
| 检查一段分析里的引用有没有错 | `law_verify(text, asOf?)` |
| 期间与时效计算 | `law_calc(action="deadline", baseDate, days, rule?)` |
| 利息与违约金计算 | `law_calc(action="interest", principal, rate, from, to, kind?)` |
| 在办案件期限台账 | `law_calc(action="ledger", file)` |
| 整理证据材料 | `law_evidence(action=…, …)` |

例子：

```
law_lookup(doc="民法典", article="第五百八十五条")
law_review(text="<成果全文>")
law_verify(text="<待查引用的正文>")
law_calc(action="interest", principal=100000, rate=0.04,
         from="2026-01-01", to="2026-12-31")
```

**只有这几件事要自己跑脚本**：

```bash
# 1) 诉讼文书排版检查（按受理法院模板复核参数，没有做成工具）
python scripts/doc_format_checks.py --mode docx 出稿.docx
python scripts/doc_format_checks.py --mode markdown 出稿.md

# 2) Word 批注 / 模板执行 / 脱敏（各见 references/docx-comments.md、docx-template.md、redaction.md）
python scripts/docx_comments.py add 合同.docx findings.json -o 合同_批注稿.docx
python scripts/docx_comments.py verify 合同.docx 合同_批注稿.docx findings.json
python scripts/apply_docx_template.py 模板.docx 成稿.docx --replacements-json 字段.json
python scripts/docx_redact.py redact 合同.docx -o 合同_脱敏.docx --map 映射.json

# 2.5) 来源区间抽取 / 复杂利息（各见 references/source-span-extraction.md、interest-calculation.md）
python scripts/source_span/spans.py --help
python scripts/interest/scripts/calculate.py --input plan.json --output-dir outputs/run-01

# 3) 需要脚本独有能力时（要件-证据-缺口比对、案件阶段台账模板等）
python scripts/practice_tools.py --help
```

全部**仅用 Python 标准库**；`python-docx` 可选，缺失时相关脚本降级并明确报错。

## 配套技能

| 技能 | 作用 |
|---|---|
| `cn-law-corpus` | 法条检索、原文调取、现行有效判定、**引用核验（防幻觉）** |
| `cn-law-international` | 域外法资源索引（仅索引，不做分析） |

## 安装

```bash
# 作为单个技能安装
python install.py --target ~/.dsh/skills

# 或手动：把整个目录复制到你的 skills 目录
```

安装后 `cn-law-practice` 作为一个技能出现；场景子文件在
`skills/<场景>/SKILL.md`，由你按需读取。
