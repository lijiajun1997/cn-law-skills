> **等级**：甲（实务整合）
> **法域**：中国大陆法
> **核验要求**：条文号须经 `cn-law-corpus valid` 核验后方可作为已核验依据引用

# Word 原生批注交付（只加批注、不改正文）

> 这份文件回答：审查结论**怎么变成一份可交付的 `.docx` 批注稿**。
> 审查结论本身在 `skills/cn-law-contract/SKILL.md` 与 `references/contract-review-workflow.md` 定；
> 本文件只管把已定的结论写成 Word 批注，并校验正文零改动。

## 一、什么时候用

- 用户要「**只加批注**审查」「批注版合同」「红线稿」「comment-only review」；
- 已有问题清单（findings），要交付 Word 批注；
- 对方发来批注稿，要核对「正文有没有被悄悄改过」。

**不做**：不改正文、不给法律结论、不接受修订建议 —— 采纳与否由用户决定。

## 二、findings.json 形状

```json
{
  "language": "zh-CN",
  "findings": [
    {
      "finding_id": "F-001",
      "paragraph_text": "正文段落全文（必须与 Word 里该段落逐字一致）",
      "anchor_text": "该段落里最短、唯一、能说明问题的锚点文字",
      "paragraph_occurrence": 1,
      "anchor_occurrence": 1,
      "risk": "High",
      "issue_type": "问题类型",
      "risk_reason": "风险原因",
      "revision_suggestion": "修订建议（给完整改法，不要只写『建议修改』）"
    }
  ]
}
```

字段规则：

| 字段 | 要求 |
|---|---|
| `finding_id` | 唯一；本文件内不重复 |
| `paragraph_text` | **与正文段落逐字一致**（全角半角都不能差）；同名段落用 `paragraph_occurrence` 指定第几处 |
| `anchor_text` | 段落内**最短唯一**的锚点；多处出现时用 `anchor_occurrence` 指定第几处 |
| `risk` | `High` / `Medium` / `Low`（写进批注作者，不用颜色或 emoji） |
| `issue_type` / `risk_reason` / `revision_suggestion` | 非空；批注正文按 `【问题类型】/【风险原因】/【修订建议】` 三行输出（英文环境为 `[Issue Type]` 等） |

## 三、命令

```bash
# 1) 加批注（正文不动）
python scripts/docx_comments.py add 合同.docx findings.json -o 合同_批注稿.docx

# 2) 校验（正文段落文本一致、哈希一致、每条批注结构化文本与作者正确、
#    start/end/reference 各一、锚定文本等于请求的锚点、comments.xml 与关系与 content-type 存在）
python scripts/docx_comments.py verify 合同.docx 合同_批注稿.docx findings.json --report verification.json
```

`verify` 退出码 `0` 才算通过；`2` = 锚点不安全或输入不可用（会说明原因）。

## 四、批不了的位置（直接报错，不猜）

脚本刻意**拒绝**以下锚点，遇到就改定位或说明原因，不要硬凑：

- 合并 / 嵌套表格；页眉页脚、文本框；域、修订容器（Track Changes）；
- 一条段落里含字段、绘图、换行等非文本 run 的锚点；
- 同一段落内互相重叠的锚点；
- 锚点不唯一且未指定 `anchor_occurrence`。

## 五、交付纪律

- 先 `verify` 全部通过，再人工目视打开一次（批注是否锚在人话上）。
- 交付包：批注稿 + findings.json + verification.json + 一句「哪些位置没能批注」。
- **结构校验通过 ≠ 法律分析正确**；批注结论仍须律师复核。
- 与排版检查分工：批注稿排版另有 `scripts/doc_format_checks.py`；本脚本只保证正文文本与批注锚点。
- 对外发送前需要脱敏时，先 `scripts/docx_redact.py`（见 `references/redaction.md`）。
