# cn-law-skills

[![npm](https://img.shields.io/npm/v/cn-law-skills.svg)](https://www.npmjs.com/package/cn-law-skills)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![DSH](https://img.shields.io/badge/DSH-%E2%89%A50.3.0--rc.3-informational.svg)](https://github.com/lijiajun1997/cn-law-skills)
[![corpus](https://img.shields.io/badge/corpus-2%2C220%20%E8%A7%84%E6%B3%95%20%2F%2075%2C444%20%E6%9D%A1-informational.svg)](https://github.com/lijiajun1997/cn-law-skills)

**China law toolkit** — a single DSH plugin covering four things:

| | What you get |
|---|---|
| **Skills** | Statute search and citation verification, contract review, litigation, legal research, drafting, calculation, evidence organization, international law index (10) |
| **Statute tools** | `law_search` / `law_lookup` / `law_verify` / `law_review` / `law_calc` / `law_status` / `law_evidence` — callable directly by the agent |
| **Lawyer workbench** | Sidebar panel: matters, progress, tasks, deadline ledger, documents, research, notes and time across conversations; team profiles and assignment |
| **Lawyer assistant mode** | Choose it when starting a session: strict, evidence-based, non-overreaching conduct rules with tool guardrails; outbound network disabled by default |

Ships with **2,220 statutes / 75,444 articles** — fully offline, no database
subscription, no API key.

[中文](README.zh.md) | English

---

## 装什么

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
| `cn-law-evidence` | 证据整理与举证：资料包解析与 OCR、证据定性与分类、要件-证据-缺口、证据清单/目录/证据册、质证意见、分层交付 |
| `cn-law-international` | 域外法资源索引：各法域官方源与可用项目 |

**Workbench skills**: `lawyer-workbench` (workbench manual), `lawyer-assistant-mode` (conduct rules), `lawyer-team` (team and assignment), `lawbench-data` (JSON protocol)

知识层：60 份参考文件（要件树、条款库、期限表、口径表、30 个案由的裁判规则卡）
＋ 7 张结构化 CSV。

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

---

## 用

```
用户：这份合同有什么风险？
  ↓ cn-law-practice 分流 → cn-law-contract
  ↓ cn-law-core 提供纪律（不重复读）
  ↓ 读 contract-review-workflow.md + clause-library/_index.md
  ↓ cn-law-corpus 核验条号 → cnlaw get / cnlaw valid
  ↓ 产出：问题清单 + 双轴评级 + 修订建议
```

**协作铁律**

1. 一个结论只在一处定 —— 文书环节不修改上游结论，有问题退回上游。
2. 条号只从 `cn-law-corpus` 出 —— 任何场景不得凭记忆写条号。
3. 交付前统一过门禁 —— `practice_tools.py gate` 是唯一检查点。

---

## 工具

全部**仅用 Python 标准库**，无需 `pip install`。

```bash
cnlaw.py search 违约金                      # 检索（支持意译式查询）
cnlaw.py get 民法典 第585条                 # 取条
cnlaw.py valid 民法典 第585条 --date 2026-12-26   # 现行有效判定
cnlaw.py verify --text answer.md --as-of 2026-12-26  # 引用核验

practice_tools.py gate --file 交付物.md      # 交付前门禁
practice_tools.py deadline --from 2026-01-01 --days 15 --skip-holidays
practice_tools.py ledger --file 台账.csv      # 在办案件期限台账
doc_format_checks.py --mode docx 出稿.docx    # 文书排版校验

evidence_tools.py inventory --root 资料包 --out 工作区   # 清点→解析→摘要→标签→分类→索引
evidence_tools.py ocr-inbox  --index 索引.json --ocr ocr.json   # 回填 OCR 结果
evidence_tools.py classify  --index 索引.json   # 定性：证据种类/原件要求/风险等级
evidence_tools.py map       --index 索引.json --elements 要件表.csv   # 要件-证据-缺口
evidence_tools.py build     --index 索引.json --out 成果   # 三层产出：提交法院/交付客户/内部工作底稿
evidence_tools.py check     --index 索引.json --manifest 成果/提交法院/证据清单.csv
```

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
node tools/verify-bundle.mjs               # bundle 自检
```
