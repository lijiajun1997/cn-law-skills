# 分法域 AI 项目索引

> 定级口径见 `quality-grading.md`。★ 数为调研当时的 GitHub star 数，仅作热度参考，不作质量依据。
> 所有项目**未在本索引中分发**，仅给出地址与判断；使用前自行复核当前状态。

## 跨法域（优先看这四个）

| 项目 | ★ | 定级 | 覆盖 | 关键能力 | 许可 | 已知坑 |
|---|---|---|---|---|---|---|
| [worldwidelaw/legal-sources](https://github.com/worldwidelaw/legal-sources) | 499 | 甲 | **237 法域 / 2,340 个采集脚本** | 统一 schema、每源含许可与访问方式标注、公开检索 API（16M+ 文档）、受挫源保留待社区修 | AGPL-3.0（提供商业授权） | 2,280 条清单中 **1,320 条 blocked**（验证码/IP/需浏览器），有效覆盖远低于标题数字；849MB |
| [lawve-ai/awesome-legal-skills](https://github.com/lawve-ai/awesome-legal-skills) | 1049 | 甲 | 英 379 / 法 35 / 芬 24 / 意 4 / 波 3 / 葡 2 / 西 2 | 直接 vendor SKILL.md 本体；含 Anthropic 官方系列 + 国际刑法 13 个核验优先 Skill | 列表级 CC BY-NC-ND | 零中国法；部分条目需付费；仅人工审阅 |
| [lexifina/global-law](https://github.com/lexifina/global-law) | 2583 | 甲 | 全球 | 全球法做成 git 历史，可查任意日期；免费 MCP + 免 key REST | 逐源条款 | 重克隆；部分类目覆盖不全 |
| [ykarapazar/fontes](https://github.com/ykarapazar/fontes) | 44 | 甲 | **130 法域** | 实时搜判决与立法 | Apache-2.0 | Beta |
| [jonashertner/opencaselaw](https://github.com/jonashertner/opencaselaw) | 91 | 甲 | 瑞士 | 100 万+ 判决（1875至今）、2.4 万法律、1000 万条引用图、45 个 MCP 工具 | **CC0 数据 + MIT 代码** | 仅瑞士 |

## 美国

| 项目 | ★ | 定级 | 关键能力 | 许可 | 已知坑 |
|---|---|---|---|---|---|
| [freelawproject/courtlistener](https://github.com/freelawproject/courtlistener) | 1100 | 甲 | 美国判决全文档案 + 自由 REST API；配套 `eyecite` 做引证核验 | 自有许可 | 覆盖以联邦与部分州为主 |
| [Mahender22/legal-mcp](https://github.com/Mahender22/legal-mcp) | 70 | 乙 | 综合 MCP：判例、引证、执业管理、立案 | MIT | 停更 6 个月 |
| [agentic-ops/legal-mcp](https://github.com/agentic-ops/legal-mcp) | 43 | 乙 | 27 工具 + 8 prompt；CourtListener/PACER 可选接入 | **AGPL-3.0** | 自带语料仅 4 个玩具案例 + 2 条法条；诚实标注"只验格式不验案例存在" |
| [JamesANZ/us-legal-mcp](https://github.com/JamesANZ/us-legal-mcp) | 40 | 乙 | 美国联邦 + 州立法 | MIT | — |
| [lawdroidAI/legal-aid-plugin](https://github.com/lawdroidAI/legal-aid-plugin) | 28 | 乙 | 法律援助机构工作流 15 Skill，引用 ABA 伦理规则与 LSC 资助规则 | Apache-2.0 | 停更 6 个月；部分导流至付费服务 |
| [codearranger/claude-legal](https://github.com/codearranger/claude-legal) | 27 | 乙 | 美国各州 + 联邦诉讼文书插件 | 无声明 | — |
| [VeraSuperHub/vera-eb-suite](https://github.com/VeraSuperHub/vera-eb-suite) | 275 | 乙 | EB-1/EB-2 移民申请证据链 | GPL-3.0 | 停更 7 个月；内置 Google Scholar 抓取器 |

## 英国 / 爱尔兰

| 项目 | ★ | 定级 | 关键能力 | 许可 | 已知坑 |
|---|---|---|---|---|---|
| [paulieb89/uk-legal-mcp](https://github.com/paulieb89/uk-legal-mcp) | 22 | 甲 | 判例、立法、Hansard、议案、委员会、HMRC、OSCOLA | MIT | — |
| [i-dot-ai/lex](https://github.com/i-dot-ai/lex) | 86 | 乙 | 英国 i.AI Acts/SIs + 修订历史 | MIT | main 分支停在 2026-04-01；**案例层因 TNA 许可未开**，"840万文档"目前仅立法 |
| [georgejeffers/uk-case-law-mcp-server](https://github.com/georgejeffers/uk-case-law-mcp-server) | 27 | 乙 | National Archives Find Case Law，免 Key | 自定义 | — |
| [davendra/uk-legal-skills](https://github.com/davendra/uk-legal-skills) | 8 | 丙 | 英格兰-威尔士 Skill 集 | 自定义 | 体量小 |
| [davendra/uk-legal-mcp](https://github.com/davendra/uk-legal-mcp) | — | 丙 | — | — | — |

## 欧盟 / 德国 / 法国 / 意大利 / 芬兰 / 波兰 / 瑞士

| 项目 | ★ | 定级 | 法域 | 关键能力 | 许可 | 已知坑 |
|---|---|---|---|---|---|---|
| [borghei/AI-Skills-German-Law](https://github.com/borghei/AI-Skills-German-Law) | 78 | **甲** | 德国 + EU | **66 插件 / 345 Skill / 198 subagent**；每条法条链到 gesetze-im-internet.de；带引用核验日志与评测脚本 | Apache-2.0 OR MIT | 自评仅 9/25 新插件全核验；多数 skill 主体仍是模型知识，真价值在法条链接 |
| [akunikkola/claude-for-legal-finland](https://github.com/akunikkola/claude-for-legal-finland) | 127 | **甲** | 芬兰 + EU | 24 插件 / 81 Skill / 6 agent；Finlex + KKO/KHO；**每月自动核验法条现行性** | MIT | 依赖第三方 oik.ai（需账号）；仅芬兰语 |
| [Klotzkette/claude-fuer-deutsches-recht](https://github.com/Klotzkette/claude-fuer-deutsches-recht) | 2079 | 乙 | 德国 | 劳动/公司/破产/数据保护等实验性 Skill 集 | Apache-2.0 | 自标"实验性" |
| [librejustice/librejustice](https://github.com/librejustice/librejustice) | 43 | 甲 | 法/瑞/欧 | 欧洲判例与法条自由检索引擎 | Apache-2.0 | — |
| [LexCraft-IT/mcp-legal-it](https://github.com/LexCraft-IT/mcp-legal-it) | 37 | 甲 | 意大利 | MCP + Claude 插件，意大利法与判例、GDPR、计算器 | MPL-2.0 | — |
| [jamarpl21/prawo-pl-eli](https://github.com/jamarpl21/prawo-pl-eli) | 26 | 甲 | 波兰 + EU | 8 个 Skill，**只用官方 API，拒绝未来生效条文** | MIT | — |
| [michaleiatrak-star/Lex-Machina](https://github.com/michaleiatrak-star/Lex-Machina) | 368 | 甲 | 波兰 | 法律分析 + 文书准备 + 法规核验，fail-closed 闸门 | GPL-3.0 | **稳定版 2026-12-01 已撤回** |
| [apiotrowski-afk/commercial-legal-pl](https://github.com/apiotrowski-afk/commercial-legal-pl) | 207 | 乙 | 波兰 | B2B 合同波兰法审查与起草 | Apache-2.0 | — |
| [waldo-van-der-code/deutsches-recht-mit-claude](https://github.com/waldo-van-der-code/deutsches-recht-mit-claude) | 47 | 乙 | 德国 | DSGVO 合规审计，接 rechtsinformationen.bund.de MCP | MIT | — |
| [FutureRootsDE/legal-audit-de](https://github.com/FutureRootsDE/legal-audit-de) | 38 | 乙 | 德国/EU | 合规审计（DSGVO/TDDDG/UWG/AI Act） | 自定义 | 自称非法律意见 |
| [mlobo2012/Germany-SMB-Legal-Plugin](https://github.com/mlobo2012/Germany-SMB-Legal-Plugin) | 7 | 丙 | 德国 | 12 执业领域 + 16 计算器 | 自定义 | 体量小 |
| [bsab/france-mcp-servers](https://github.com/bsab/france-mcp-servers) | 33 | 丙 | 法国 | **是目录不是服务器**，评分列为空 | MIT | 名不副实 |

## 日本 / 韩国

| 项目 | ★ | 定级 | 法域 | 关键能力 | 许可 | 已知坑 |
|---|---|---|---|---|---|---|
| [chrisryugj/korean-law-mcp](https://github.com/chrisryugj/korean-law-mcp) | **3072** | **甲** | 韩国 | 法制处 42 个 API 归并为 10 个工具，判例 23 个领域，**带引用核验** | MIT | — |
| [kentaroajisaka/tax-law-mcp](https://github.com/kentaroajisaka/tax-law-mcp) | 99 | 甲 | 日本 | e-Gov API + 国税厅通达 | MIT | — |
| [kimlawtech/korean-privacy-terms](https://github.com/kimlawtech/korean-privacy-terms) | 668 | 乙 | 韩国 | 按法条自动生成隐私政策 | Apache-2.0 | — |
| [kentaroajisaka/labor-law-mcp](https://github.com/kentaroajisaka/labor-law-mcp) | 67 | 乙 | 日本 | 劳动法 + 社会保险（厚劳省通达） | MIT | — |
| [scvcoder/korean-law-alio-mcp](https://github.com/scvcoder/korean-law-alio-mcp) | 27 | 乙 | 韩国 | 法令制处 87 + ALIO 23 = 110 工具 | MIT | 是 fork |

## 其他法域

| 项目 | ★ | 定级 | 法域 | 说明 | 许可 |
|---|---|---|---|---|---|
| [mazulo/leis-mcp](https://github.com/mazulo/leis-mcp) | 92 | 甲 | 巴西 | 120 万条规范精确原文 + 官方来源链接 + 废止提示 | MIT |
| [pdmtt/brlaw_mcp_server](https://github.com/pdmtt/brlaw_mcp_server) | 41 | 乙 | 巴西 | 官方来源研究 MCP | MIT |
| [AlissonSantos1/brasil-legal-skills](https://github.com/AlissonSantos1/brasil-legal-skills) | 32 | 丙 | 巴西 | 税务/劳动插件 | MIT | **硬编码 2026 年税表，无更新路径** |
| [ZekaiSuni/claude-for-legal-turkish](https://github.com/ZekaiSuni/claude-for-legal-turkish) | 122 | 乙 | 土耳其 + EU | 11 插件 / 127 Skill，含本地 İİK/VUK/K.K. 体系 | Apache-2.0 | **仓库内混装 4 个未适配的美/英目录**，仍可安装；需本地克隆安装 |
| [kaashyyn/kz-legal-skills](https://github.com/kaashyyn/kz-legal-skills) | 14 | 乙 | 哈萨克斯坦 | 23 部法典，来自 adilet | MIT |
| [mhfed/vn-law-check](https://github.com/mhfed/vn-law-check) | 58 | 乙 | 越南 | 越南法网站合规审计 | MIT |
| [Alhwyn/canlii-mcp](https://github.com/Alhwyn/canlii-mcp) | 29 | 丙 | 加拿大 | CanLII | MIT |
| [ilhamfp/pasal](https://github.com/ilhamfp/pasal) | 295 | 乙 | 印尼 | MCP + REST + Web | AGPL-3.0 |
| [ishwarjha/legalant](https://github.com/ishwarjha/legalant) | 6 | 丙 | 印度 | 18-agent 法律系统插件 | MIT |
| [lawglance/lawglance](https://github.com/lawglance/lawglance) | 344 | 乙 | 印度 | Streamlit + LangGraph + ChromaDB，**自评诚实**（n=18、Recall@10 94.4%） | Apache-2.0 | 语料仅 ~1k chunks；无 .env.example |
| [lawdroidAI/legal-aid-plugin](https://github.com/lawdroidAI/legal-aid-plugin) | 28 | 乙 | 美国 | 法律援助工作流 | Apache-2.0 |
| [protomated/legal-context-ce](https://github.com/protomated/legal-context-ce) | 32 | 乙 | 通用 | Clio 文档管理 MCP 桥 | MPL-2.0 |

## 国际刑事法庭（由 lawve 目录收录，作者 Jeanne Sulzer）

13 个"核验优先"型 Skill，覆盖 ICC / ICTY / ICTR / IRMCT / ECCC / SCSL / STL / JEP / 科索沃 / 纽伦堡 / 东京。
特点是把**核验**放在第一位（案号、判决书原文、文件出处），适合需要可复核引用的场景。

## 台湾 / 港澳（跨海法域）

| 项目 | ★ | 定级 | 说明 |
|---|---|---|---|
| [aa0101181514/tw-legal-rag](https://github.com/aa0101181514/tw-legal-rag) | 404 | 乙 | 台湾法 MCP + CLI：2,294 万笔裁判书、44511 条法条、110194 条行政规则、宪法法庭 873 释字；引用打包与校验 |
| [lawchat-oss/taiwan-legal-plugin](https://github.com/lawchat-oss/taiwan-legal-plugin) | 43 | 甲 | Claude 插件 + 5 Skill，查司法院裁判书 / 全国法规库 / 宪法法庭 / 最高法院判解 / 行政函释 |

> 港澳台与大陆法分属不同法域，**不得混用**。大陆法问题请走 `cn-law-corpus`。
