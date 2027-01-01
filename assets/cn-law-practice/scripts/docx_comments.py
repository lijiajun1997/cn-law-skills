#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""docx_comments.py — 给 .docx 加 Word 原生批注（不改正文），并校验。

能力来源：开放实现 OpenLawKit（Apache-2.0）的 Word 批注与 OOXML 校验思路，
改为本套件要求的**纯标准库**实现（zipfile + xml.etree.ElementTree，无 lxml）。

子命令
------
  add <input.docx> <findings.json> -o <output.docx> [--timestamp ISO-8601]
      把 findings 里的结构化问题写成 Word 原生批注；正文文本不变。
  verify <input.docx> <output.docx> <findings.json> [--report report.json]
      校验：正文段落文本一致、哈希一致、每条批注结构化文本与作者正确、
      每条批注一个 start/end/reference、锚定文本等于请求的锚点、
      word/comments.xml 与其关系、content-type 存在。

findings.json 形状
------------------
  {
    "language": "zh-CN",
    "findings": [
      {
        "finding_id": "F1",
        "paragraph_text": "合同的完整段落文本（必须与正文段落逐字一致）",
        "anchor_text": "段落内要批注的精确短句（必须唯一，或用 anchor_occurrence 指定第几处）",
        "paragraph_occurrence": 1,          // 可选，同名段落第几处
        "anchor_occurrence": 1,             // 可选，锚点第几处
        "risk": "High" | "Medium" | "Low",
        "issue_type": "问题类型",
        "risk_reason": "风险原因",
        "revision_suggestion": "修订建议"
      }
    ]
  }

限制（刻意无法批注时直接报错，不猜）
------------------------------------
  只支持：正文段落、简单表体单元格段落。
  不支持：合并/嵌套表格、页眉页脚、文本框、域、修订容器、重叠锚点。
  被批注的运行时不能含字段、绘图、换行等非文本内容。

退出码：0 成功 / 2 输入不可用或锚点不安全（报错说明原因）。
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import json
import os
import sys
import tempfile
import zipfile
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from xml.etree import ElementTree as ET

W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
OFFICE_REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
CT_NS = "http://schemas.openxmlformats.org/package/2006/content-types"
XML_NS = "http://www.w3.org/XML/1998/namespace"
COMMENTS_REL_TYPE = OFFICE_REL_NS + "/comments"
COMMENTS_CONTENT_TYPE = (
    "application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"
)
RISK_AUTHOR = {
    "High": ("cn-law-High", "CL-H"),
    "Medium": ("cn-law-Medium", "CL-M"),
    "Low": ("cn-law-Low", "CL-L"),
}


def _qn(local: str) -> str:
    return "{%s}%s" % (W_NS, local)


class CommentWriterError(ValueError):
    """锚点不安全、输入不可用或校验失败。"""


@dataclass
class PlannedComment:
    finding: dict
    paragraph: object
    paragraph_number: int
    start: int
    end: int
    comment_id: int


# ── XML 与包 ────────────────────────────────────────────────────────────

def _register_prefixes(payload: bytes) -> None:
    """按原文档已声明的命名空间前缀注册，序列化时不改前缀。"""
    import io
    try:
        for _event, (prefix, uri) in ET.iterparse(io.BytesIO(payload), events=("start-ns",)):
            if prefix and uri:
                try:
                    ET.register_namespace(prefix, uri)
                except ValueError:
                    pass
    except ET.ParseError:
        pass


def _parse_xml(payload: bytes, label: str):
    try:
        return ET.fromstring(payload)
    except ET.ParseError as exc:
        raise CommentWriterError("invalid XML in %s: %s" % (label, exc)) from exc


def _parents(root):
    table = {}
    for parent in root.iter():
        for child in parent:
            table[child] = parent
    return table


def paragraph_text(paragraph) -> str:
    return "".join(t.text or "" for t in paragraph.iter(_qn("t")))


def canonical_body_text(document_root) -> str:
    body = document_root.find(_qn("body"))
    if body is None:
        return ""
    return "\n".join(paragraph_text(p) for p in body.iter(_qn("p")))


_LOCATION_SUPPORTED = "supported"
_LOCATION_NESTED_TABLE = "nested-table"
_LOCATION_MERGED_TABLE = "merged-table"
_LOCATION_AMBIGUOUS_TABLE = "ambiguous-table"
_LOCATION_UNSUPPORTED = "unsupported"
_LOCATION_ERRORS = {
    _LOCATION_NESTED_TABLE: "nested tables are unsupported",
    _LOCATION_MERGED_TABLE: "merged table cells are unsupported",
    _LOCATION_AMBIGUOUS_TABLE: "ambiguous table cell content is unsupported",
    _LOCATION_UNSUPPORTED: "anchors in this Word structure are unsupported",
    "header-footer": "header/footer comment anchors are unsupported",
}


def _table_unsupported_reason(table):
    if any(t is not table for t in table.iter(_qn("tbl"))):
        return _LOCATION_NESTED_TABLE
    for cell in list(table):
        if cell.tag != _qn("tr"):
            continue
        for tc in list(cell):
            if tc.tag != _qn("tc"):
                continue
            props = tc.find(_qn("tcPr"))
            if props is None:
                continue
            if (
                props.find(_qn("gridSpan")) is not None
                or props.find(_qn("vMerge")) is not None
                or props.find(_qn("hMerge")) is not None
            ):
                return _LOCATION_MERGED_TABLE
    return None


def classify_anchor_paragraph(paragraph, parent_map) -> str:
    parent = parent_map.get(paragraph)
    if parent is None:
        return _LOCATION_UNSUPPORTED
    if parent.tag == _qn("body"):
        return _LOCATION_SUPPORTED
    if parent.tag != _qn("tc"):
        return _LOCATION_UNSUPPORTED
    row = parent_map.get(parent)
    if row is None or row.tag != _qn("tr"):
        return _LOCATION_UNSUPPORTED
    table = parent_map.get(row)
    if table is None or table.tag != _qn("tbl"):
        return _LOCATION_UNSUPPORTED
    table_parent = parent_map.get(table)
    if table_parent is None or table_parent.tag != _qn("body"):
        return _LOCATION_NESTED_TABLE
    reason = _table_unsupported_reason(table)
    if reason is not None:
        return reason
    allowed = {_qn("tcPr"), _qn("p")}
    if any(child.tag not in allowed for child in parent):
        return _LOCATION_AMBIGUOUS_TABLE
    return _LOCATION_SUPPORTED


def _body_paragraphs(document_root):
    body = document_root.find(_qn("body"))
    if body is None:
        return []
    return list(body.iter(_qn("p")))


def comment_anchor_paragraphs(document_root):
    parents = _parents(document_root)
    return [p for p in _body_paragraphs(document_root)
            if classify_anchor_paragraph(p, parents) == _LOCATION_SUPPORTED]


def header_footer_paragraph_texts(package):
    texts = []
    for name in package.namelist():
        posix = name.replace("\\", "/")
        if not posix.lower().startswith("word/"):
            continue
        base = posix.rsplit("/", 1)[-1].lower()
        if not base.endswith(".xml") or not (base.startswith("header") or base.startswith("footer")):
            continue
        root = _parse_xml(package.read(name), name)
        texts.extend(paragraph_text(p) for p in root.iter(_qn("p")))
    return texts


def _unsupported_paragraph_error(finding_id, needle, document_root, header_footer_texts=()):
    parents = _parents(document_root)
    for paragraph in _body_paragraphs(document_root):
        if paragraph_text(paragraph) != needle:
            continue
        kind = classify_anchor_paragraph(paragraph, parents)
        if kind != _LOCATION_SUPPORTED:
            return "%s: %s" % (finding_id, _LOCATION_ERRORS[kind])
    if needle in header_footer_texts:
        return "%s: %s" % (finding_id, _LOCATION_ERRORS["header-footer"])
    return "%s: paragraph_text not found" % finding_id


def comments_relationship_target(raw_target, target_mode=None):
    from posixpath import normpath
    if target_mode not in (None, "Internal"):
        raise CommentWriterError("existing comments relationship must be internal")
    target = raw_target.replace("\\", "/")
    if not target or target.startswith("/"):
        raise CommentWriterError("unsupported comments relationship target: %r" % raw_target)
    resolved = normpath("word/" + target)
    if resolved != "word/comments.xml":
        raise CommentWriterError("unsupported comments relationship target: %r" % raw_target)
    return resolved


# ── findings ────────────────────────────────────────────────────────────

def _positive_int(value, field, finding_id):
    if isinstance(value, bool):
        raise CommentWriterError("%s: %s must be a positive integer" % (finding_id, field))
    try:
        parsed = int(value)
    except (TypeError, ValueError) as exc:
        raise CommentWriterError("%s: %s must be a positive integer" % (finding_id, field)) from exc
    if parsed < 1:
        raise CommentWriterError("%s: %s must be a positive integer" % (finding_id, field))
    return parsed


def load_findings(path: Path):
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise CommentWriterError("cannot read findings JSON: %s" % exc) from exc
    if not isinstance(data, dict) or not isinstance(data.get("findings"), list):
        raise CommentWriterError("findings JSON must contain a top-level findings array")
    language = data.get("language", "zh-CN")
    if not isinstance(language, str) or not language.strip():
        raise CommentWriterError("language must be a non-empty string")
    required = ("finding_id", "paragraph_text", "anchor_text", "risk",
                "issue_type", "risk_reason", "revision_suggestion")
    seen = set()
    findings = []
    for raw in data["findings"]:
        if not isinstance(raw, dict):
            raise CommentWriterError("each finding must be an object")
        missing = [k for k in required if not isinstance(raw.get(k), str) or not raw[k].strip()]
        if missing:
            label = raw.get("finding_id", "<unknown>")
            raise CommentWriterError("%s: missing non-empty fields: %s" % (label, ", ".join(missing)))
        finding = dict(raw)
        fid = finding["finding_id"].strip()
        if fid in seen:
            raise CommentWriterError("duplicate finding_id: %s" % fid)
        seen.add(fid)
        finding["finding_id"] = fid
        if finding["risk"] not in RISK_AUTHOR:
            raise CommentWriterError("%s: risk must be High, Medium, or Low" % fid)
        for field in ("paragraph_occurrence", "anchor_occurrence"):
            if field in finding:
                finding[field] = _positive_int(finding[field], field, fid)
        findings.append(finding)
    if not findings:
        raise CommentWriterError("findings array is empty")
    return language, findings


def _all_occurrences(text, needle):
    positions = []
    cursor = 0
    while True:
        p = text.find(needle, cursor)
        if p < 0:
            return positions
        positions.append(p)
        cursor = p + 1


def _select_occurrence(matches, explicit, label, finding_id):
    if not matches:
        raise CommentWriterError("%s: %s not found" % (finding_id, label))
    if explicit is None:
        if len(matches) != 1:
            raise CommentWriterError(
                "%s: %s is ambiguous (%d matches); set the corresponding one-based occurrence"
                % (finding_id, label, len(matches)))
        return matches[0]
    index = _positive_int(explicit, label + "_occurrence", finding_id)
    if index > len(matches):
        raise CommentWriterError(
            "%s: %s occurrence %d exceeds %d matches" % (finding_id, label, index, len(matches)))
    return matches[index - 1]


def _existing_comment_ids(comments_root):
    if comments_root is None:
        return set()
    ids = set()
    for c in comments_root.findall(_qn("comment")):
        raw = c.get(_qn("id"))
        try:
            ids.add(int(raw))
        except (TypeError, ValueError) as exc:
            raise CommentWriterError("existing comment has invalid w:id: %r" % raw) from exc
    return ids


def _plan_comments(document_root, findings, first_comment_id, header_footer_texts=()):
    paragraphs = comment_anchor_paragraphs(document_root)
    strings = [paragraph_text(p) for p in paragraphs]
    parents = _parents(document_root)
    plans = []
    for offset, finding in enumerate(findings):
        fid = finding["finding_id"]
        matches = [(i, p) for i, (p, text) in enumerate(zip(paragraphs, strings), start=1)
                   if text == finding["paragraph_text"]]
        if not matches:
            raise CommentWriterError(_unsupported_paragraph_error(
                fid, finding["paragraph_text"], document_root, header_footer_texts))
        p_number, paragraph = _select_occurrence(
            matches, finding.get("paragraph_occurrence"), "paragraph_text", fid)
        text = strings[p_number - 1]
        positions = _all_occurrences(text, finding["anchor_text"])
        start = _select_occurrence(positions, finding.get("anchor_occurrence"), "anchor_text", fid)
        plans.append(PlannedComment(
            finding=finding, paragraph=paragraph, paragraph_number=p_number,
            start=start, end=start + len(finding["anchor_text"]),
            comment_id=first_comment_id + offset))
    for i, left in enumerate(plans):
        for right in plans[i + 1:]:
            if left.paragraph is not right.paragraph:
                continue
            if max(left.start, right.start) < min(left.end, right.end):
                raise CommentWriterError("overlapping anchors are unsupported: %s and %s" % (
                    left.finding["finding_id"], right.finding["finding_id"]))
    return plans


# ── run 切分与插入 ──────────────────────────────────────────────────────

def _run_text(run):
    return "".join(t.text or "" for t in run.iter(_qn("t")))


def _simple_text_runs(paragraph):
    result = []
    cursor = 0
    for child in list(paragraph):
        if child.tag != _qn("r"):
            continue
        text = _run_text(child)
        if not text:
            continue
        allowed = {_qn("rPr"), _qn("t")}
        if any(g.tag not in allowed for g in child):
            raise CommentWriterError(
                "anchor intersects a complex Word run (field, drawing, break, or other non-text content)")
        result.append((child, cursor, cursor + len(text), text))
        cursor += len(text)
    if cursor != len(paragraph_text(paragraph)):
        raise CommentWriterError(
            "paragraph contains nested/complex text (for example hyperlink or tracked change); "
            "refusing to guess the comment range")
    return result


def _new_text_element(value):
    text = ET.Element(_qn("t"))
    if value[:1].isspace() or value[-1:].isspace():
        text.set("{%s}space" % XML_NS, "preserve")
    text.text = value
    return text


def _copy_run_with_text(run, value):
    clone = copy.deepcopy(run)
    run_properties = clone.find(_qn("rPr"))
    for child in list(clone):
        clone.remove(child)
    if run_properties is not None:
        clone.append(run_properties)
    clone.append(_new_text_element(value))
    return clone


def _insert_comment_range(plan, parent_of):
    paragraph = plan.paragraph
    spans = _simple_text_runs(paragraph)
    try:
        end_run, end_start, _, end_text = next(
            span for span in spans if span[1] < plan.end <= span[2])
    except StopIteration as exc:
        raise CommentWriterError(
            "%s: cannot map anchor end to a simple run" % plan.finding["finding_id"]) from exc
    end_offset = plan.end - end_start
    if end_offset < len(end_text):
        _split_run_at(end_run, end_offset, parent_of)

    spans = _simple_text_runs(paragraph)
    try:
        start_run, start_at, _, _ = next(
            span for span in spans if span[1] <= plan.start < span[2])
    except StopIteration as exc:
        raise CommentWriterError(
            "%s: cannot map anchor start to a simple run" % plan.finding["finding_id"]) from exc
    start_offset = plan.start - start_at
    if start_offset:
        _split_run_at(start_run, start_offset, parent_of)

    spans = _simple_text_runs(paragraph)
    covered = [(run, start, end, text) for run, start, end, text in spans
               if start >= plan.start and end <= plan.end and end > plan.start]
    if not covered or "".join(item[3] for item in covered) != plan.finding["anchor_text"]:
        raise CommentWriterError(
            "%s: exact anchor could not be isolated safely" % plan.finding["finding_id"])

    first_run = covered[0][0]
    last_run = covered[-1][0]
    comment_id = str(plan.comment_id)

    range_end = ET.Element(_qn("commentRangeEnd"))
    range_end.set(_qn("id"), comment_id)
    end_index = list(paragraph).index(last_run) + 1
    paragraph.insert(end_index, range_end)

    reference_run = ET.Element(_qn("r"))
    reference_properties = ET.SubElement(reference_run, _qn("rPr"))
    style = ET.SubElement(reference_properties, _qn("rStyle"))
    style.set(_qn("val"), "CommentReference")
    reference = ET.SubElement(reference_run, _qn("commentReference"))
    reference.set(_qn("id"), comment_id)
    paragraph.insert(end_index + 1, reference_run)

    range_start = ET.Element(_qn("commentRangeStart"))
    range_start.set(_qn("id"), comment_id)
    paragraph.insert(list(paragraph).index(first_run), range_start)


def _split_run_at(run, offset, parent_of):
    text = _run_text(run)
    if offset <= 0:
        return None, run
    if offset >= len(text):
        return run, None
    parent = parent_of.get(run)
    if parent is None:
        raise CommentWriterError("internal error: detached Word run")
    index = list(parent).index(run)
    left = _copy_run_with_text(run, text[:offset])
    right = _copy_run_with_text(run, text[offset:])
    parent.remove(run)
    parent.insert(index, left)
    parent.insert(index + 1, right)
    parent_of.pop(run, None)
    parent_of[left] = parent
    parent_of[right] = parent
    return left, right


def comment_lines(language, finding):
    if language.lower().startswith("zh"):
        return [
            "【问题类型】%s" % finding["issue_type"].strip(),
            "【风险原因】%s" % finding["risk_reason"].strip(),
            "【修订建议】%s" % finding["revision_suggestion"].strip(),
        ]
    return [
        "[Issue Type] %s" % finding["issue_type"].strip(),
        "[Risk Reason] %s" % finding["risk_reason"].strip(),
        "[Revision Suggestion] %s" % finding["revision_suggestion"].strip(),
    ]


def _append_comment(comments_root, plan, language, timestamp):
    author, initials = RISK_AUTHOR[plan.finding["risk"]]
    comment = ET.SubElement(comments_root, _qn("comment"))
    comment.set(_qn("id"), str(plan.comment_id))
    comment.set(_qn("author"), author)
    comment.set(_qn("initials"), initials)
    comment.set(_qn("date"), timestamp)
    for line_number, line in enumerate(comment_lines(language, plan.finding)):
        paragraph = ET.SubElement(comment, _qn("p"))
        p_properties = ET.SubElement(paragraph, _qn("pPr"))
        p_style = ET.SubElement(p_properties, _qn("pStyle"))
        p_style.set(_qn("val"), "CommentText")
        if line_number == 0:
            annotation_run = ET.SubElement(paragraph, _qn("r"))
            annotation_properties = ET.SubElement(annotation_run, _qn("rPr"))
            annotation_style = ET.SubElement(annotation_properties, _qn("rStyle"))
            annotation_style.set(_qn("val"), "CommentReference")
            ET.SubElement(annotation_run, _qn("annotationRef"))
        run = ET.SubElement(paragraph, _qn("r"))
        run_text = ET.SubElement(run, _qn("t"))
        run_text.text = line


def _iso_timestamp(raw):
    if raw is None:
        return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    candidate = raw.strip()
    try:
        parsed = datetime.fromisoformat(candidate.replace("Z", "+00:00"))
    except ValueError as exc:
        raise CommentWriterError("--timestamp must be an ISO-8601 timestamp") from exc
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _ensure_comments_relationship(rels_root):
    existing = [n for n in rels_root if n.tag == "{%s}Relationship" % REL_NS
                and n.get("Type") == COMMENTS_REL_TYPE]
    if existing:
        comments_relationship_target(existing[0].get("Target", ""), existing[0].get("TargetMode"))
        return
    numeric_ids = []
    all_ids = {n.get("Id", "") for n in rels_root}
    for rid in all_ids:
        if rid.startswith("rId") and rid[3:].isdigit():
            numeric_ids.append(int(rid[3:]))
    next_id = max(numeric_ids, default=0) + 1
    rid = "rId%d" % next_id
    while rid in all_ids:
        next_id += 1
        rid = "rId%d" % next_id
    rel = ET.SubElement(rels_root, "{%s}Relationship" % REL_NS)
    rel.set("Id", rid)
    rel.set("Type", COMMENTS_REL_TYPE)
    rel.set("Target", "comments.xml")


def _ensure_comments_content_type(content_types_root):
    existing = [n for n in content_types_root
                if n.tag == "{%s}Override" % CT_NS and n.get("PartName") == "/word/comments.xml"]
    if existing:
        if existing[0].get("ContentType") != COMMENTS_CONTENT_TYPE:
            raise CommentWriterError("existing /word/comments.xml has an unexpected content type")
        return
    override = ET.SubElement(content_types_root, "{%s}Override" % CT_NS)
    override.set("PartName", "/word/comments.xml")
    override.set("ContentType", COMMENTS_CONTENT_TYPE)


def _serialise(root, default_ns=None):
    if default_ns:
        ET.register_namespace("", default_ns)
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def _write_package(input_path, output_path, replacements):
    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(input_path, "r") as source:
        infos = source.infolist()
        names = {info.filename for info in infos}
        payloads = {info.filename: source.read(info.filename) for info in infos}
    payloads.update(replacements)
    fd, temporary_name = tempfile.mkstemp(
        prefix=".%s." % output_path.name, suffix=".tmp", dir=str(output_path.parent))
    os.close(fd)
    temporary = Path(temporary_name)
    try:
        with zipfile.ZipFile(temporary, "w") as target:
            for info in infos:
                target.writestr(info, payloads[info.filename])
            for name in replacements:
                if name in names:
                    continue
                new_info = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
                new_info.compress_type = zipfile.ZIP_DEFLATED
                target.writestr(new_info, payloads[name])
        os.replace(temporary, output_path)
    finally:
        if temporary.exists():
            temporary.unlink()


# ── 主流程 ──────────────────────────────────────────────────────────────

def _sha256(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def add_comments(input_path, findings_path, output_path, timestamp=None):
    input_path = Path(input_path)
    output_path = Path(output_path)
    if input_path.suffix.lower() != ".docx" or output_path.suffix.lower() != ".docx":
        raise CommentWriterError("input and output must use the .docx extension")
    if input_path.resolve() == output_path.resolve():
        raise CommentWriterError("output must be a new file; the input is preserved")
    if not input_path.is_file():
        raise CommentWriterError("input DOCX not found: %s" % input_path)
    language, findings = load_findings(Path(findings_path))
    timestamp_value = _iso_timestamp(timestamp)

    try:
        with zipfile.ZipFile(input_path, "r") as package:
            bad = package.testzip()
            if bad:
                raise CommentWriterError("input DOCX contains a corrupt member: %s" % bad)
            required = ("word/document.xml", "word/_rels/document.xml.rels", "[Content_Types].xml")
            missing = [p for p in required if p not in package.namelist()]
            if missing:
                raise CommentWriterError("input is missing required DOCX parts: %s" % ", ".join(missing))
            doc_bytes = package.read("word/document.xml")
            rels_bytes = package.read("word/_rels/document.xml.rels")
            ct_bytes = package.read("[Content_Types].xml")
            _register_prefixes(doc_bytes)
            document_root = _parse_xml(doc_bytes, "word/document.xml")
            _register_prefixes(rels_bytes)
            rels_root = _parse_xml(rels_bytes, "word/_rels/document.xml.rels")
            _register_prefixes(ct_bytes)
            content_types_root = _parse_xml(ct_bytes, "[Content_Types].xml")
            if "word/comments.xml" in package.namelist():
                cbytes = package.read("word/comments.xml")
                _register_prefixes(cbytes)
                comments_root = _parse_xml(cbytes, "word/comments.xml")
                if comments_root.tag != _qn("comments"):
                    raise CommentWriterError("word/comments.xml has an unexpected root element")
            else:
                comments_root = ET.Element(_qn("comments"))
            header_footer_texts = header_footer_paragraph_texts(package)
    except (OSError, zipfile.BadZipFile) as exc:
        raise CommentWriterError("cannot open input DOCX: %s" % exc) from exc

    before_text = canonical_body_text(document_root)
    existing_ids = _existing_comment_ids(comments_root)
    first_comment_id = max(existing_ids, default=-1) + 1
    plans = _plan_comments(document_root, findings, first_comment_id, header_footer_texts)

    parent_of = _parents(document_root)
    for plan in sorted(plans, key=lambda it: (it.paragraph_number, it.start), reverse=True):
        _insert_comment_range(plan, parent_of)
    if canonical_body_text(document_root) != before_text:
        raise CommentWriterError("safety invariant failed: main-body text changed while adding comments")

    for plan in plans:
        _append_comment(comments_root, plan, language, timestamp_value)
    _ensure_comments_relationship(rels_root)
    _ensure_comments_content_type(content_types_root)

    replacements = {
        "word/document.xml": _serialise(document_root),
        "word/comments.xml": _serialise(comments_root),
        "word/_rels/document.xml.rels": _serialise(rels_root, default_ns=REL_NS),
        "[Content_Types].xml": _serialise(content_types_root, default_ns=CT_NS),
    }
    _write_package(input_path, output_path, replacements)
    return {
        "status": "ok",
        "input": str(input_path),
        "output": str(output_path),
        "comments_added": len(plans),
        "comment_ids": [plan.comment_id for plan in plans],
        "body_text_unchanged": True,
    }


def _package(path):
    path = Path(path)
    if not path.is_file():
        raise CommentWriterError("DOCX not found: %s" % path)
    try:
        with zipfile.ZipFile(path, "r") as archive:
            bad = archive.testzip()
            if bad:
                raise CommentWriterError("%s contains a corrupt member: %s" % (path.name, bad))
            return {name: archive.read(name) for name in archive.namelist()}
    except (OSError, zipfile.BadZipFile) as exc:
        raise CommentWriterError("cannot open %s: %s" % (path, exc)) from exc


def _comment_ids(comments_root):
    if comments_root is None:
        return set()
    ids = [c.get(_qn("id"), "") for c in comments_root.findall(_qn("comment"))]
    if "" in ids:
        raise CommentWriterError("a comment is missing w:id")
    if len(ids) != len(set(ids)):
        raise CommentWriterError("word/comments.xml contains duplicate comment IDs")
    return set(ids)


def _comment_text(comment):
    return [paragraph_text(p) for p in comment.findall(_qn("p"))]


def _marker_ids(document_root, local_name):
    return [n.get(_qn("id"), "") for n in document_root.iter(_qn(local_name))]


def _anchored_text(document_root, comment_id):
    parents = _parents(document_root)
    found = []
    for paragraph_number, paragraph in enumerate(comment_anchor_paragraphs(document_root), start=1):
        active = False
        pieces = []
        cursor = 0
        range_start = 0
        for child in list(paragraph):
            if child.tag == _qn("commentRangeStart") and child.get(_qn("id")) == comment_id:
                if active:
                    raise CommentWriterError("comment %s has nested duplicate starts" % comment_id)
                active = True
                range_start = cursor
                continue
            if child.tag == _qn("commentRangeEnd") and child.get(_qn("id")) == comment_id:
                if not active:
                    continue
                found.append(("".join(pieces), paragraph_number, range_start))
                active = False
                pieces = []
                continue
            child_text = [t.text or "" for t in child.iter(_qn("t"))]
            if active:
                pieces.extend(child_text)
            cursor += sum(len(piece) for piece in child_text)
        if active:
            raise CommentWriterError("comment %s range crosses a paragraph boundary" % comment_id)
    if len(found) != 1:
        raise CommentWriterError(
            "comment %s must have one complete range; found %d" % (comment_id, len(found)))
    return found[0]


def verify(input_path, output_path, findings_path):
    language, findings = load_findings(Path(findings_path))
    in_pkg = _package(input_path)
    out_pkg = _package(output_path)
    required = {"word/document.xml", "word/comments.xml",
                "word/_rels/document.xml.rels", "[Content_Types].xml"}
    missing = sorted(required.difference(out_pkg))
    if missing:
        raise CommentWriterError("output is missing required parts: %s" % ", ".join(missing))
    if "word/document.xml" not in in_pkg:
        raise CommentWriterError("input is missing word/document.xml")

    _register_prefixes(in_pkg["word/document.xml"])
    in_doc = _parse_xml(in_pkg["word/document.xml"], "input word/document.xml")
    _register_prefixes(out_pkg["word/document.xml"])
    out_doc = _parse_xml(out_pkg["word/document.xml"], "output word/document.xml")

    expected_plans = {p.finding["finding_id"]: p
                      for p in _plan_comments(in_doc, findings, first_comment_id=0)}

    def body_paragraphs(doc):
        body_el = doc.find(_qn("body"))
        return [paragraph_text(p) for p in (body_el.findall(_qn("p")) if body_el is not None else [])]

    in_paras, out_paras = body_paragraphs(in_doc), body_paragraphs(out_doc)
    if in_paras != out_paras:
        mismatch = next((i for i, (a, b) in enumerate(zip(in_paras, out_paras), start=1) if a != b),
                        min(len(in_paras), len(out_paras)) + 1)
        raise CommentWriterError("main-body paragraph text changed (first mismatch at paragraph %d)" % mismatch)
    in_text, out_text = canonical_body_text(in_doc), canonical_body_text(out_doc)
    if _sha256(in_text) != _sha256(out_text):
        raise CommentWriterError("canonical main-body text hash changed")

    in_comments = None
    if "word/comments.xml" in in_pkg:
        _register_prefixes(in_pkg["word/comments.xml"])
        in_comments = _parse_xml(in_pkg["word/comments.xml"], "input word/comments.xml")
    _register_prefixes(out_pkg["word/comments.xml"])
    out_comments = _parse_xml(out_pkg["word/comments.xml"], "output word/comments.xml")
    in_ids, out_ids = _comment_ids(in_comments), _comment_ids(out_comments)
    new_ids = out_ids.difference(in_ids)
    if len(new_ids) != len(findings):
        raise CommentWriterError("expected %d new comments; found %d" % (len(findings), len(new_ids)))

    rels = _parse_xml(out_pkg["word/_rels/document.xml.rels"], "output word/_rels/document.xml.rels")
    comment_rels = [n for n in rels if n.tag == "{%s}Relationship" % REL_NS
                    and n.get("Type") == COMMENTS_REL_TYPE]
    if len(comment_rels) != 1:
        raise CommentWriterError("expected one comments relationship; found %d" % len(comment_rels))
    resolved = comments_relationship_target(comment_rels[0].get("Target", ""),
                                            comment_rels[0].get("TargetMode"))
    if resolved not in out_pkg:
        raise CommentWriterError("comments relationship target is missing: %s" % resolved)

    ctypes = _parse_xml(out_pkg["[Content_Types].xml"], "output [Content_Types].xml")
    overrides = [n for n in ctypes if n.tag == "{%s}Override" % CT_NS
                 and n.get("PartName") == "/word/comments.xml"]
    if len(overrides) != 1 or overrides[0].get("ContentType") != COMMENTS_CONTENT_TYPE:
        raise CommentWriterError("comments.xml content-type override is missing or invalid")

    starts = _marker_ids(out_doc, "commentRangeStart")
    ends = _marker_ids(out_doc, "commentRangeEnd")
    refs = _marker_ids(out_doc, "commentReference")
    out_nodes = out_comments.findall(_qn("comment"))
    unused = set(new_ids)
    verified = []
    for finding in findings:
        expected_lines = comment_lines(language, finding)
        expected_author, expected_initials = RISK_AUTHOR[finding["risk"]]
        candidates = [c for c in out_nodes
                      if c.get(_qn("id")) in unused
                      and c.get(_qn("author")) == expected_author
                      and c.get(_qn("initials")) == expected_initials
                      and _comment_text(c) == expected_lines]
        plan = expected_plans[finding["finding_id"]]
        anchored = []
        for cand in candidates:
            cid = cand.get(_qn("id"), "")
            anchor, pnum, astart = _anchored_text(out_doc, cid)
            if anchor == finding["anchor_text"] and pnum == plan.paragraph_number and astart == plan.start:
                anchored.append((cand, pnum, astart))
        if len(anchored) != 1:
            raise CommentWriterError(
                "%s: expected exactly one structured comment; found %d at the expected anchor"
                % (finding["finding_id"], len(anchored)))
        comment, pnum, astart = anchored[0]
        cid = comment.get(_qn("id"), "")
        unused.remove(cid)
        for label, values in (("start", starts), ("end", ends), ("reference", refs)):
            count = values.count(cid)
            if count != 1:
                raise CommentWriterError("%s: comment %s has %d %s markers" % (finding["finding_id"], cid, count, label))
        anchor, _, _ = _anchored_text(out_doc, cid)
        if anchor != finding["anchor_text"]:
            raise CommentWriterError("%s: anchored text mismatch: %r" % (finding["finding_id"], anchor))
        if paragraph_text(plan.paragraph) != finding["paragraph_text"]:
            raise CommentWriterError("%s: comment is anchored in the wrong paragraph" % finding["finding_id"])
        out_anchor_paras = comment_anchor_paragraphs(out_doc)
        if (pnum < 1 or pnum > len(out_anchor_paras)
                or paragraph_text(out_anchor_paras[pnum - 1]) != finding["paragraph_text"]):
            raise CommentWriterError("%s: comment is anchored in the wrong paragraph" % finding["finding_id"])
        verified.append({"finding_id": finding["finding_id"], "comment_id": cid,
                         "author": expected_author, "paragraph_number": pnum,
                         "anchor_start": astart, "anchor_text": anchor})
    if unused:
        raise CommentWriterError("unmatched new comments remain: %s" % sorted(unused))
    return {
        "status": "ok", "input": str(input_path), "output": str(output_path),
        "findings": str(findings_path),
        "checks": {
            "docx_zip_integrity": True,
            "main_body_paragraphs_identical": True,
            "main_body_text_hash_identical": True,
            "comments_xml_present": True,
            "comments_relationship_valid": True,
            "comments_content_type_valid": True,
            "comment_markers_complete": True,
            "exact_anchors_verified": True,
        },
        "body_text_sha256": _sha256(in_text),
        "paragraph_count": len(in_paras),
        "new_comment_count": len(new_ids),
        "comments": verified,
    }


def main(argv=None):
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(
        prog="docx_comments.py",
        description="给 .docx 加 Word 原生批注（不改正文）并校验。")
    sub = parser.add_subparsers(dest="command", required=True)
    p_add = sub.add_parser("add", help="加批注")
    p_add.add_argument("input", type=Path)
    p_add.add_argument("findings", type=Path)
    p_add.add_argument("-o", "--output", required=True, type=Path)
    p_add.add_argument("--timestamp", help="optional deterministic ISO-8601 comment timestamp")
    p_ver = sub.add_parser("verify", help="校验批注与正文不变性")
    p_ver.add_argument("input", type=Path)
    p_ver.add_argument("output", type=Path)
    p_ver.add_argument("findings", type=Path)
    p_ver.add_argument("--report", type=Path)
    args = parser.parse_args(argv)
    try:
        if args.command == "add":
            result = add_comments(args.input, args.findings, args.output, args.timestamp)
        else:
            result = verify(args.input, args.output, args.findings)
    except CommentWriterError as exc:
        print("error: %s" % exc, file=sys.stderr)
        return 2
    rendered = json.dumps(result, ensure_ascii=False, indent=2)
    if getattr(args, "report", None) and args.command == "verify":
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(rendered + "\n", encoding="utf-8")
    print(rendered)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
