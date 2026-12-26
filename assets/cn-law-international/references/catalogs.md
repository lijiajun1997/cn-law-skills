# 目录型资源与跨法域平台

## 一次看全：法律 Skill 目录

| 项目 | ★ | 定级 | 内容 | 许可 | 坑 |
|---|---|---|---|---|---|
| [lawve-ai/awesome-legal-skills](https://github.com/lawve-ai/awesome-legal-skills) | 1049 | **甲** | **最大的法律 Skill 目录，且直接 vendor 了 SKILL.md 本体**：47 插件 / 371 Skill / 61 模板。含 Anthropic 官方 commercial/litigation/privacy 等系列、20+ 芬兰插件、13 个国际刑事法庭（ICC/ICTY/ICTR/IRMCT/ECCC/SCSL/STL）核验优先 Skill | 列表级 CC BY-NC-ND，逐条目各有其许可 | **零中国法覆盖**；1,320 个采集源 blocked；部分条目需付费（Westlaw / GoodLegal）；trust 仅靠人工审阅 |
| [ThomasMoreAI/legal-skills-open](https://github.com/ThomasMoreAI/legal-skills-open) | 164 | 乙 | 开放法律 AI Skill 库，宣称 18,000+ Skill / 54 法域 | Apache-2.0 | 数量为宣称值，需自行抽查 |
| [Vaquill-AI/awesome-legaltech](https://github.com/Vaquill-AI/awesome-legaltech) | 290 | 乙 | 法律科技全景：平台、模型、MCP | 无 | 目录性质 |
| [maastrichtlawtech/awesome-legal-nlp](https://github.com/maastrichtlawtech/awesome-legal-nlp) | 351 | 乙 | LegalNLP 资源清单 | MIT | 偏学术 |
| [openlegaldata/awesome-legal-data](https://github.com/openlegaldata/awesome-legal-data) | 339 | 乙 | 法律文本处理数据集总览 | 无 | 部分数据集已失效 |
| [CSlawyer1985/legal-skillhub](https://github.com/CSlawyer1985/legal-skillhub) | 51 | 乙 | 2,302 个法律 Skill 聚合站（含中国法 1038 / 美国 655 / 通用 411），可按法域/语言/许可筛 | **无根 LICENSE** | 898/2302 未声明许可，默认视为保留所有权利 |
| [alexclowe/awesome-copilot-cowork-plugins](https://github.com/alexclowe/awesome-copilot-cowork-plugins) | 24 | 丙 | 39+ 职业向 Agent Skills 包 | MIT | 含法律相关但非法律专用 |

## 跨法域数据平台

| 项目 | ★ | 内容 | 许可 |
|---|---|---|---|
| [worldwidelaw/legal-sources](https://github.com/worldwidelaw/legal-sources) | 499 | **2,340 个官方源采集脚本 / 237 法域 / 66,208 份样本文档**，统一 schema，公开检索 API | AGPL-3.0（提供商业授权） |
| [lexifina/global-law](https://github.com/lexifina/global-law) | 2583 | "世界的法律在 git 里"：任意条款、任意国家、任意日期；免费 MCP + 免 key 检索 API | 逐源条款 |
| [freelawproject/courtlistener](https://github.com/freelawproject/courtlistener) | 1100 | 美国法院判决全文可检索档案（CourtListener / RECAP） | 自有许可 |
| [open-legal-products/mike](https://github.com/open-legal-products/mike) | 4661 | 开源法律 AI 平台（体量最大） | MIT |
| [Open-Source-Legal/OpenContracts](https://github.com/Open-Source-Legal/OpenContracts) | 1593 | 法律 AI 的开源文档后端（摄取/标注/权限/引用图谱） | MIT |
| [open-agreements/open-agreements](https://github.com/open-agreements/open-agreements) | 72 | 一手来源支撑的美国法律内容（实务指南、50 州综述） | Apache-2.0 |
| [thomasunise/casecite](https://github.com/thomasunise/casecite) | 356 | 自托管法律 RAG 判例研究与文档分析平台 | Apache-2.0 |
| [AnttiHero/lavern](https://github.com/AnttiHero/lavern) | 335 | 67 个专精 agent 的"agentic law firm"，证据驱动审阅 | Apache-2.0 |
| [stella/stella](https://github.com/stella/stella) | 300 | 开源法律工作区 | Apache-2.0 |
| [JustVugg/judicex](https://github.com/JustVugg/judicex) | 72 | 证据驱动的法律起草工作区 | Apache-2.0 |
| [FuturixAI-and-Quantum-Works/Prism-Legal-OS](https://github.com/FuturixAI-and-Quantum-Works/Prism-Legal-OS) | 222 | 开源合同分析、法律研究与诉讼 | AGPL-3.0 |

## 通用（不限法域）工作流 Skill

| 项目 | ★ | 定级 | 说明 | 坑 |
|---|---|---|---|---|
| [gregmos/memoforge](https://github.com/gregmos/memoforge) | 43 | **甲** | 法律备忘录多 agent 流水线：intake→研究→时效核验→IRAC→反驳压测→带 Word 脚注 .docx；真实 Python 包 + ~3600 离线测试 + 冻结源包 SHA-256 + 逐字引证校验 | 多个 MCP 端点是第三方；`*-eli-mcp` 系列 33 法域为批量发布、作者未实测 |
| [DingDuff/dingduff-public](https://github.com/DingDuff/dingduff-public) | 67 | 乙 | 5 个法律研究 Skill + **真 Python 引证校验器**（对本地源文件做精确串匹配） | 语料在闭源服务，需律师账号；定制非商用许可 |
| [sboghossian/master-claude-for-legal](https://github.com/sboghossian/master-claude-for-legal) | 85 | 乙 | 法律团队方法论包 + 3 律所模板 + 公开 webinar 语料 | 无法律实体内容；7 个月未更新 |
| [evolsb/claude-legal-skill](https://github.com/evolsb/claude-legal-skill) | 544 | 乙 | CUAD 41 类风险分类的合同审查 + 市场基准表 | 文件名是小写 `skill.md`，大小写敏感环境可能识别不到；美法导向 |
| [zubair-trabzada/ai-legal-claude](https://github.com/zubair-trabzada/ai-legal-claude) | 1927 | 丙 | 14 Skill + 5 并行 agent | **完全无 LICENSE 文件**；停更 9 个月；纯提示词 |
| [legalopsconsulting/lpm-skills](https://github.com/legalopsconsulting/lpm-skills) | 63 | 乙 | 法律项目管理 16 Skill | 是管理方法论非法律实体；需付费 Claude 计划 |
| [fayerman-source/deslop](https://github.com/fayerman-source/deslop) | 30 | 乙 | 按 Garner + Bluebook 审校法律英语 | 硬编码美式惯例 |
| [jeffreytse/grimoire](https://github.com/jeffreytse/grimoire) | 48 | 丙 | Go CLI + MCP，1300+ Skill 的路由/包管理器 | **本仓库无法律 Skill**，法律内容在另一个 11★ 仓库 |
| [panaversity/agentfactory-business-plugins](https://github.com/panaversity/agentfactory-business-plugins) | 46 | 乙 | legal-ops 插件：法域路由 + 合规日历/DSAR/知产/法务支出 | 大量功能实来自 Anthropic 付费 Legal 插件；元数据自相矛盾 |
| [legaldatahunter/skills](https://github.com/legaldatahunter/skills) | 17 | 丙 | 纯提示词方法论 | **必须配厂商付费 MCP** 才有意义 |
| [Obviously-Not/patent-skills](https://github.com/Obviously-Not/patent-skills) | 21 | 乙 | 专利与技术调研 Skill | 工程分析非法律意见 |

## 法律 AI 基准（选型时用来横向比）

| 项目 | ★ | 说明 |
|---|---|---|
| [HazyResearch/legalbench](https://github.com/HazyResearch/legalbench) | 1375 | LegalBench 英文法律推理基准 |
| [harveyai/biglaw-bench](https://github.com/harveyai/biglaw-bench) | — | 长文本法律任务基准 |
| [ICLRandD/Blackstone](https://github.com/ICLRandD/Blackstone) | 703 | spaCy 法律文本流水线 |
| [LexPredict/lexpredict-lexnlp](https://github.com/LexPredict/lexpredict-lexnlp) | 803 | LexNLP |
| [thunlp/LegalPLMs](https://github.com/thunlp/LegalPLMs) | — | 法律预训练模型综述 |
| [Breakend/PileOfLaw](https://github.com/Breakend/PileOfLaw) | — | 大规模法律语料 |

## 文档工作台与 Word 插件

| 项目 | ★ | 说明 |
|---|---|---|
| [Vaquill-AI/ms-word-addin](https://github.com/Vaquill-AI/ms-word-addin) | 87 | Word 插件形态的法律 AI |
| [DocketDrafter/docketdrafter-plugins](https://github.com/DocketDrafter/docketdrafter-plugins) | 11 | Claude Cowork / Code 的法律研究插件 |
| [protomated/legal-context-ce](https://github.com/protomated/legal-context-ce) | 32 | Clio 文档管理与 AI 助手的 MCP 桥 |
