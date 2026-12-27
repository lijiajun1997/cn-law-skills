---
name: lawbench-data
description: 律师工作台 JSON 数据协议：以 JSON 批量读取（export）与更新（import，默认预检 dryRun）项目、进展、期限、资料、依据、成员档案、能力画像与办案分工等业务数据；给出字段说明、示例、幂等 upsert 规则、调用者权限约束与脚本化流程（lawbench_data）。
argument-hint: [JSON 对象 | 实体类型]
whenToUse: 当需要一次性导入或更新多条工作台记录、批量维护成员档案与能力画像、把外部数据（CSV/Excel）导入工作台，或需要查工作台 JSON 字段格式时加载。
---

# 工作台 JSON 数据协议（`lawbench_data`）

工作台的业务数据都可以用标准 JSON 读取和更新：由 `lawbench_data` 工具完成，与面板操作走同一个服务、同一套字段校验与权限。**不要直接编辑磁盘上的存储文件**（忽略你的写入，还可能损坏记录）。

## 一、三个动作

| action | 作用 | 要点 |
|---|---|---|
| `schema` | 返回可导入实体的字段、类型、枚举、默认值、导入顺序与规则 | 可传 `entity:"member"` 只看一种 |
| `export` | 导出业务数据原始 JSON | 返回 `{schemaVersion, exportedAt, exportedBy, redacted, data:{matters:[…], members:[…], …}}`；可传 `entities:[…]`、`matterId` 限定范围；不含待确认事项、会话绑定、设置 |
| `import` | 接收同样形状的 `data`，新增或更新 | **`dryRun` 默认 `true`：只做字段预检、不写入**；确认无误再传 `dryRun:false` 写入 |

## 二、可用的数据表（`data` 的键）

`matters` 项目、`members` 团队成员档案、`assignments` 办案分工、`parties` 当事人、`events` 进展、`tasks` 任务、`deadlines` 期限、`docs` 资料/证据元数据、`notes` 笔记、`research` 检索依据、`time_entries` 工时、`links` 外部链接。
键也可以写单数实体名（`matter`/`member`/`assignment`/…）。不属于业务数据、不能通过本接口写入的：待确认事项 `proposals`、会话绑定 `bindings`、设置 `settings`。

## 三、记录规则（幂等 upsert）

1. 每条记录是一个 JSON 对象。**带 `id` 且已存在 → 字段级更新**：只比较并写入与现有值不同的字段；**不带 `id`，或 `id` 不存在 → 新增**。再次导入同一份数据不会重复创建。
2. 字段名、枚举与默认值见 `schema`（或 `lawbench_record` 的说明）。未知字段原样保留；不合法的字段会在 `errors` 中给出字段路径与原因。
3. `createdAt/updatedAt/createdBy/updatedBy/sessionId/actor` 等审计字段由服务写入，导入时忽略。
4. 处理顺序固定：member → matter → 从属记录 → assignment（被引用的人与项目先入库）。
5. 返回 `counts`（created/updated/pending/unchanged/failed；预检时为 wouldCreate/wouldUpdate/wouldPending）与逐条 `results`、`errors`。**失败条目不影响其他条目**；批量导入不等于事务，部分成功时按 `errors` 修正后重试即可（幂等）。
6. 预检覆盖字段校验与部分引用检查，最终以实际写入结果为准。

## 四、示例

把成员档案与能力画像批量写进工作台：

```json
{
  "data": {
    "members": [
      {
        "id": "u-2026-001",
        "name": "张明",
        "role": "资深律师",
        "title": "授薪合伙人助理",
        "department": "争议解决组",
        "status": "在职",
        "practiceYears": 8,
        "capacityPct": 90,
        "languages": ["普通话", "英语"],
        "capabilities": [
          { "area": "民商事诉讼", "level": 4, "years": 7, "note": "主办买卖合同、股权纠纷 20 余件" },
          { "area": "公司商事与合同", "level": 3, "years": 6, "note": "常年顾问合同审查" }
        ],
        "strengths": "庭审表达、证据组织",
        "development": "涉外仲裁经验待积累",
        "preferences": "希望参与复杂商事争议"
      }
    ]
  }
}
```

调用顺序：`lawbench_data {action:"import", data:{…}}`（默认预检）→ 查看 `counts.wouldCreate` / `errors` → `lawbench_data {action:"import", data:{…}, dryRun:false}` → 回报 `counts.created` 与生成的 `id`。更新已有记录只传要改的字段即可，例如：

```json
{ "data": { "matters": [ { "id": "m-abc123", "nextAction": "完成证据交换", "requiredAreas": ["民商事诉讼", "公司商事与合同"] } ] } }
```

为项目分配人员（作为 Agent 只会生成待确认事项）：

```json
{ "data": { "assignments": [ { "id": "a-20261227-01", "matterId": "m-abc123", "memberId": "u-2026-001", "role": "主办律师", "allocationPct": 40, "note": "合伙人会议决定" } ] } }
```

导出备份：`lawbench_data {action:"export"}`；只导出团队：`entities:["members","assignments"]`；只导出某项目：`{action:"export", matterId:"m-abc123"}`。

## 五、权限不会因为走 JSON 而放宽

导入者身份始终是发起调用的 Agent 或用户：

- **Agent 可直接写入**：新增/更新成员档案（含能力画像、产能、职级等；离职需先结束或移交在任分工）、新增/更新项目（新建一律为非终态；改为结案/归档仍转入待确认）、任务、进展、资料元数据、笔记、工时、链接、手工研究笔记、期限（除“已完成/已放弃”状态变更外）。
- **Agent 只能生成 `pending-confirmation` 待确认事项**：`assignments` 的新增/调整/移除（人员调配）、项目结案/归档、删除项目/成员/关键记录、把期限标为已完成/已放弃。它们**没有生效**，须提示律师在侧边栏“律师工作台”批准；不要反复提交绕过。
- **核验标记不可伪造**：新研究条目强制 `待核验`；Agent 导入时 `research.articles/report`、`doc.citations`、`deadline.verified` 被忽略或保持原值；修改已核验研究条目的实质内容会退回 `待核验`。已核验法条只能来自 `lawbench_verify.lookup`。
- 当事人证件号对 Agent 导出时脱敏；回写时带 `*` 的脱敏值不会覆盖原值。
- 用户可在面板中导出/导入（Host 接口 `data.export` / `data.import` 以 `user` 身份执行，导入需显式确认）。

## 六、脚本化建议

1. 外部数据（如 Excel 花名册）先由你读成 JSON，字段名对照 `schema` 映射，按 `members` → `assignments` 分两批导入；不要猜字段名。
2. 每次写入后看 `errors`：常见原因是不合法的枚举（字段说明会列出允许值）、缺少被引用的 `memberId/matterId`、同一成员在同一项目重复在任分工。
3. 需要回执时给出：哪张表、新增/更新/待确认/失败各多少条、生成的 id、仍需用户处理的事项。
4. 数据更新立即反映在面板快照与后续会话中（同一存储域 `lawyer_workbench`）。
