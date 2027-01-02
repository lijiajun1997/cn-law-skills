# Changelog

## [1.8.0] — 2027-01-02

### 合入第二批开源能力（来源区间抽取 + 复杂利息计算）

**1. 来源区间抽取（legal-extraction-skill，MIT）**
- 新增 `scripts/source_span/spans.py`（+ `docx_text.py`）：每个抽取值绑定到源文件
  哈希 + 精确字符区间 + 引文；`found` / `not-found` / `ambiguous` 三态；
  `check` 会抓出源文件改动、区间不匹配、缺引文、归一化无备注、字段漏处理；
  .docx 直读并保留 Word 编号，隐含文本/脚注等写入 `not_read` 告警。
- 新 reference：`references/source-span-extraction.md`；`cn-law-evidence` 第一步与
  `cn-law-drafting` 六态契约接入（`extracted` 字段的逐字命中闸门）。

**2. 复杂利息计算（legal-interest-calculator-skill，MIT）**
- 新增 `scripts/interest/`（calculate / calculator / exports / verify / update_lpr，
  `data/lpr.json` 截至 2026-10-02，`examples/` 三份参数样例）：支持
  固定/节点/LPR 三种利率、分段、还本冲本金、排除期间、首尾日口径、
  迟延履行加倍部分（0.0175%/日）、舍入方式、Word/Excel/HTML 导出、
  按日独立重算与产物校验。
- 新 reference：`references/interest-calculation.md`；`cn-law-calc` 接入
  （简单单利仍用 `law_calc action=interest`，复杂分段用脚本）。
- 移植时仅修正测试的 Windows 编码（subprocess 读 UTF-8）。

### 测试
- `tools/tests/test_source_span.py`（11 项）、`tools/tests/test_interest_calc.py`（35 项），
  均接入 CI；未改动被测代码的行为。
- NOTICE.md 增两条第三方来源；registry 仍为 11 个技能。

## [1.7.0] — 2027-01-01

### 合入四个开源项目的能力（Word 交付 + 脱敏 + 专利）

按「离线、标准库、许可清楚、有测试」筛选，合入以下四项（详见 NOTICE.md 的第三方来源表）：

**1. Word 原生批注（只加批注、不改正文）**
- 新增 `scripts/docx_comments.py`：`add` 把 findings.json 写成 Word 原生批注，
  `verify` 校验正文段落文本与哈希一致、每条批注三行结构文本与风险作者正确、
  start/end/reference 各一、锚点精确匹配、comments.xml 与关系与 content-type 存在。
- 纯标准库实现（zipfile + xml.etree），不依赖 lxml；**拒绝**合并/嵌套表格、页眉页脚、
  域、修订容器、重叠锚点等不安全锚点。
- 新 reference：`references/docx-comments.md`；`cn-law-contract` 第八节改为给出命令与入口
  （原来写的是「本套件不提供 Word 批注生成器」）。

**2. Word 模板执行与格式门禁**
- 新增 `scripts/apply_docx_template.py`（按模板复制包结构，只替换 `{{KEY}}` 文本节点）、
  `compare_docx_template_parity.py`（模板一致性门禁）、
  `audit_docx_structure.py`（OpenXML 结构审计）、`audit_text.py`（中文标点/空字段审计）。
- 新 reference：`references/docx-template.md`（模板执行 / 内容锁定 / 失败模式 /
  与 `doc_format_checks.py`、`law_review` 的分工）。
- `cn-law-drafting` 第四步接入。

**3. 脱敏与还原**
- 新增 `scripts/docx_redact.py`（`redact` / `restore` / `rules`）与
  `data/redaction_rules.json`（13 类规则：邮箱、身份证、公司名、日期、金额、人名、
  统一社会信用代码、组织机构代码、专利申请号、文件编号、电话、项目名、地址）。
- **同一原文始终映射到同一占位符**，映射 JSON 可精确还原；支持 docx 与 txt/md。
- 规则做了针对性修正：公司名支持括号（保留分隔符）、地址只替换值、金额加 ¥/￥与中文大写。
- 新 reference：`references/redaction.md`（含必须的人工复核清单：映射文件绝不外发）。

**4. 专利实务**
- 新增场景技能 **`cn-law-patent`**：交底书、申请文件四件套、检索、解读、审查答复、
  专利布局（保护型 1+N）、权利要求对照表的流程与分工；新 reference：
  `references/patent-practice.md`。
- 与既有能力衔接：条号走 `law_lookup` 核验；Word 走模板/批注/脱敏脚本；
  **离线原则不变**——专利检索需联网，本插件不把技术材料发到外部。

### 测试与文档
- 新增 `tools/tests/test_practice_scripts.py`（16 项断言：批注 add/verify、模板填充与
  一致性、脱敏/还原、文本审计、结构审计），并接入 CI；`lib/run-tests.mjs` 仍跑 4 套 JS 套件。
- registry 由 10 个技能增至 11 个；practice 路由表与知识层表补入口；
  README / README.zh / docs/DETAIL.md 补工具说明；NOTICE.md 增第三方来源表。

## [1.6.0] — 2026-12-31

### 新增知识层：刑事辩护文书骨架 + 律所委托手续（只取「结构」，不引入原模板正文）

对外部一批律师资料（3833 份 md）做了质量统计 + 本地模型批量评估（140 份分层抽样）：

- **24%** 提到已废止法律（合同法 / 物权法 / 婚姻法…），提到民法典的仅 **1** 份；
- **54%** 带占位符；101 份完全重复；文件名有乱码与重号；
- 本地模型判断：140 份**全部为「只取结构」(structure-only)**，多数「过时 / 不确定」，
  **无一份「可直接用」**。

因此只提取其中的结构价值，写成两份 reference（不引入原文本）：

- **`references/criminal-defense-documents.md`** —— 刑事辩护文书骨架：
  会见笔录分阶段问题清单（侦查 / 审查起诉 / 一审 / 二审 / 死刑复核）、
  取保候审 / 非法证据排除 / 调查令 / 申请证人出庭等申请类的「栏目 + 要点」、委托手续；
- **`references/law-firm-engagement.md`** —— 律所委托手续与法律服务合同：
  授权委托书要素、委托代理合同八段、风险代理的边界、常年法律顾问要点。

`cn-law-practice/SKILL.md` 的分流表与知识层表、`cn-law-drafting/SKILL.md` 的文种表
接入了上述两个入口。所有条文引用均按现有纪律标注核验状态（[待核验]）。

## [1.5.0] — 2026-12-31

这一版把 2026-12-30 ~ 12-31 的多轮机制迭代合入主线（在 v11 → v27 的工作副本上完成，
评测方法、全部正负结果见仓库外的 `ITERATION-PROTOCOL.md` / `RUNLOG.md`）。
**核心结论先说：多选正确率没有超过裸 LLM（28/75 vs 21/75）；唯一可测的正向结果是
实务任务（CAIL 法律分析）的「定罪条文召回」显著提升。**

### 新增

- **`law_outline(doc)`**：列出某部法规的章节目录（先定位章节再在该章内检索）。
- **`law_option_check(options)`**：多选题的选项反向检查 —— 逐个选项检索语料，
  报 `hits` / `strongHits` / `bestMatch` / `provisions` / `note`；
  它只报事实、不做法律判断。
- **`law_search` / `law_lookup` 新增 `options` 参数**：多选题时传选项原文，
  返回里带上每个选项的语料命中情况（把选项检查挂到模型已经在用的工具上）。
- **句子级多项机制**（`lib/tools.js`）：
  - 检索预算由工具强制执行（`CN_LAW_TOOL_BUDGET`，默认 12 次/会话）；
  - 废止法规命中置顶告警；
  - 检索式按法律短语切分后重检（整句在 3 字滑窗检索里会塌掉）；
  - 法规名的宽松解析（括号归一化 + 字符覆盖 + 3 字滑窗排序，`lib/corpus.js`）；
  - 引用核验工具与工作台工具的既有行为保持不变。
- **网络护栏进插件自身作用域**（`index.js`）：拒绝 `web_fetch` / `web_search` /
  浏览器 / 连接器，以及 shell 里的联网命令（`Invoke-WebRequest` / `curl` / `wget` 等）——
  本地语料离线，案件事实不得外发。**evaluation 的 profile 不含 lawyer-assistant preset，
  此前从未受保护。**
- **技能文档**：`assets/cn-law-practice/references/structured-retrieval.md`（结构化检索：
  为什么关键词盲搜在法律上无效、定位→枚举→涵摄三步）、
  `retrieval-decision-discipline.md`（检索决策纪律）；4 份 SKILL.md 同步。
- **`lib/run-tests.mjs`**：随包分发的测试入口（`npm test` 在已安装副本上不再 MODULE_NOT_FOUND）。

### 实测（同一批 75 道法考多选题、同一模型、同一 8192 思考预算）

| 版本 | 全对 | 平均 F1 |
|---|---|---|
| 裸 LLM（无工具） | 28/75 | 0.807 |
| 本版（v26/v27，含上列机制） | 21/75 | 0.764 |

- 逐项纪律（1.3.0）把判定数从 1.15/题 提到 1.37/题，**判定精度固定在 ~0.58**，
  答案集合越判越散 —— 这是「机制化后正确率不升反降」的机制解释。
- 也检验过且**没有增益**：自洽性投票、GEPA 式反思进化、few-shot、kNN 示范、
  逐选项独立判定、本地+云端集成、xhigh 思考等级、单次 RAG。
- **实务任务（CAIL 2018 法律分析）**：skill 把「定罪条文召回」从
  0.764/0.771 提到 0.881/0.922（holdout p=0.0001；本地 20 题也复现，p=0.0156），
  超过「让裸模型多列法条」的对照（t=2.12）。**代价是多引支撑条文，引用精度/F1 下降。**
  在 **fresh 120 条**（CAIL 全量里从未用过的题）上再次复现：召回 0.729→0.825（t=2.76），
  全中 McNemar p=0.0266，F1 −0.140、精度 −0.189（同样的 trade-off）。

### 说明

- 以上评测在 NVIDIA RTX 2080 Ti 22 GB 上用 QEngine（sm_75 INT4）完成，另在云端
  qwen4-35b 端点（proudai-flash）上做了确定性复核（temperature=0）。
- 本地 profile `legal-eval` 当前指向 v21（测试用），云端 profile `legal-eval-cloud` 指向 v26。
- 没有做微调；没有改动模型权重。

## [1.4.0] — 2026-12-30（候选版）

### 新工具 `law_option_check`：选项反向检查

**要解决的问题**（75 道法考多选题，同一模型同一预算实测）：

- agent 判定「某选项不成立」时，**46% 的情况下旁边没有任何依据**；
- 逐选项分解：真阳性 134、**假阴性 58**（一个其实正确的选项被排除），
  真阳/假阴比 **2.31**，低于加了逐项纪律之前的 2.55 —— **判定变全了，判定精度没提升**。

**机制**：新工具对**每个选项**分别检索语料，报告语料里到底有什么：
`hits` / `strongHits`（强匹配 = 3 字滑窗命中率 ≥ 0.55）、`bestMatch`、
`provisions`（条文原文、所在法规、条号、效力状态）、
`note`（「语料里没有对应条文」不等于「该选项不成立」，但排除它必须另有依据）。

**两个实测发现**：
1. **整句不能当检索式** —— 语料按 3 字滑窗匹配、分母是整条检索式；工具先把选项切成
   法律短语，分别检索再合并。
2. 语料的字段名是 `doc_title` / `art_no`。

## [1.3.0] — 2026-12-30

### 逐项涵摄：从指令变成机制（**注意：端到端正确率没有提高**）

把「选择题/多选题要逐项涵摄、答案由逐项结论汇总」这条规则搬到三个真正会被读到的位置：
`assets/cn-law-corpus/SKILL.md` 新增一节；`lib/tools.js` 的 `law_search` / `law_lookup`
返回都带 `howToAnswer`；检索预算用尽的提示也这样写。

**实测结果（同一批 75 题）**：答对 26/75 → **20/75**；写了逐项结论的题 66 → **72**；
平均逐项结论 3.21 → **3.68**；McNemar p=0.21，方向为负。
**过程确实变好了，正确率没变（而且略降）。** 逐项涵摄把一个整体判断拆成四个局部判断，
而模型的局部判断不比整体判断更准，错误被确定化。

## [1.2.0] — 2026-12-30

三个机制改动，各自带测试（先失败后通过）：

- **检索预算由工具强制执行**（`CN_LAW_TOOL_BUDGET`，默认 12 次/会话）：一次会话内
  `law_search` / `law_outline` / `law_lookup` / `law_verify` 计数，预算用尽后返回
  「用已有条文作答」的提示。
- **废止法规命中置顶告警**：搜索结果来自已废止文档时，在结果顶部说明该怎么做
  （换法规、不要引用、不要沿用条号）。
- **多选题纪律**：每个选项单独给涵摄结论；最后核对时，答案集合里每个字母都要有
  自己的结论。
- **`npm test` 可在已安装副本上运行**（`lib/run-tests.mjs`）。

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
