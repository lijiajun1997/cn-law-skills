# Changelog

本项目遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [1.1.1] — 2026-12-27

安装与调试验收中发现的问题修复。全部修复经过实际调用验证。

### 阻断性修复

- **lawbench_record 参数被宿主剥离**：DSH 只透传 schema 中声明过的参数
  （即使 `additionalProperties: true`）。原 schema 依赖动态顶层字段，
  `name`/`title` 等字段到不了服务层，add/update 静默失败。现逐一声明
  全部实体字段，并增加 `data` 对象作为备用载体（顶层字段优先）。
  同时补上 `limit`、`area` 两个 list 过滤参数。
- **语料库自愈**（`index.js`）：npm 包与 git 安装都不含 corpus.db（体积
  原因被排除在 files 白名单外），重装后新一代目录语料缺失、全部法条
  工具失效。现在激活时自动把 corpus.db 播种到持久缓存
  （`DSH_HOME\cn-law-corpus-cache\`）；重装/升级后若新目录缺语料，
  自动从缓存恢复。两者皆无时给出可操作的修复指引。
- **getDb Promise 缓存**（`lib/tools.js`）：一次瞬时失败后拒绝被永久
  缓存，此后所有 law_* 语料工具恒失败。改为先赋值、失败时仅清同名
  Promise。

### 计算与脚本修复

- `cmd_deadline`：自然日模式误跳过周末（只计工作日）。现按日历日逐日
  计数，末日遇周末顺延（仅识别周六日，法定节假日需人工核验——
  民法典第203条口径）；工作日模式保留跳过逻辑。
- `cmd_ledger`：存在逾期项时以退出码 1 结束，工具层把正确输出误判为
  脚本错误。JSON 模式恒以 0 退出，逾期状态由 level 字段承载。
- `evidence_tools.py` 的 classify/map/build/check/ocr-inbox 忽略 `--json`
  打印人类文本，工具层解析失败。五个命令均补 JSON 分支。
- 占位检测：`【律师姓名】【日期】` 类占位不再漏检（任意 `【…】`
  均为候选，明细含命中文字）。
- 交付门禁的断言检测：「不构成对案件结果的承诺」类免责声明不再误报
  （关键词前无 不/未/无 才计为断言）。

### 表述与推断修正

- 领域推断关键词「数据」过于宽泛（"测试数据"即命中数据合规），
  收窄为「数据合规」。
- `lawbench_verify` 自然日口径的注记：baseDate+days 已实现「起算日
  不计入」，原注记表述有误；顺延核验指向民法典第203条。
- `law_calc` 说明：周末顺延与工作日跳过仅识别周六日，未接入法定节假日
  与调休，结果需律师核验。
- 缺语料时的报错信息给出缓存路径与建库命令。

## [1.1.0] — 2026-12-27

把律师工作台与律师助手模式合并进本包。从两个插件变成一个。

### 合并了什么

- **律师工作台**：跨会话的案件空间（项目、进展、任务、期限、资料、笔记、
  检索依据、工时）、团队分工（成员档案、能力画像、负荷、办案分工），
  配一个侧边栏面板。
- **律师助手模式**：一个独立预设（新建会话时可选），内置严谨、有依据、
  不越权的行为准则与工具护栏；默认禁止联网外发，结案/归档/删除/人员
  调配只登记待确认事项，由律师在面板批准。

### 新增工具（7 个，Agent 直接调用）

`law_search` · `law_lookup` · `law_verify` · `law_review` · `law_calc` ·
`law_status` · `law_evidence`

以前查一条法条要先花几轮工具调用做环境考古（找解释器、找脚本、拼命令行、
找数据库路径），法律事一个字没干。现在一次调用出结果。

### 语料查询搬到 Node 原生

`lib/corpus.js` 用 `node:sqlite` + FTS5 trigram 直读语料库 ——
没有子进程、没有 PATH 依赖、没有编码问题。检索语义与 Python 侧逐条对齐，
`tools/tests/test_corpus.mjs` 逐字段比对两边结果。

### 修的问题

- `cnlaw.py` 读 stdin 用控制台代码页（GBK），中文管道直接解码失败
- 别名精确命中没有优先于模糊匹配，「合同法」会命中「劳动合同法」
- 裸条号「585」解析失败（只认带「条」字的写法）
- 新增 60 条常用简称别名：民诉法、刑诉法、证据规定、劳动合同法……
- 技能正文 84 处工程行话换成律师语言（门禁→交付前检查、路由→分流、
  R-A/R-B/R-C→高/中/低风险 等）

### 破坏性变更

- 工作台从独立包 `cn-law-workbench` 并入本包。装过旧工作台的，
  需先卸载 `cn-law-workbench` 再装本包 —— 数据留在本机存储域，不受影响。
- `lawbench_verify` 的法条查询改走 Node 语料层，结果与 `law_lookup` 一致。

### 合并后的 review 修正（同属 1.1.0，未另发版）

**阻断级**

- `workbench/client.js` 的模块加载器 id 还是旧包名 `cn-law-workbench`。
  DSH 按包名索引客户端 factory，id 不符时不会报错，只是侧边栏面板永远不出现。
  已改为 `cn-law-skills`，并在 `verify-bundle.mjs` 加静态检查防止再犯。

**重复实现收拢**

- 工作台 `lawbench_verify.search` 原本另起 Python 进程调 `cnlaw search`。
  现在走共享的 Node 语料层（`lib/corpus.js`），与 `law_search` 同一套实现。
- 工作台 `external.js` 自己实现了一套 `detectPython`（Windows 硬编码 `py`）+
  子进程 + JSON 解析。现在复用 `lib/tools.js` 的 `runJson` 与解释器探测
  （优先 DSH 自带运行时），`settings.pythonPath` 仍可覆盖。
- 工作台 4 个技能的元数据原本在 `workbench/lib/skills.js` 里另抄一份，
  与 SKILL.md 已经漂移。现在只从各 SKILL.md 的 frontmatter 读。
- `index.js` 补回启动诊断（记一行预设清单 id 与状态，不含案件数据）。

**行为修正**

- `law_lookup`：`asOf` 默认改本地日期（原先 `toISOString` 是 UTC，北京时间
  0–8 点会差一天）；且真正把 `asOf` 传给 `getArticle`（描述里承诺「给了日期
  就取当时生效的版本」，之前只有显式传 asOf 才生效）；结果顶层的 `asOf`
  之前被 `rows[0].as_of`（恒为 null）覆盖。
- `law_calc` deadline：`days` 改为必填。之前缺省会悄悄按 15 天计算。
- `law_evidence` 工具描述里的 R-A/R-B/R-C、工作底稿等行话清理。

**清理**

- 删除合并残留的死文件 `workbench/cordis.patch.yml`、`workbench/icon.svg`。
- `preset/lawyer-mode.js`、`workbench/lib/skills.js` 的错误/日志前缀改为新包名。
- `workbench/client.js` 设置页文案：不再说「另装 cn-law-skills」「自动在常见位置
  查找」，改为说明语料随本插件附带、一般留空即可。
- README 中英文与 DETAIL：去重（重复的技能行、重复的命令块）、去掉「门禁/路由/
  内核/交付物」等行话、去掉对旧命令行的主推。
- CI：JS 语法检查覆盖全部运行时文件；新增工作台集成自检 `test_workbench.mjs`；
  `engines.node` 提到 `>=22.13.0`（`node:sqlite` 免 flag 的最低版本）。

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
