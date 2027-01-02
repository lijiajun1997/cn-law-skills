# cn-law-skills —— 中国法一体化插件

面向中国大陆律师的离线插件。**随包附带法条语料** ——
不联网、不订阅数据库、不配 API Key。

---

## 四层结构

| 层 | 是什么 | 给谁用 |
|---|---|---|
| **技能** | 10 个 cn-law-* + 4 个工作台技能 | Agent 按需加载 |
| **法条工具** | 7 个 law_* | Agent 直接调用，拿到的就是答案 |
| **律师工作台** | 5 个 lawbench_* + 侧边栏面板 | 律师与 Agent 共用同一份案件数据 |
| **律师助手模式** | 一个独立预设（新建会话时选） | 行为准则 + 工具护栏 |

技能与工作台共用同一份法条语料、同一套 Node 语料层（`lib/corpus.js`）——
所以「工具查到的」和「面板显示的」必然一致。

---

## 包含什么

### 十个法务技能

| 技能 | 做什么 |
|---|---|
| `cn-law-corpus` | 法条本地检索、原文调取、现行有效判定、**引用核验（防幻觉）** |
| `cn-law-practice` | 实务套件入口：场景分流、协作地图、通用红线 |
| `cn-law-core` | 共用基础：证据分级、推理方法、期间通则、排版规范 |
| `cn-law-contract` | 合同审查与起草：7 步工作流、8 维评分标尺、修订口径 |
| `cn-law-litigation` | 民事诉讼办案：程序审查、请求权要件、举证、期限 |
| `cn-law-research` | 法律检索与研究：检索命题、检索充分性、研究报告 |
| `cn-law-drafting` | 法律文书写作：六态填充、排版规范、交付前检查 |
| `cn-law-calc` | 实务计算与硬规则：利息、加班费、违约金、时效、期限台账 |
| `cn-law-evidence` | 证据整理与举证：资料包解析与 OCR、证据定性与分类、要件-证据-缺口、证据清单/目录/证据册、质证意见、分层交付 |
| `cn-law-international` | 域外法资源索引：各法域官方源与可用项目 |

### 四个工作台技能

`lawyer-workbench`（操作手册）· `lawyer-assistant-mode`（行为准则）·
`lawyer-team`（团队与办案分工）· `lawbench-data`（JSON 数据协议）。

### 随包语料

```
2,220 部法规 / 75,444 条条文
  司法解释 730 · 行政法规 689 · 部门规章 410 · 法律 354 · 法律解释 25 · 宪法 8
  有效 1,550 · 已废止 307 · 已修改 195 · 尚未生效 13
```

覆盖度抽查：民法典 1260/1260、劳动合同法 98/98、刑法 452 + 53 个「之一」条款。

### 知识层

60 份参考文件（要件树、条款库、期限表、口径表、30 个案由的裁判规则卡）
＋ 7 张结构化 CSV（审查检查项、风险模板、条款标准、修订口径…）。

---

## 用起来是什么样

```
用户：这份合同有什么风险？
  ↓ cn-law-practice 分流 → cn-law-contract
  ↓ cn-law-core 提供纪律（不重复读）
  ↓ cn-law-contract 读 contract-review-workflow.md + clause-library/_index.md
  ↓ law_lookup 核验条号（或 law_search 找条文）
  ↓ 产出：问题清单 + 双轴评级 + 修订建议
  ↓ 用户要正式意见书 → cn-law-drafting → law_review 交付前检查
```

**三条规矩**

1. 一个结论只在一处定 —— 文书环节不修改前面的结论，有问题退回上一步。
2. 条号只从法条语料出 —— 用 `law_lookup` 取原文，不得凭记忆写条号。
3. 交付前统一过一遍检查 —— `law_review` 是唯一检查点。

---

## 工具

| 工具 | 做什么 |
|---|---|
| `law_search` | 按关键词找法条；命中率低于 55% 的标近似命中；带 `doc` 时返回 `structure` 章节目录；带 `options` 时附带逐选项语料检查 |
| `law_outline` | 列出某部法规的章节目录（先定位章节，再在该章内检索） |
| `law_option_check` | 多选题：逐个选项检索语料里有没有对应条文（`hits`/`strongHits`/`bestMatch`/`provisions`） |
| `law_lookup` | 法规名 + 条号取原文，判定指定日期是否现行有效 |
| `law_verify` | 引用核验：假引法条、篡改引文、已失效引用、未标注断言 |
| `law_review` | 交付前检查：占位残留、缺来源标注、结论越界、缺法域声明、缺免责 |
| `law_calc` | 期间时效、利息与违约金、在办案件期限台账 |
| `law_status` | 语料规模与构成、数据源、简称对照、条文版本链 |
| `law_evidence` | 证据整理六步：inventory / ocr / classify / map / build / check |
| `lawbench_matter` | 工作台：项目（brief / list / get / context / create / update / …） |
| `lawbench_record` | 工作台：进展、任务、期限、资料、当事人、笔记、工时、成员、分工 |
| `lawbench_verify` | 工作台：法条核验并写入项目研究条目；期限与利息计算 |
| `lawbench_team` | 工作台：团队总览、成员详情、人选推荐 |
| `lawbench_data` | 工作台：JSON 批量导出/导入（默认预检） |

法条检索、取条、有效性判定走 Node 原生 sqlite（`node:sqlite`），不启动子进程；
引用核验与期间/利息计算调用本包内 Python 脚本（仅标准库，自动探测解释器，
优先用 DSH 自带运行时）。

只有排版检查这类需要按受理法院模板复核参数的，才直接跑脚本：

```bash
python assets/cn-law-practice/scripts/doc_format_checks.py --mode docx|markdown 出稿.docx
```

Word 交付相关的脚本（纯标准库，离线）：

| 脚本 | 做什么 |
|---|---|
| `docx_comments.py` | 加 Word 原生批注（不改正文）+ 校验（正文哈希、锚点、markers） |
| `apply_docx_template.py` | 按 `.docx` 模板填 `{{KEY}}`，保留模板的样式/页眉页脚/编号/分节 |
| `compare_docx_template_parity.py` | 检查成稿与模板的 OpenXML 布局结构一致 |
| `audit_docx_structure.py` | DOCX 结构审计（包部件、字体字号、标题、编号、页眉页脚） |
| `audit_text.py` | 中文标点 / 空格 / 空字段轻量审计 |
| `docx_redact.py` | 脱敏 / 还原（13 类规则，映射可还原） |
| `source_span/spans.py` | 字段值绑定源文件哈希 + 精确字符区间 + 引文（check/export） |
| `interest/scripts/calculate.py` | 复杂利息：分段 / LPR / 还本 / 排除期间 / 加倍部分 + Word/Excel/HTML 导出 |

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

安装后技能出现在会话的技能目录里；工具由 Agent 直接调用；
侧边栏出现「律师工作台」；新建会话时可选「律师助手」模式。

**从旧版升级**：1.1.0 起工作台并入本包。若装过独立的 `cn-law-workbench`，
先卸载它再装本包 —— 案件数据保存在本机存储域，不受影响。装好后重启一次 DSH
让侧边栏面板加载。

---

## 授权

代码 MIT。随包语料为公开领域法条文本（《著作权法》第五条），
其来源与许可见 `NOTICE.md`。
