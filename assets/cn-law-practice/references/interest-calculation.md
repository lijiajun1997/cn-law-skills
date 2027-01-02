> **等级**：甲（实务整合）
> **法域**：中国大陆法
> **核验要求**：条文号须经 `cn-law-corpus valid` 核验后方可作为已核验依据引用

# 利息计算（分段 / LPR / 还本 / 加倍部分）

> 这份文件回答：**复杂计息怎么算准、怎么复核**。
> 简单的单利估算用 `law_calc(action="interest")`；分段、LPR 变动、还款冲本金、
> 排除期间、迟延履行加倍部分用本脚本。

## 一、什么时候用

- 一般债务利息有 **LPR 浮动 / 多段利率 / 部分还本 / 排除期间**；
- 执行阶段的**迟延履行加倍部分**（与一般债务利息分别计算）；
- 需要产出可交付计算表（Word / Excel / HTML）并复核。

**边界**：本脚本只做单利与已确认参数的算术；不判断计息请求、清偿顺序、
保护上限、起止节点；复利、按整月结息、银行重定价不适用。

## 二、命令

```bash
# 预检（只校验参数，不出金额、不写文件）
python scripts/interest/scripts/calculate.py --input plan.json --check-only

# 计算 + 导出 + 独立按日重算 + 产物校验
python scripts/interest/scripts/calculate.py --input plan.json --output-dir outputs/run-01

# 复核已导出的计算包
python scripts/interest/scripts/verify.py --bundle outputs/run-01
```

`plan.json` 要点（完整字段见 `scripts/interest/scripts/calculator.py` 的校验逻辑）：

- 根对象：`schema_version:"1.0"`、`title`、`currency`、`rounding`（`total`/`segment`）、
  `general`（一般债务利息项数组）、`delay`（加倍部分数组，可空）、
  `analysis:{"status":"ready","unresolved":[],"rules":[],"assumptions":[]}`。
  `status` 不是 `ready` 或 `unresolved` 非空 → 拒绝计算（不给确定金额）。
- 每个计息项：`id`、`principal`（>0）、`start`/`end`、`day_count`
  （`both`/`exclude_start`/`exclude_end`/`exclude_both`）、`source`（来源位置），
  以及 `rate`（一般债务必须有；加倍部分不能有，按 **0.0175%/日** 计）。
- 可选 `repayments`（还本）与 `exclude_periods`（排除期间）；
  还本存在时须写 `repayment_effective`（`same_day`/`next_day`）。
- 利率对象三种：`fixed`（年/月/日利率）、`schedule`（固定节点）、
  `lpr`（`policy:"floating"` 或 `"fixed"` + `anchor_date`，`term:"one_year"`/`"five_year"`）。
- 金额与利率一律用**十进制字符串**（不要 JSON 浮点、百分号、千位分隔符）。

## 三、输出与校验

输出目录含 `source-plan.json`、`interest-result.json`、`manifest.json`、
`verification.json`，以及请求的 `interest-report.html/.docx/.xlsx`；
用到 LPR 时另存 `lpr-snapshot.json`。`verify.py` 会按日独立重算并核对导出文件。

LPR 快照数据在 `scripts/interest/data/lpr.json`（截至 2026-10-02）；
**动态 LPR 的截止日不得晚于快照的 `verified_through`**。要更新时：
`python scripts/interest/scripts/update_lpr.py --through YYYY-MM-DD`（需联网，更新的前提是公开数据源可达）。

## 四、参数从哪里来（律师的活）

- 本金 / 起止日 / 利率 / 品种 / 还本 / 排除期间，必须逐项来自合同、生效文书或付款记录；
- 来源写到材料位置（文件名 + 页码 / 条款）；
- 材料冲突或关键缺项 → 不猜，写入 `unresolved` 或问用户；
- `analysis.rules` / `assumptions` 写清口径与假设。

## 五、条号依据（须核验）

- 迟延履行加倍部分：`《最高人民法院关于执行程序中计算迟延履行期间的债务利息适用法律若干问题的解释》`
  ——先 `law_lookup` 核验现行文本再引用（本地语料有该解释）。
- 民间借贷利率上限：`《最高人民法院关于审理民间借贷案件适用法律若干问题的规定》`——先核验。
- 不要把「LPR×4」当成所有案件的通用利率或上限；适用范围与时间效力另行核对。
