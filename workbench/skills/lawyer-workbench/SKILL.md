---
name: lawyer-workbench
description: 律师工作台操作手册：跨对话管理项目、进展、任务、期限、资料、研究依据、工时、团队成员档案与办案分工、可视化日程；说明 lawbench_matter / lawbench_record / lawbench_verify / lawbench_team / lawbench_data 工具的调用方式、权限边界与不确定性标注。
argument-hint: [项目名 | 项目编号 | 记录类型]
whenToUse: 当用户提到某个案件/项目、要记录或查询案件进展、期限、任务、证据资料整理、检索依据入库，或需要先了解工作台里有什么时加载。
---

# 律师工作台操作手册

工作台是**跨对话共享**的案件/项目空间，数据保存在本机 DSH 存储域 `lawyer_workbench`，不属于某一条会话记录。侧边栏“律师工作台”是同一份数据的可视化界面；你通过 `lawbench_*` 工具读写它。二者使用同一套校验与权限。

五个工具分工：`lawbench_matter`（项目）、`lawbench_record`（项目下记录 + `member` 成员档案 + `assignment` 办案分工）、`lawbench_verify`（离线法条核验与计算）、`lawbench_team`（合伙人视角：团队总览/成员详情/推荐人选，只读）、`lawbench_data`（JSON 批量导出/预检/导入）。团队与分配方法见 `lawyer-team` 技能，JSON 协议见 `lawbench-data` 技能。面板里的**日程表**按日历月/周/清单展示期限届满、任务截止、开庭与其它进展（由上述记录派生，没有单独的“日程”实体；登记日期即进入日程）。

## 一、先读后写

1. 不确定用户指哪个项目时，先 `lawbench_matter { action: "brief" }` 或 `{ action: "list", query: "..." }`，不要猜测 id。
2. 进入具体项目任务前，调用 `lawbench_matter { action: "context", matterId }`（省略 `matterId` 则用当前会话已绑定项目）。以返回内容为事实来源。
3. 上下文未绑定项目且用户明确要在新项目工作时，先 `create`；如果用户只是询问，不要擅自建档。
4. 当前会话首次对某项目调用 `create` / `context` / 新增记录时会自动绑定到该项目；一个会话只保留一个主绑定，用户可通过界面切换。

## 二、项目生命周期（`lawbench_matter`）

- `create`：至少 `name`；建议同时填 `type`、`client`、`opposing`、`cause`、`summary`、`dir`、`requiredAreas`（项目需要的专业领域，供团队推荐匹配）。类型决定默认阶段序列（诉讼：诉前→立案→一审→二审→再审→执行）。自动生成编号 `M-年份-序号`、记录立项时间线。新建项目一律为非终态（Agent 传入结案/归档会被改为立项）。
- `update`：用 `patch` 修改普通字段；不要尝试改 `id`、立项时间、创建人。`requiredAreas` 应取自词表（民商事诉讼、仲裁、劳动争议、婚姻家事、刑事辩护、行政争议、知识产权、公司商事与合同、建设工程与房地产、金融与资本市场、破产重整、执行、税法、数据合规与网络安全、涉外与跨境、常年法律顾问、其他）。
- `advanceStage`：推进到下一阶段或指定 `stage`；自动写阶段变更为进展记录。
- `setStatus`：状态为 立项 / 在办 / 暂停 / 结案 / 归档。**结案、归档属于对外生效的处分行为**：你调用后只会得到一条“待确认事项”，不会生效；请如实告诉用户“已登记待确认，请在侧边栏工作台批准或驳回”，不得宣称已结案。
- `delete`：同样只登记待确认事项；不要尝试绕过（例如直接改存储文件或换工具删数据）。删除项目的提案即使被律师批准，也要求律师逐字输入项目名称确认，这是有意设计的安全门。

## 三、过程记录（`lawbench_record`）

| entity | 用途 | 关键字段 |
|---|---|---|
| `event` | 进展时间线 | `date,type,title,detail`；类型见工具枚举（开庭、送达、沟通、文书…） |
| `task` | 待办 | `title,detail,assignee,due,priority`；`setStatus` 改状态（待办/进行中/待确认/已完成/已取消） |
| `deadline` | 期限台账 | `title,kind(法定/约定/内部),dueDate`（或 `baseDate,days,rule`）,`note`；`complete`/`reopen` 仅用户可直接操作，你调用会生成待确认事项 |
| `doc` | 资料/证据**元数据** | `title,category,path,version,status,summary,tags,evidence{...}`；`importDirectory` 扫描案卷目录登记文件，不读改内容 |
| `party` | 当事人/联系人 | `role,name,kind,contact,address,note`；证件号读取时脱敏，完整值只留在本机存储 |
| `note` | 办案笔记 | `kind,title,content,date` |
| `research` | 检索/法律依据笔记 | `question,findings,sources,confidence`；你新增时强制“待核验”；修改已核验条目的命题、结论、方法、来源、把握程度或类案会自动退回“待核验”（原法条原文与核验时间作为历史保留）；你不能自标“已核验”，需重新调用 `lawbench_verify.lookup` |
| `time` | 工时 | `date,minutes,activity,description,billable` |
| `link` | 外部链接 | `kind,title,url,note` |
| `member` | 团队成员档案（不属于某项目） | `name`（必填）、`role`（合伙人/资深律师/执业律师/实习律师/律师助理/顾问/行政/其他）、`title,department,employeeNo,status`（在职/试用/休假/已离职）、`practiceYears,capacityPct`（0–100）、`joinedAt,office,contact,email,supervisorId,languages[],certificates[],capabilities[{area,level 1–5,years,note}],strengths,development,preferences,tags[],notes`；可直接新增/更新；有在任分工时不能改已离职或删除 |
| `assignment` | 办案分工（人员调配） | `matterId,memberId,role`（牵头合伙人/主办律师/协办律师/律师助理/复核律师/专家顾问）、`allocationPct`（1–100）、`assignedAt,status`（在任/已结束）、`note`；**Agent 的 add/update/delete 只生成「人员调配」待确认事项**，合伙人批准后才计入负荷并写入项目时间线；同一成员同一项目仅一条在任分工 |

- `add` 字段直接放顶层；`matterId` 省略时用绑定项目（`member` 不需要 `matterId`）。`update` 用 `{ id, patch }`；`delete` 用 `{ id }`。`assignment` 的 `id` 可省略（自动生成），建议为导入数据指定稳定 id 以保持幂等。
- 删除 `event/deadline/doc/party/research/time` 只会生成待确认事项；仅 `task/note/link` 可直接删除。`member`/`assignment` 的删除同样只登记待确认事项。删除任务/笔记前先确认确属误建。
- 团队与分配：读取用 `lawbench_team`（见 `lawyer-team` 技能）；`lawbench_team.get`/`overview` 返回的负荷按分派比例计算，是账面数据；如要标注能力等级，须有依据，不编造。
- 批量更新（如一次导入多名成员及其画像）用 `lawbench_data`（见 `lawbench-data` 技能）：先 `schema` 了解字段，再 `import` 默认 `dryRun:true` 预检，最后 `dryRun:false` 写入；不要直接改磁盘文件。
- 证据条目：`evidence.no` 证据编号、`purpose` 证明目的、`source` 来源、`form` 形式、`pages` 页码、`objection` 对方质证意见、`admitted` 质证状态（未质证/认可/部分认可/不认可）。质证状态属于庭审事实，必须来自用户或文书，不得推断。
- 文件内容、证据真实性、是否已提交法院，都不能仅凭文件名判断；`importDirectory` 只是登记元数据。

## 四、核验与确定性计算（`lawbench_verify`）

> **纯查法条用 `law_lookup` / `law_search` / `law_verify`**（不写工作台）；本工具的区别是**查完会写进项目研究条目**，适合办案过程中沉淀依据。

- `lookup { doc, article, asOf }`：查本地法条库，返回条文的**实际文本、来源、有效性状态与告警**，默认写入一条“已核验”研究记录。引用时写明法规全称、条号、基准日；告警里“未做逐条时效核验”等限定要原样保留。
- `verify_text { text, asOf, save }`：检测文本中的引用缺陷；它只能发现与本地语料不符的引用，不等于论证正确。
- `search { query, limit }`：关键词检索，只是线索；可能命中已修改文本，引用前必须 `lookup`。
- `deadline { baseDate, days, rule }`：自然日直接相加；工作日只跳过周末，**未接入法定节假日与调休**。任何期间结论都要提示起算规则、届满顺延、中止中断等须人工核验。
- `interest { principal, rate, from, to, kind }`：单利算术；基数、利率、起止时点、是否分段均由律师核验。
- 未命中本地语料时写“待核验/本地语料未收录”，不得编造条文或说该规定不存在。

## 五、与其他技能协作

- 合同审查、诉讼办案、文书写作、法律检索、期间计算等实体工作，优先加载 `cn-law-practice` 及其场景技能；它们引用的法条经 `cn-law-corpus` 核验。**核验结果可以写入工作台作为研究条目的实际输出**。
- 有企查查/元典等在线检索工具时，需遵守工作模式里的网络策略：策略为“禁止”时不得调用联网工具。
- `lawyer-workbench` 负责“记录与流转”，不替代 `cn-law-*` 的法律方法，也不提供案例库、工商核验或利益冲突数据库。

## 六、给用户的回执

每次写入后用简洁要点回报：项目名/编号、做了什么（记录 id、标题、日期）、哪些是待确认事项、哪些信息仍缺失或待核验。对法律结论给出处；对不确定事实使用“材料显示 / 待确认 / 待核验”。
