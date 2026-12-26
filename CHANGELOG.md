# Changelog

本项目遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [1.0.0] — 2026-12-27

首个发布版。DSH bundle 形式，9 个技能，随包附带法条语料。

### 技能

| 技能 | 内容 |
|---|---|
| `cn-law-corpus` | 法条本地检索、原文调取、现行有效判定、引用核验（防幻觉） |
| `cn-law-practice` | 实务套件入口：场景路由、协作地图、通用红线 |
| `cn-law-core` | 共享内核：证据分级、推理方法、期间通则、排版规范 |
| `cn-law-contract` | 合同审查与起草：7 步工作流、8 维评分标尺、修订路由 |
| `cn-law-litigation` | 民事诉讼办案：程序审查、请求权要件、举证、期限 |
| `cn-law-research` | 法律检索与研究：检索命题、充分性判定、报告组织 |
| `cn-law-drafting` | 法律文书写作：六态填充契约、排版闸门、交付门禁 |
| `cn-law-calc` | 实务计算与硬规则：利息、加班费、违约金、时效、期限台账 |
| `cn-law-international` | 域外法资源索引 |

### 语料

- 2,220 部法规 / 75,444 条条文
- 覆盖宪法、法律、法律解释、修正案、行政法规、司法解释、部门规章
- 状态标注：现行有效 / 已废止 / 已修改 / 尚未生效
- 完整性抽查：民法典 1260/1260、劳动合同法 98/98、刑法 452 + 53 个「之一」条款

### 工具（仅用 Python 标准库）

- `cnlaw.py` — `seed` / `import` / `search` / `get` / `valid` / `history` / `verify` / `doctor` / `sources` / `stats`
- `practice_tools.py` — `gate` / `deadline` / `interest` / `ledger` / `citation-guard` / `element-check`
- `doc_format_checks.py` — 诉讼文书排版校验（DOCX 12 项 / Markdown 16 项）

### 知识层

- 60 份参考文件（含 30 个案由的裁判规则卡，带人民法院案例库入库编号）
- 7 张结构化 CSV（审查检查项、风险模板、条款标准、修订路由等）

### 设计

- **协作地图**：每个场景声明「接自 / 接什么 / 交给 / 交什么」，避免职责重叠
- **三条铁律**：一个结论只在一处定；条号只从 `cn-law-corpus` 出；交付前统一过门禁
- **零运行时依赖**：目录元数据预生成到 `assets/registry.json`，不解析 YAML
- **两条安装路径**：GitHub 仓库安装含随包语料；npm 包不含语料（55.7 MB），提供镜像导入路径
