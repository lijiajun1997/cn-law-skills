# NOTICE —— 数据来源与权利状态

## 本包包含什么

- **代码**：`index.js`、`assets/*/scripts/**` —— MIT License（见 `LICENSE`）。
- **数据**：`assets/cn-law-corpus/data/seed/` 下随包分发一份法条语料
  （2,220 部法规 / 75,444 条条文，55.7 MB）。
- **文档**：`assets/*/SKILL.md`、`assets/*/references/**` —— 本包原创撰写。

## 数据的权利状态

### 法条正文：公开领域

《中华人民共和国著作权法》第五条第（一）项：

> 本法不适用于下列客体：
> （一）法律、法规，国家机关的决议、决定、命令和其他具有法律、行政法规、
> 国家机关性质的文件，以及为上述文件所作的官方正式译文；

因此法律法规、司法解释、行政法规、部门规章等官方文件的**正文**
不适用著作权，属公开领域，可自由复制与再分发。

### 随包语料的两个来源

| 文件 | 来源 | 许可 |
|---|---|---|
| `assets/cn-law-corpus/data/seed/thuboran_laws.db` | `THUboran/china-law-mcp` | MIT (c) 2026 thu-lawyer |
| `assets/cn-law-corpus/data/seed/whthomas_md/` | `whthomas/china-laws` | MIT (c) 2026 whthomas |

两个仓库的 LICENSE 均为标准 MIT 全文，无「数据除外」条款；
其许可声明随数据文件保留在本包内。

### robots.txt 与再分发是两件事

`flk.npc.gov.cn/robots.txt` 写有「禁止使用任何自动化工具、脚本、爬虫程序
采集或复制网站数据」且 `Disallow: /`。

**本包因此不对该站点做任何自动化访问。** 但 robots.txt 规范的是*访问方式*，
不构成对已处于公开领域之文本的再分发限制。随包数据取自公开镜像
（镜像站允许仓库内容访问），再分发时保留上游许可声明。

每个数据源的 robots 策略、获取方式与覆盖范围见
`assets/cn-law-corpus/sources/registry.json`。

## 第三方源码与方法（v1.7.0 新增）

以下内容按各自许可使用，版权归原权利人；本包只做了移植（标准库实现）与文案适配。

| 本包文件 | 来源 | 许可 | 说明 |
|---|---|---|---|
| `assets/cn-law-practice/scripts/docx_comments.py` | OpenLawKit（Copyright 2026 OpenLawKit contributors）的合同批注技能脚本 | Apache-2.0 | 改为标准库实现（zipfile + xml.etree）；批注作者名改为 cn-law-High/Medium/Low |
| `assets/cn-law-practice/scripts/apply_docx_template.py`、`compare_docx_template_parity.py`、`audit_docx_structure.py`、`audit_text.py` | legal-document-format-skill（Copyright 2026 legal-document-format-skill contributors） | MIT | 原样移植，命令行与输出格式未改 |
| `assets/cn-law-practice/data/redaction_rules.json`、`scripts/docx_redact.py` | legal-doc-redactor（Copyright 2026 PENG Yushi）的规则思路 | MIT | 规则集改写为纯文本 JSON；脚本改为标准库实现 |
| `assets/cn-law-practice/references/patent-practice.md`、`skills/cn-law-patent/SKILL.md` | patent-disclosure-skill（Copyright 2026 handsomestWei）的方法整理 | MIT | 仅方法整理，未引入其工具与示例 |
| `assets/cn-law-practice/scripts/source_span/spans.py`、`docx_text.py` | legal-extraction-skill（Copyright 2026 Kevan Wee and contributors） | MIT | 原样移植（标准库）；命令行与检查逻辑未改 |
| `assets/cn-law-practice/scripts/interest/`（calculate / calculator / exports / verify / update_lpr + data/lpr.json + examples） | legal-interest-calculator-skill（Copyright 2026 kkaann7744） | MIT | 原样移植（标准库）；LPR 快照截至 2026-10-02 |

## 本包不包含什么

- 任何针对国家法律法规数据库的爬虫
- 任何商业数据库（北大法宝 / 威科先行 / 元典 / CourtListener 等）的
  客户端代码或语料
- 任何第三方仓库的源码副本（仅保留其数据文件与许可声明）

## 商标与品牌

本包不使用任何第三方商标。`cn-law-skills` 为本项目自有名称。

## 商业数据库凭证

本包不包含、不要求、不存储任何 API Key 或订阅凭证。
