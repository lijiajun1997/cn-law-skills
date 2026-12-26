# cn-law-skills —— 中国大陆法与域外法技能包

面向中国大陆律师的离线技能包。**随包附带法条语料，安装即用** ——
不联网、不订阅数据库、不配 API Key。

---

## 包含什么

### 九个技能

| 技能 | 做什么 |
|---|---|
| `cn-law-corpus` | 法条本地检索、原文调取、现行有效判定、**引用核验（防幻觉）** |
| `cn-law-practice` | 实务套件入口：场景路由、协作地图、通用红线 |
| `cn-law-core` | 共享内核：证据分级、推理方法、期间通则、排版规范 |
| `cn-law-contract` | 合同审查与起草：7 步工作流、8 维评分标尺、修订路由 |
| `cn-law-litigation` | 民事诉讼办案：程序审查、请求权要件、举证、期限 |
| `cn-law-research` | 法律检索与研究：检索命题、检索充分性、研究报告 |
| `cn-law-drafting` | 法律文书写作：六态填充契约、排版闸门、交付门禁 |
| `cn-law-calc` | 实务计算与硬规则：利息、加班费、违约金、时效、期限台账 |
| `cn-law-international` | 域外法资源索引：各法域官方源与可用项目 |

### 随包语料

```
2,220 部法规 / 75,444 条条文
  司法解释 730 · 行政法规 689 · 部门规章 410 · 法律 354 · 法律解释 25 · 宪法 8
  有效 1,550 · 已废止 307 · 已修改 195 · 尚未生效 13
```

覆盖度抽查：民法典 1260/1260、劳动合同法 98/98、刑法 452 + 53 个「之一」条款。

### 知识层

60 份参考文件（要件树、条款库、期限表、口径表、30 个案由的裁判规则卡）
＋ 7 张结构化 CSV（审查检查项、风险模板、条款标准、修订路由…）。

---

## 用起来是什么样

```
用户：这份合同有什么风险？
  ↓ cn-law-practice 分流 → cn-law-contract
  ↓ cn-law-core 提供纪律（不重复读）
  ↓ cn-law-contract 读 contract-review-workflow.md + clause-library/_index.md
  ↓ cn-law-corpus 核验条号 → cnlaw get / cnlaw valid
  ↓ 产出：问题清单 + 双轴评级 + 修订建议
  ↓ 用户要正式意见书 → cn-law-drafting → practice_tools.py gate
```

**协作铁律**

1. 一个结论只在一处定 —— 文书环节不修改上游结论，有问题退回上游。
2. 条号只从 `cn-law-corpus` 出 —— 任何场景不得凭记忆写条号。
3. 交付前统一过门禁 —— `practice_tools.py gate` 是唯一检查点。

---

## 工具

全部**仅用 Python 标准库**，无需 `pip install`。

| 命令 | 做什么 |
|---|---|
| `cnlaw.py search / get / valid / history` | 检索、取条、现行有效判定、版本链 |
| `cnlaw.py verify --text <file>` | 引用核验：假引法条、篡改引文、已失效引用、未标注断言 |
| `practice_tools.py gate --file <f>` | 交付前门禁：占位残留、来源标签、结论禁语、法域声明 |
| `practice_tools.py deadline / interest` | 期间与时效计算、利息与违约金计算 |
| `practice_tools.py ledger --file <csv>` | 在办案件期限台账，按紧急度排序 |
| `practice_tools.py element-check` | 要件-证据-缺口比对 |
| `doc_format_checks.py --mode docx\|markdown` | 诉讼文书排版校验（12 项 / 16 项） |

---

## 明确不覆盖

| 不覆盖 | 原因 |
|---|---|
| 案例 / 判决书 / 类案检索 | 本包无案例库，且裁判文书网有访问限制 |
| 企业工商信息核验 | 无联网核验能力，改为线下核验 |
| 地方性口径 | 各省市差异大，静态表会过期 → 标注「需按案件地核验」 |
| 实时法规动态 | 离线库不联网，用 `cnlaw import` 增量更新 |
| 利益冲突检索 / 计时计费 / 律所管理 | 属律所管理系统，不是法律技能 |

**原则：宁可标「待核验」，不假装能做。**

---

## 安装

**Plugins → Add plugin → 选择本目录**，或：

```bash
dsh plugin install cn-law-skills
```

安装后技能出现在会话的技能目录里。

---

## 授权

代码 MIT。随包语料为公开领域法条文本（《著作权法》第五条），
其来源与许可见 `NOTICE.md`。
