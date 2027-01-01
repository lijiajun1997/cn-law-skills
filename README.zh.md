# cn-law-skills

**中国法一体化插件** —— 面向 DeepSeek Harness。四件事一次装完：

| | 装什么 |
|---|---|
| **技能** | 法条检索核验、合同审查、诉讼办案、法律检索、文书写作、实务计算、证据整理举证、域外法索引（10 个），另有 4 个工作台技能 |
| **法条工具** | `law_search` / `law_lookup` / `law_verify` / `law_review` / `law_calc` / `law_status` / `law_evidence` —— Agent 直接调用 |
| **律师工作台** | 侧边栏面板：跨对话管理项目、进展、任务、期限、资料、依据、笔记、工时；团队分工与能力画像 |
| **律师助手模式** | 新建会话时可选：严谨、有依据、不越权的行为准则 + 工具护栏，默认禁止联网外发 |

附带 **2,220 部法规 / 75,444 条法条语料**：不联网、不订阅数据库、不配 API Key。
从 GitHub 仓库安装时 seed 随包附带，开箱即用；npm 包为控制体积不带 seed，按
[cn-law-corpus 技能](assets/cn-law-corpus/SKILL.md)里的导入路径建库即可。

[English](README.md) | 中文

---

## 技能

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
| `cn-law-patent` | 专利实务：交底书、申请文件四件套、检索、解读、审查答复、布局、对照表 |
| `cn-law-international` | 域外法资源索引：各法域官方源与可用项目 |

**工作台技能**：`lawyer-workbench`（工作台操作手册）、`lawyer-assistant-mode`（律师助手行为准则）、
`lawyer-team`（团队与办案分工）、`lawbench-data`（JSON 数据协议）。

知识层：60 份参考文件（要件树、条款库、期限表、口径表、30 个案由的裁判规则卡）＋ 7 张结构化 CSV。

---

## 装

**Plugins → Add plugin → 选本目录**，或：

```bash
dsh plugin install cn-law-skills
```

从 GitHub 装：

```bash
git clone https://github.com/lijiajun1997/cn-law-skills
dsh plugin install ./cn-law-skills
```

装好后：技能出现在会话的技能目录里；工具由 Agent 直接调用；
侧边栏多一个「律师工作台」；新建会话时可选「律师助手」模式。

---

## 用

```
用户：这份合同有什么风险？
  ↓ cn-law-practice 分流 → cn-law-contract
  ↓ cn-law-core 提供纪律（不重复读）
  ↓ 读 contract-review-workflow.md + clause-library/_index.md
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

法条查询走 Node 原生 sqlite（`node:sqlite`），不启动子进程；其余脚本只用 Python 标准库，无需 `pip install`。

| 要做的事 | 调用 |
|---|---|
| 按关键词找法条 | `law_search(query, limit?)` |
| 列出某部法规的章节目录 | `law_outline(doc)` |
| 多选题：逐个选项查语料里有没有对应条文 | `law_option_check(options)` |
| 按法规名+条号取原文 + 现行有效判定 | `law_lookup(doc, article, asOf?)` |
| 检查一段分析里的引用有没有错 | `law_verify(text, asOf?)` |
| 交付前检查（占位 / 缺来源标注 / 结论越界 / 缺声明） | `law_review(text)` |
| 期间时效、利息违约金、期限台账 | `law_calc(action, …)` |
| 库规模、数据源、简称对照、版本链 | `law_status(action, …)` |
| 整理证据材料 | `law_evidence(action, …)` |
| 工作台：项目 / 记录 / 团队 / 批量导入 | `lawbench_matter` / `lawbench_record` / `lawbench_team` / `lawbench_data` |
| 工作台：法条核验并写入项目研究条目 | `lawbench_verify(action, …)` |

只有这几件事需要自己跑命令：

```bash
# 诉讼文书排版检查（要按受理法院模板复核参数，没做成工具）
python assets/cn-law-practice/scripts/doc_format_checks.py --mode docx 出稿.docx

# Word 批注 / 模板执行 / 脱敏（详见 cn-law-practice 的 references）
python assets/cn-law-practice/scripts/docx_comments.py add 合同.docx findings.json -o 合同_批注稿.docx
python assets/cn-law-practice/scripts/apply_docx_template.py 模板.docx 成稿.docx --replacements-json 字段.json
python assets/cn-law-practice/scripts/docx_redact.py redact 合同.docx -o 合同_脱敏.docx --map 映射.json

# 语料库还没建时（npm 安装的包不带 seed）
python assets/cn-law-corpus/scripts/cnlaw.py seed
```

> 语料库建好后，插件激活时会自动把 corpus.db 播种到持久缓存
> （`DSH_HOME\cn-law-corpus-cache\`）。之后重装/升级插件，新一代目录
> 缺语料时会自动从缓存恢复，无需重建；首次安装（缓存也为空）才需要
> 上面的命令。

---

## 不覆盖什么

案例与判决书检索、企业工商信息核验、地方性口径、实时法规动态，
以及利益冲突检索 / 计时计费 / 律所管理。

**原则：宁可标「待核验」，不假装能做。**

---

## 授权

代码 MIT。随包语料为公开领域法条文本（《著作权法》第五条），
来源与许可见 [NOTICE.md](NOTICE.md)。

## 开发

```bash
python tools/audit.py .                    # 质量自检
python tools/tests/test_skill_links.py     # 技能协作性
python tools/tests/test_content_parity.py  # 知识层结构
python tools/build-registry.py --check     # 技能清单与 SKILL.md 同步
node tools/verify-bundle.mjs               # bundle 自检
node tools/tests/test_corpus.mjs           # 语料层（Node 与 Python 对照）
node tools/tests/test_tools.mjs            # 法条工具
node tools/tests/test_workbench.mjs        # 工作台与技能/法条层集成
```
