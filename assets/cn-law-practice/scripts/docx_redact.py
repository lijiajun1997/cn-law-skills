#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""docx_redact.py — 法律文书脱敏 / 还原（纯标准库，离线）。

能力来源：开放实现 legal-doc-redactor（MIT）的脱敏规则集与「一致替换 / 可还原」
思路，改为本套件要求的纯标准库实现（zipfile + xml.etree.ElementTree）。

子命令
------
  redact  <input> -o <output.docx|.txt|.md> --map <map.json> [--rules rules.json]
  restore <input> -o <output> --map <map.json>
  rules   [--rules rules.json]        列出规则（id / 名称 / 优先级）

约定
----
- 默认规则在 `data/redaction_rules.json`（13 类：邮箱、身份证、公司名、日期、
  金额、人名、统一社会信用代码、组织机构代码、专利申请号、文件编号、电话、
  项目名、地址）。
- **同一原文始终映射到同一个占位符**（跨段落、跨页眉页脚一致），
  映射写入 `--map`，可用 `restore` 精确还原。
- 处理范围：正文段落、表格内段落、页眉页脚、脚注尾注的 `<w:t>` 文本；
  不改样式、不动图片。
- 退出码：0 成功 / 2 输入不可用或参数错误。

用法
----
  python scripts/docx_redact.py redact 合同.docx -o 合同_脱敏.docx --map 映射.json
  python scripts/docx_redact.py restore 合同_脱敏.docx -o 合同_还原.docx --map 映射.json
"""
from __future__ import annotations

import argparse
import io
import json
import os
import re
import sys
import tempfile
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
XML_NS = "http://www.w3.org/XML/1998/namespace"
HERE = Path(__file__).resolve().parent
DEFAULT_RULES = HERE.parent / "data" / "redaction_rules.json"
DOCX_TEXT_PARTS = ("word/document.xml", "word/footnotes.xml", "word/endnotes.xml")


def _qn(local):
    return "{%s}%s" % (W_NS, local)


class RedactError(ValueError):
    pass


def _register_prefixes(payload: bytes) -> None:
    try:
        for _event, (prefix, uri) in ET.iterparse(io.BytesIO(payload), events=("start-ns",)):
            if prefix and uri:
                try:
                    ET.register_namespace(prefix, uri)
                except ValueError:
                    pass
    except ET.ParseError:
        pass


def _parse(payload, label):
    try:
        return ET.fromstring(payload)
    except ET.ParseError as exc:
        raise RedactError("invalid XML in %s: %s" % (label, exc)) from exc


def _serialise(root):
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def load_rules(path=None):
    p = Path(path) if path else DEFAULT_RULES
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise RedactError("cannot read rules JSON: %s" % exc) from exc
    rules = [r for r in data.get("rules", []) if r.get("enabled", True)]
    rules.sort(key=lambda r: -int(r.get("priority", 5)))
    compiled = []
    for r in rules:
        for pattern in r.get("patterns", []):
            try:
                compiled.append({
                    "rule": r,
                    "regex": re.compile(pattern),
                })
            except re.error as exc:
                raise RedactError("bad regex in rule %s: %s" % (r.get("id"), exc)) from exc
    return rules, compiled


def _replacement(template, rule, index):
    value = template.replace("${index}", str(index)).replace(
        "${category}", str(rule.get("category", "")))
    return value


def redact_text(text, compiled, counters, mappings):
    """Redact one string. Returns the new string; updates counters/mappings."""
    out = text
    for item in compiled:
        rule = item["rule"]
        regex = item["regex"]
        replacement_template = rule.get("replacement", "【脱敏${index}】")
        capture = bool(rule.get("useCaptureGroup", False))

        def replace_one(match):
            has_group = bool(capture and match.lastindex and match.lastindex >= 1)
            matched = match.group(1) if has_group else match.group(0)
            key = (rule["id"], matched)
            existing = mappings.get(key)
            if existing:
                value = existing
            else:
                counters[rule["id"]] = counters.get(rule["id"], 0) + 1
                value = _replacement(replacement_template, rule, counters[rule["id"]])
                mappings[key] = value
            if has_group:
                whole = match.group(0)
                begin = match.start(1) - match.start(0)
                end = match.end(1) - match.start(0)
                return whole[:begin] + value + whole[end:]
            return value

        out = regex.sub(replace_one, out)
    return out


def _paragraph_text_nodes(paragraph):
    return list(paragraph.iter(_qn("t")))


def _paragraph_text(paragraph):
    return "".join(t.text or "" for t in _paragraph_text_nodes(paragraph))


def _set_paragraph_text(paragraph, new_text, nodes):
    lengths = [len(t.text or "") for t in nodes]
    cursor = 0
    for i, node in enumerate(nodes):
        if i == len(nodes) - 1:
            chunk = new_text[cursor:]
        else:
            chunk = new_text[cursor:cursor + lengths[i]]
            cursor += lengths[i]
        node.text = chunk
        if chunk[:1].isspace() or chunk[-1:].isspace():
            node.set("{%s}space" % XML_NS, "preserve")


def _process_root(root, compiled, counters, mappings, restore_map=None):
    changed = 0
    paragraphs = list(root.iter(_qn("p")))
    for paragraph in paragraphs:
        nodes = _paragraph_text_nodes(paragraph)
        if not nodes:
            continue
        text = "".join(t.text or "" for t in nodes)
        if not text:
            continue
        if restore_map is not None:
            new_text = text
            for key in sorted(restore_map, key=len, reverse=True):
                if key in new_text:
                    new_text = new_text.replace(key, restore_map[key])
        else:
            new_text = redact_text(text, compiled, counters, mappings)
        if new_text != text:
            _set_paragraph_text(paragraph, new_text, nodes)
            changed += 1
    return changed


def _write_package(input_path, output_path, replacements):
    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(input_path, "r") as source:
        infos = source.infolist()
        names = {i.filename for i in infos}
        payloads = {i.filename: source.read(i.filename) for i in infos}
    payloads.update(replacements)
    fd, tmp_name = tempfile.mkstemp(prefix=".%s." % output_path.name, suffix=".tmp",
                                     dir=str(output_path.parent))
    os.close(fd)
    tmp = Path(tmp_name)
    try:
        with zipfile.ZipFile(tmp, "w") as target:
            for info in infos:
                target.writestr(info, payloads[info.filename])
            for name in replacements:
                if name in names:
                    continue
                new_info = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
                new_info.compress_type = zipfile.ZIP_DEFLATED
                target.writestr(new_info, payloads[name])
        os.replace(tmp, output_path)
    finally:
        if tmp.exists():
            tmp.unlink()


def _text_parts(package):
    names = []
    for name in package.namelist():
        low = name.lower()
        if name in DOCX_TEXT_PARTS:
            names.append(name)
        elif low.startswith("word/header") and low.endswith(".xml"):
            names.append(name)
        elif low.startswith("word/footer") and low.endswith(".xml"):
            names.append(name)
    return names


def redact_docx(input_path, output_path, rules_path, map_path):
    rules, compiled = load_rules(rules_path)
    counters = {}
    mappings = {}
    replacements = {}
    with zipfile.ZipFile(input_path, "r") as package:
        names = package.namelist()
        for name in _text_parts(package):
            payload = package.read(name)
            _register_prefixes(payload)
            root = _parse(payload, name)
            changed = _process_root(root, compiled, counters, mappings)
            if changed:
                replacements[name] = _serialise(root)
        if not replacements:
            replacements = {}
    _write_package(input_path, output_path, replacements)
    items = [{"replacement": v, "original": k[1], "rule": k[0]} for k, v in mappings.items()]
    Path(map_path).parent.mkdir(parents=True, exist_ok=True)
    Path(map_path).write_text(
        json.dumps({"version": 1, "items": items}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8")
    return {"status": "ok", "input": str(input_path), "output": str(output_path),
            "changed_parts": len(replacements), "rules_fired": len(items),
            "items": items}


def redact_plain(input_path, output_path, rules_path, map_path):
    rules, compiled = load_rules(rules_path)
    counters = {}
    mappings = {}
    text = Path(input_path).read_text(encoding="utf-8")
    out = redact_text(text, compiled, counters, mappings)
    Path(output_path).write_text(out, encoding="utf-8")
    items = [{"replacement": v, "original": k[1], "rule": k[0]} for k, v in mappings.items()]
    Path(map_path).parent.mkdir(parents=True, exist_ok=True)
    Path(map_path).write_text(
        json.dumps({"version": 1, "items": items}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8")
    return {"status": "ok", "input": str(input_path), "output": str(output_path),
            "changed_parts": 1, "rules_fired": len(items), "items": items}


def _load_map(map_path):
    data = json.loads(Path(map_path).read_text(encoding="utf-8"))
    items = data.get("items", [])
    return {item["replacement"]: item["original"] for item in items}


def restore_docx(input_path, output_path, map_path):
    restore_map = _load_map(map_path)
    replacements = {}
    with zipfile.ZipFile(input_path, "r") as package:
        for name in _text_parts(package):
            payload = package.read(name)
            _register_prefixes(payload)
            root = _parse(payload, name)
            changed = _process_root(root, None, None, None, restore_map=restore_map)
            if changed:
                replacements[name] = _serialise(root)
    _write_package(input_path, output_path, replacements)
    return {"status": "ok", "input": str(input_path), "output": str(output_path),
            "restored_parts": len(replacements)}


def restore_plain(input_path, output_path, map_path):
    restore_map = _load_map(map_path)
    text = Path(input_path).read_text(encoding="utf-8")
    for key in sorted(restore_map, key=len, reverse=True):
        text = text.replace(key, restore_map[key])
    Path(output_path).write_text(text, encoding="utf-8")
    return {"status": "ok", "input": str(input_path), "output": str(output_path),
            "restored_parts": 1}


def main(argv=None):
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(
        prog="docx_redact.py",
        description="法律文书脱敏 / 还原（标准库，离线）。")
    sub = parser.add_subparsers(dest="command", required=True)
    p_red = sub.add_parser("redact", help="脱敏")
    p_red.add_argument("input")
    p_red.add_argument("-o", "--output", required=True)
    p_red.add_argument("--map", required=True, help="mapping JSON to write (for restore)")
    p_red.add_argument("--rules", default=None)
    p_res = sub.add_parser("restore", help="还原")
    p_res.add_argument("input")
    p_res.add_argument("-o", "--output", required=True)
    p_res.add_argument("--map", required=True, help="mapping JSON from redact")
    p_rul = sub.add_parser("rules", help="列出规则")
    p_rul.add_argument("--rules", default=None)
    args = parser.parse_args(argv)
    try:
        if args.command == "rules":
            rules, compiled = load_rules(args.rules)
            print(json.dumps([{"id": r.get("id"), "name": r.get("name"),
                               "priority": r.get("priority"),
                               "patterns": len(r.get("patterns", []))} for r in rules],
                             ensure_ascii=False, indent=2))
            return 0
        is_docx = str(args.input).lower().endswith(".docx")
        if args.command == "redact":
            result = (redact_docx(args.input, args.output, args.rules, args.map) if is_docx
                      else redact_plain(args.input, args.output, args.rules, args.map))
        else:
            result = (restore_docx(args.input, args.output, args.map) if is_docx
                      else restore_plain(args.input, args.output, args.map))
    except (RedactError, OSError, zipfile.BadZipFile) as exc:
        print("error: %s" % exc, file=sys.stderr)
        return 2
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
