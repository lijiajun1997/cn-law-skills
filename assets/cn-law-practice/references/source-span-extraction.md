> **等级**：甲（实务整合）
> **法域**：中国大陆法
> **核验要求**：条文号须经 `cn-law-corpus valid` 核验后方可作为已核验依据引用

# 来源区间抽取（每个字段绑定到原文的精确字符）

> 这份文件回答：**怎么证明「这个值是从材料原文里抽出来的」**。
> 只做定位与记录，不做法律判断；值对不对由律师看引文确认。

## 一、什么时候用

- 从合同 / 判决 / 函件里抽当事人、日期、管辖法、通知期限、条款原文等字段，
  且需要**逐字复核**；
- 证据整理（`cn-law-evidence`）里任何进入台账、时间轴、金额表的字段；
- 文书填充六态契约（`references/document-fill-slot-contract.md`）的 `extracted` 态。

## 二、命令

```bash
# 1) 初始化一个运行目录 + 字段表
python scripts/source_span/spans.py init <run> --fields fields.json

# 2) 加入源文件（保存原文字节 + 哈希；.docx 直接读，自动带 Word 编号）
python scripts/source_span/spans.py add-source <run> 合同.txt --id D1 --title "采购合同"

# 3) 记录字段
python scripts/source_span/spans.py record <run> --field governing_law --status found \
  --value "法律适用" --quote D1 "本合同适用中华人民共和国法律"
# 其他状态：
#   --status not-found --note "查了第1-12条，无仲裁条款"
#   --status ambiguous --quote D1 "..." --quote D1 "..." --note "两处候选"

# 4) 检查 + 导出
python scripts/source_span/spans.py check <run>    # 失败退出码 1
python scripts/source_span/spans.py export <run>   # 给上层流程用的 extraction@1
```

字段表 `fields.json` 形如：

```json
[
  {"name": "governing_law", "description": "合同适用的法律", "multiple": false},
  {"name": "payment_date", "description": "付款日期", "multiple": true}
]
```

## 三、check 什么时候失败

- 源文件在加入之后**被改过**（哈希不一致）；
- 记录区间的文本与该位置原文**不一致**；
- `found` 没有引文/区间；`ambiguous` 少于两处引文或没有 note；
- 归一化值（如 `2026-01-01` ← “1st January 2026”）**没有备注推导**；
- 有字段没有处理（既非 found 也非 not-found/ambiguous）。

**校验通过只证明「引文来自保存的源文件、位置对得上」，不证明选对了段落或结论正确。**

## 四、对 .docx 的特殊处理

直接读 `word/document.xml` 文本并**保留 Word 显示的条款编号**；会自动记录
`not_read`（脚注/尾注/文本框/隐藏文字等）与 `WARNING`：

- 有 `WARNING` 的文本读者在页面上看不到 —— 不能据此记为 `found`；
- 字体提示可能意味着「页面显示的字与文件里的字不同」—— 关键值需人工在 Word 里核对；
- 扫描 PDF 需自行 OCR（本套件不做 OCR），关键值对页面图像核对。

## 五、与其它能力的衔接

- 证据：抽取结果进入 `law_evidence` 的索引/台账时，附 `--quote` 的来源位置；
- 文书：`extracted` 字段必须逐字命中原文；`inferred` 字段写推导说明；
- 翻译/日期换算等归一化值必须写 `--note`；
- 本脚本只记录文件与引文，不认定真实性、不做法条适用判断。
