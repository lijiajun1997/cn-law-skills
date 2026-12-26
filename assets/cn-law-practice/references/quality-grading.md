> **等级**：甲（实务整合）
> **法域**：中国大陆法
> **核验要求**：本表所列法条依据均处于"待以 cn-law-corpus 核验"状态，核验通过前不得作为已核验依据引用。

# 知识层内容分级与选用索引

本表回答两个问题：**每份知识文件是什么**、**什么时候加载哪一份**。

## 一、等级定义

| 等级 | 含义 | 判定标准 |
|---|---|---|
| **甲（实务整合）** | 可直接用于交付 | 含具体条号 / 计算口径 / 枚举值域 / 可执行断言 / 失败模式清单 |
| **乙（方法论与流程纪律）** | 约束做法，不承载结论 | 含方法步骤、检验规则、输出契约，但无可直接引用的实体依据 |
| **丙（通用模板）** | 仅作骨架 | 模板化表述，无实质信息 —— **不进本套件** |

**等级回答的是"这份文件本身的信息密度"**，与文件头部的「等级」字段不冲突：
头部统一写作 `甲（实务整合）`（指它属于实务知识层），本表的细分列指其内部断言密度。

## 二、加载策略

```
拿到任务
  │
  ├─ 判场景 → skills/<场景>/SKILL.md          （必读）
  │
  ├─ 查知识 → 本表选 1–3 份 references         （按需，不要通读）
  │            场景 skill 里已列好对应关系
  │
  ├─ 算数字 → scripts/practice_tools.py          （确定性计算）
  │            deadline / interest / calc
  │
  ├─ 查数据 → cn-law-corpus                     （条号核验、时效判定）
  │
  └─ 出稿前 → scripts/doc_format_checks.py      （排版闸门）
```

**单次任务通常加载 1 份 skill + 1–2 份 reference。** 30 件案由卡不要连读，
按案由查表定位。

## 三、通用与场景共用（12 件）

| 文件 | 细分 | 内容 |
|---|---|---|
| `references/legal-reasoning-methods.md` | 甲 | **法律推理四段式**：解释（文义／体系／目的／历史／规范意义）＋ 推理（演绎／归纳／类比／溯因／反事实／形式法律后果／冲突解决）＋ 论证（论证链／强度评估／证据效力／风险排序）＋ 判断（要素提取／争点识别／判决预测）。每法附验证规则、致命错误表、常见陷阱、置信度体系 |
| `references/evidence-burden-of-proof.md` | 甲 | 六类纠纷举证责任速查 ＋ **9 类特殊侵权倒置专表** ＋ 规范说四分法 |
| `references/evidence-completeness-matrix.md` | 乙 | 要件→证据闭合检验树 ＋ 六类缺证情形 ＋ 证据状态四档标注 |
| `references/labor-calculation.md` | 甲 | 加班费三档公式、21.75 折算、**双倍工资逐月时效切分**、竞业补偿 |
| `references/labor-arbitration-deadline.md` | 甲 | 仲裁时效持续侵害／中断／中止三规则 ＋ 中断情形的证据要求 |
| `references/criminal-sentiments.md` | 甲 | 法定量刑 15 项 ＋ 酌定从宽 18 项 ＋ 从重 9 项 ＋ 自首／立功认定要点 ＋ 分环节取证指引 |
| `references/contract-review-standards.md` | 甲 | 条款级审查八维度框架、五维度深度审查、SMART 五维检验、三点一线完备性检验、审查意见四法与标准格式 |
| `references/document-fill-slot-contract.md` | 甲 | 待填项五态标签契约 ＋ 取证填充纪律 ＋ 逐字命中强约束 |
| `references/claim-elements.md` | 甲 | **八类请求权的要素式要件树**：原给付／违约损害赔偿／合同解除后返还／缔约过失／过错侵权（三框架）／物权返还／不当得利／无因管理 |
| `references/partner-review-checklist.md` | 甲 | **合伙人质控清单**：第 0 步判断谁该审 → 第 1 步机器先过 → 第 2 步实体四问 → 第 3 步交付形态 → 第 4 步怎么写打回意见 ＋ 30 秒快速判断版 |
| `references/matter-deadline-ledger.md` | 甲 | **在办案件期限台账**：CSV 格式与字段口径 ＋ 8 类期限的起算点与逾期后果 ＋ 保全期限专表 ＋ 维护节奏 ＋ 与 `deadline`/`ledger` 工具的分工 |
| `references/client-brief.md` | 甲 | **客户风险简报**：与法律意见书的区别 ＋ 六段模板 ＋ 严重度表述法 ＋ 「本次未覆盖」栏 ＋ 常见毛病对照 |

## 四、合同场景（15 件）

| 文件 | 细分 | 内容 |
|---|---|---|
| `references/contract-review-workflow.md` | 甲 | **7 步合同审查工作流**：立场声明 → 效力审查优先 5 项 → 框架审阅 4 问 → 逐条审查 → **8 维评分标尺** → **修订 5 分类路由 ＋ 4 问自检** → 三件套交付规范 |
| `references/clause-library/_index.md` | 甲 | **65 条「风险关键词→条款ID」映射** ＋ 10 类前缀分类 ＋ 前缀→文件对照 |
| `references/clause-library/subject.md` | 甲 | 一、主体（CL-SUB）标准条款 |
| `references/clause-library/quality.md` | 甲 | 二、标的质量（CL-QUA）标准条款 |
| `references/clause-library/payment.md` | 甲 | 三、价款支付（CL-PAY）：价款确定、四节点分期、逾期利息、利率上限、砍头息、提前还款、定金罚则、定期对账 |
| `references/clause-library/term.md` | 甲 | 四、履行期限（CL-PER）标准条款 |
| `references/clause-library/liability.md` | 甲 | 五、违约责任（CL-LIA）：违约金总则、畸高防控（双限额）、根本违约、禁双重获利、服务期违约金分摊、利息与违约金择一、免责事由 |
| `references/clause-library/dispute-resolution.md` | 甲 | 六、争议解决（CL-DIS）标准条款 |
| `references/clause-library/confidentiality.md` | 甲 | 七、保密（CL-CFD／CL-LAB）标准条款 |
| `references/clause-library/ip.md` | 甲 | 八、知识产权（CL-IPR）标准条款 |
| `references/clause-library/termination.md` | 甲 | 九、解除终止（CL-TER）标准条款 |
| `references/clause-library/notice.md` | 甲 | 十、通知送达（CL-NTC）标准条款 |
| `references/contract-review/methodology.md` | 乙 | 法域中立审查骨架 |
| `references/contract-review/output-and-severity.md` | 甲 | 双轴评级 ＋ 13 字段问题卡 ＋ 来源／状态双标签体系 |
| `references/contract-review/labor-review-card.md` | 甲 | 劳动合同审查卡 ＋ 失败模式 ＋ deal-breaker |

## 五、诉讼场景（2 件）

| 文件 | 细分 | 内容 |
|---|---|---|
| `references/litigation-procedure-routing.md` | 甲 | **程序八大家族路由表** ＋ 易混淆消歧 ＋ 各家族规范落盘位置对照 |
| `references/litigation-doc-format.md` | 甲 | **诉讼文书格式规范**（字号／行距／缩进／对齐／落款／日期／称谓）＋ **V1–V12 校验项** ＋ Markdown 侧 R1–R10／S1–S6 规则 ＋ C1–C10 清洗 |

## 六、案由库（30 件，`references/case-types/`）

每件一份卡，结构统一：**常见争点／请求权与抗辩要点／证据要点与形式要件／
常见败诉原因／裁判规则（带人民法院案例库入库编号）／问答示例**。

| 案由 | 收录入库编号 | 体量 |
|---|---|---|
| 买卖合同纠纷 | 80 | 大 |
| 借款合同纠纷 | 95 | 大 |
| 建设工程合同纠纷 | 42 | 大 |
| 租赁合同纠纷 | 37 | 大 |
| 服务合同纠纷 | 34 | 大 |
| 劳动争议 | 36 | 大 |
| 劳动合同纠纷 | 30 | 大 |
| 商标权权属、侵权纠纷 | 87 | 大 |
| 著作权权属、侵权纠纷 | 107 | 大 |
| 股权转让纠纷 | 21 | 中 |
| 物业服务合同纠纷 | 15 | 中 |
| 产品责任纠纷 | 13 | 中 |
| 保证合同纠纷 | 13 | 中 |
| 网络侵权责任纠纷 | 12 | 中 |
| 承揽合同纠纷 | 10 | 中 |
| 公司决议纠纷 | 9 | 中 |
| 股东知情权纠纷 | 8 | 中 |
| 破产债权确认纠纷 | 7 | 中 |
| 抚养纠纷 | 7 | 中 |
| 继承纠纷 | — | 中（条目式典型案例） |
| 离婚纠纷 | 5 | 中 |
| 离婚后财产纠纷 | 4 | 中 |
| 医疗损害责任纠纷 | 3 | 小 |
| 人格权纠纷 | 3 | 小 |
| 商标合同纠纷 | 3 | 小 |
| 机动车交通事故责任纠纷 | — | 小（裁判思路 ＋ 口径提醒） |
| 房屋租赁合同纠纷 | — | 小（编号式问答） |
| 所有权纠纷 | 1 | 小 |
| 自然人民间借贷纠纷 | — | 小（借贷合意 ＋ 款项交付证明要点） |

> **薄件使用提示**：`自然人民间借贷纠纷` 的实质内容只有"借贷合意 ＋ 款项交付"的
> 证明要点，规则完整度不足 —— 民间借贷实务优先用 `借款合同纠纷`（95 个入库编号）。
> `机动车交通事故责任纠纷` 的责任比例是行业口径，**不是**有案例库支撑的裁判规则。

## 七、结构化表（`data/*.csv`，7 件）

| 文件 | 行 × 列 | 用途 | 选用 |
|---|---|---|---|
| `risk_templates.csv` | 123 × 16 | 风险模板 | 合同审查出风险条目 |
| `review_checklists.csv` | 53 × 9 | 按合同类型的审查检查项 | 起草/审查前取检查清单 |
| `contract_types.csv` | 30 × 8 | 合同类型与审查要点 | 定类型后取要点 |
| `revision_routing.csv` | 23 × 6 | 修订 5 分类路由规则 | 决定问题怎么改 |
| `clause_standards.csv` | 18 × 10 | 条款标准与依据 | 补条款时取标准措辞 |
| `risk_labels.csv` | 15 × 6 | 风险标签枚举 | 统一风险命名 |
| `risk_templates_new.csv` | 26 × 8 | 风险模板增量 | 与主库编号有重叠，合并前需去重 |

> **读取方式**：用 Python `csv` 模块读，**不要按物理行切分**
> （`contract_types.csv` 的 `review_points` 字段内嵌换行符）。
>
> **使用前提**：CSV 的 `legal_basis` 列一律处于待核验状态，引用前必须经
> `cn-law-corpus` 核验。

## 八、使用红线

1. **条号必须核验。** 任何条号引用，先过 `cnlaw get` ＋ `cnlaw valid`。
2. **口径必须标注。** 地方口径／全国口径／行业口径／时效性口径，不标就是误导。
3. **知识层不替代判断。** 甲级件给的是可复用的规则与口径，不是本案的结论。
4. **缺件要明说。** 案由卡覆盖不到时，声明缺口并回到要件树自己拆，
   不要用相邻案由的规则凑。
5. **外部数据不假装有。** 案例库全文、主体工商核验、实时法规动态本套件不提供，
   需要时走人工核验或商业数据库。
