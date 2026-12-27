/**
 * 本地法条语料库读取层 —— 用 Node 原生 node:sqlite 直读，不经过 Python。
 *
 * 为什么不用 Python 脚本：技能被 Agent 调用时，每多一层进程与路径解析，
 * 就多一次"找不到解释器""路径不对"的机会。这里把语料查询搬到 Node 里，
 * 工具调用就是一次函数调用 —— 没有进程、没有 PATH 依赖、没有编码问题。
 *
 * 语料库结构（由 cn-law-corpus/scripts/ 维护）：
 *   doc            法规（标题、类型、层级、效力状态、生效日期、来源）
 *   doc_alias      法规别名/简称（民法典 → 中华人民共和国民法典）
 *   article        条文（当前版本）
 *   article_version 条文历史版本（valid_from / valid_to / 版本标签）
 *   article_fts    FTS5 虚表，trigram 分词（title / art_label / text）
 *   source_registry 数据源注册表（robots 策略、许可）
 *
 * 检索语义与 cn-law-corpus/scripts/query.py 保持一致：
 *   1. trigram 精确短语匹配；
 *   2. 无结果时切 3 字滑窗做宽松匹配，按命中率排序；
 *   3. 命中率 < 20% 判为噪音不返回；20%–55% 标记为近似命中。
 */

import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** 语料库所在目录（随包分发，位于本包 assets 之下）。 */
export const CORPUS_DIR = fileURLToPath(
	new URL("../assets/cn-law-corpus/data/", import.meta.url),
);

/** 默认语料库文件。 */
export const CORPUS_DB = join(CORPUS_DIR, "corpus.db");

/** 中文数字 → 阿拉伯数字。 */
const CN_DIGITS = {
	零: 0, 〇: 0, 一: 1, 壹: 1, 二: 2, 贰: 2, 两: 2, 三: 3, 叁: 3,
	四: 4, 肆: 4, 五: 5, 伍: 5, 六: 6, 陆: 6, 七: 7, 柒: 7,
	八: 8, 捌: 8, 九: 9, 玖: 9,
};

/**
 * 把中文数字转成整数，支持到"千"级（法条号用不到更高）。
 * @param {string} s - 中文数字串。
 * @returns {number} 数值；无法解析时返回 NaN。
 */
export function cnToNumber(s) {
	if (!s) return Number.NaN;
	let total = 0;
	let section = 0;
	let digit = 0;
	let seen = false;
	for (const ch of s) {
		if (ch in CN_DIGITS) {
			digit = CN_DIGITS[ch];
			seen = true;
		} else if (ch === "十") {
			section += (digit || 1) * 10;
			digit = 0;
			seen = true;
		} else if (ch === "百") {
			section += (digit || 1) * 100;
			digit = 0;
			seen = true;
		} else if (ch === "千") {
			section += (digit || 1) * 1000;
			digit = 0;
			seen = true;
		} else if (ch === "万") {
			total += (section + digit) * 10000;
			section = 0;
			digit = 0;
			seen = true;
		} else {
			return Number.NaN;
		}
	}
	return seen ? total + section + digit : Number.NaN;
}

/**
 * 解析条号：`第二十三条` / `第23条` / `23条` / `第二十三条之一` / `第23条之一`。
 *
 * 返回 art_no（数字）与 art_no_sub（"之一"这类附号序号，null 表示无）。
 * 解析失败时 art_no 为 -1，与 Python 侧 `parse_article_full` 一致。
 *
 * @param {string} raw - 条号原文。
 * @returns {{art_no: number, art_no_sub: number|null, art_label: string}} 解析结果。
 */
export function parseArticleFull(raw) {
	const text = String(raw ?? "").trim();
	// 允许省略「条」：585、第585条、第五百八十五条、第二十三条之一
	const m = /^(?:第)?([0-9零〇壹贰叁肆伍陆柒捌玖一二三四五六七八九十百千两]+)(?:条)?(?:之([0-9零〇壹贰叁肆伍陆柒捌玖一二三四五六七八九十百]+))?$/
		.exec(text);
	if (!m) {
		return { art_no: -1, art_no_sub: null, art_label: text };
	}
	const n = /^[0-9]+$/.test(m[1]) ? Number(m[1]) : cnToNumber(m[1]);
	if (!Number.isFinite(n)) {
		return { art_no: -1, art_no_sub: null, art_label: text };
	}
	let sub = null;
	if (m[2] !== undefined) {
		const s = /^[0-9]+$/.test(m[2]) ? Number(m[2]) : cnToNumber(m[2]);
		sub = Number.isFinite(s) ? s : null;
	}
	const label = sub === null ? `第${n}条` : `第${n}条之${sub}`;
	return { art_no: n, art_no_sub: sub, art_label: label };
}

/** 全角转半角，并压缩空白。 */
export function toHalfwidth(text) {
	if (!text) return "";
	let out = "";
	for (const ch of String(text)) {
		const code = ch.codePointAt(0);
		if (code === 0x3000) out += " ";
		else if (code >= 0xff01 && code <= 0xff5e) out += String.fromCodePoint(code - 0xfee0);
		else out += ch;
	}
	return out.replace(/\s+/g, " ").trim();
}

/** 去掉空白（用于滑窗与包含判断）。 */
const squeeze = (s) => toHalfwidth(s).replace(/\s+/g, "");

/**
 * 把查询串切成连续 n 字滑窗（去重、保序）。
 * @param {string} q - 查询串。
 * @param {number} n - 窗口长度。
 * @returns {string[]} 滑窗列表。
 */
export function shingles(q, n = 3) {
	const s = squeeze(q);
	if (s.length <= n) return s ? [s] : [];
	const seen = new Set();
	const out = [];
	for (let i = 0; i <= s.length - n; i += 1) {
		const g = s.slice(i, i + n);
		if (!seen.has(g)) {
			seen.add(g);
			out.push(g);
		}
	}
	return out;
}

/** 构造 trigram 安全的 FTS5 查询串。 */
function ftsQuery(q) {
	let s = toHalfwidth(q).replace(/["*()]/g, " ").replace(/\s+/g, " ").trim();
	if (!s) return "";
	return `"${s}"`;
}

/** 打开语料库（只读）。 */
export function openCorpus(dbPath = CORPUS_DB) {
	if (!existsSync(dbPath)) {
		const error = new Error(
			`本地法条库尚未建立（缺少 ${dbPath}）。`
			+ "修复：把 corpus.db 放入该路径，或放入插件种子缓存目录（下次激活自动复制）；"
			+ "也可在 assets/cn-law-corpus 目录运行 `python scripts/cnlaw.py seed` 建库（需 seed 数据）。",
		);
		error.code = "CORPUS_NOT_BUILT";
		throw error;
	}
	const db = new DatabaseSync(dbPath, { readOnly: true });
	db.exec("PRAGMA query_only = ON");
	return db;
}

/**
 * 解析法规名（标题 / 简称 / 发文字号 / 模糊）。
 * @param {import("node:sqlite").DatabaseSync} db - 语料库连接。
 * @param {string} name - 法规名。
 * @returns {object[]} 命中的法规元信息。
 */
export function resolveDoc(db, name) {
	const raw = String(name ?? "").trim();
	if (!raw) return [];
	const norm = raw.toLowerCase();

	const exact = db.prepare(
		`SELECT d.*, s.priority, s.robots_policy, s.license_note
		 FROM doc d LEFT JOIN source_registry s ON s.source_id = d.source_id
		 WHERE d.title_norm = ? OR d.title = ? OR d.doc_number = ?
		 ORDER BY s.priority ASC`,
	).all(norm, raw, raw);
	if (exact.length > 0) return exact;

	// 别名精确命中优先 —— 「合同法」要指向《合同法》而不是《劳动合同法》。
	// 模糊 LIKE 会把「劳动合同法」一起捞出来，所以先单独取精确命中。
	let alias = db.prepare(
		`SELECT d.*, s.priority, s.robots_policy, s.license_note
		 FROM doc_alias a
		 JOIN doc d ON d.doc_id = a.doc_id
		 LEFT JOIN source_registry s ON s.source_id = d.source_id
		 WHERE a.alias_norm = ?
		 ORDER BY s.priority ASC`,
	).all(norm);
	if (alias.length === 0) {
		alias = db.prepare(
			`SELECT d.*, s.priority, s.robots_policy, s.license_note
			 FROM doc_alias a
			 JOIN doc d ON d.doc_id = a.doc_id
			 LEFT JOIN source_registry s ON s.source_id = d.source_id
			 WHERE a.alias_norm LIKE ?
			 ORDER BY s.priority ASC`,
		).all(`%${norm}%`);
	}
	if (alias.length > 0) {
		const seen = new Set();
		return alias.filter((r) => {
			if (seen.has(r.doc_id)) return false;
			seen.add(r.doc_id);
			return true;
		});
	}

	const like = `%${toHalfwidth(raw)}%`;
	return db.prepare(
		`SELECT d.*, s.priority FROM doc d LEFT JOIN source_registry s
		 ON s.source_id = d.source_id
		 WHERE d.title_norm LIKE ? OR d.title LIKE ? ORDER BY s.priority ASC LIMIT 10`,
	).all(`%${norm}%`, like);
}

/**
 * 检索条文。
 * @param {import("node:sqlite").DatabaseSync} db - 语料库连接。
 * @param {string} query - 查询串。
 * @param {object} [opts] - 过滤条件。
 * @param {number} [opts.limit=20] - 返回条数。
 * @param {string} [opts.status] - 效力状态（有效/已修改/已废止/尚未生效）。
 * @param {string} [opts.docType] - 文档类型。
 * @param {string} [opts.level] - 效力层级。
 * @param {string} [opts.doc] - 限定法规标题。
 * @returns {object[]} 命中条文。
 */
export function searchArticles(db, query, opts = {}) {
	const {
		limit = 20, status, docType, level, doc,
	} = opts;
	const q = String(query ?? "").trim();
	if (!q) return [];

	const where = [];
	const params = [];
	if (status) {
		where.push("d.status = ?");
		params.push(status);
	}
	if (docType) {
		where.push("d.doc_type = ?");
		params.push(docType);
	}
	if (level) {
		where.push("d.level = ?");
		params.push(level);
	}
	if (doc) {
		where.push("(d.title LIKE ? OR d.title_norm LIKE ?)");
		params.push(`%${toHalfwidth(doc)}%`, `%${doc.toLowerCase()}%`);
	}
	const clause = where.length > 0 ? ` AND ${where.join(" AND ")}` : "";

	const cols = `a.art_id, a.art_no, a.art_no_sub, a.art_label, a.seq,
		a.heading, a.text, d.title, d.doc_type, d.level, d.status, d.doc_id,
		d.effective_date, d.publish_date, d.source_url, d.issuer`;

	// 1) trigram 精确短语匹配，按 bm25 相关度排序（≥3 字才走 FTS5）
	if (q.length >= 3) {
		try {
			const rows = db.prepare(
				`SELECT ${cols}, bm25(article_fts) AS score
				 FROM article_fts
				 JOIN article a ON a.art_id = article_fts.rowid
				 JOIN doc d ON d.doc_id = a.doc_id
				 WHERE article_fts MATCH ?${clause}
				 ORDER BY score LIMIT ?`,
			).all(ftsQuery(q), ...params, limit);
			if (rows.length > 0) return rows.map((r) => ({ ...r, match_ratio: null }));
		} catch {
			// 查询串被 FTS5 拒绝 → 落入 LIKE 兜底
		}
	}

	// 2) LIKE 兜底（<3 字或 trigram 无命中）
	const like = `%${toHalfwidth(q)}%`;
	const likeRows = db.prepare(
		`SELECT ${cols}
		 FROM article a JOIN doc d ON d.doc_id = a.doc_id
		 WHERE (a.text LIKE ? OR d.title LIKE ?)${clause}
		 ORDER BY d.level, d.title, a.seq LIMIT ?`,
	).all(like, like, ...params, limit);
	if (likeRows.length > 0) return likeRows.map((r) => ({ ...r, match_ratio: null }));

	// 3) 宽松检索：3 字滑窗命中率
	const relaxed = relaxedSearch(db, q, limit, clause, params, cols);
	if (relaxed.length > 0) return relaxed;

	// 4) 概念映射兜底
	return conceptSearch(db, q, limit, clause, params, cols);
}

/** 宽松检索：3 字滑窗，命中率 <20% 判为噪音不返回。 */
function relaxedSearch(db, q, limit, clause, params, cols) {
	const grams = shingles(q, 3);
	if (grams.length === 0) return [];
	const matchExpr = grams.map((g) => `"${g}"`).join(" OR ");
	let cands = [];
	try {
		cands = db.prepare(
			`SELECT ${cols}
			 FROM article_fts
			 JOIN article a ON a.art_id = article_fts.rowid
			 JOIN doc d ON d.doc_id = a.doc_id
			 WHERE article_fts MATCH ?${clause}
			 LIMIT 600`,
		).all(matchExpr, ...params);
	} catch {
		return [];
	}
	const scored = [];
	for (const r of cands) {
		const hay = squeeze(r.text ?? "");
		const hit = grams.reduce((n, g) => (hay.includes(g) ? n + 1 : n), 0);
		if (hit > 0) scored.push({ ratio: hit / grams.length, hit, row: r });
	}
	if (scored.length === 0) return [];
	scored.sort((a, b) => b.ratio - a.ratio || b.hit - a.hit);
	if (scored[0].ratio < 0.20) return [];
	return scored.slice(0, limit).map(({ ratio, hit, row }) => ({
		...row,
		match_ratio: Math.round(ratio * 1000) / 1000,
		match_shingles: hit,
	}));
}

/** 概念映射检索：keyword → 预置条文。 */
function conceptSearch(db, q, limit, clause, params, cols) {
	const ids = db.prepare(
		"SELECT doc_title, art_no, art_sub FROM concept_map WHERE keyword LIKE ? LIMIT 20",
	).all(`%${toHalfwidth(q)}%`);
	if (ids.length === 0) return [];
	const out = [];
	for (const c of ids) {
		out.push(...db.prepare(
			`SELECT ${cols}
			 FROM article a JOIN doc d ON d.doc_id = a.doc_id
			 WHERE d.title LIKE ? AND a.art_no = ?${clause} LIMIT 3`,
		).all(`%${c.doc_title}%`, c.art_no, ...params));
		if (out.length >= limit) break;
	}
	return out.slice(0, limit);
}

/**
 * 取条文（可指定基准日取当时版本）。
 * @param {import("node:sqlite").DatabaseSync} db - 语料库连接。
 * @param {string} docName - 法规名。
 * @param {string|number} artNo - 条号。
 * @param {string} [date] - 基准日 YYYY-MM-DD。
 * @returns {object[]} 条文列表。
 */
export function getArticle(db, docName, artNo, date = undefined) {
	const docs = resolveDoc(db, docName);
	if (docs.length === 0) return [];
	const ref = parseArticleFull(String(artNo));
	const out = [];
	for (const d of docs) {
		if (date) {
			const vs = db.prepare(
				`SELECT * FROM article_version
				 WHERE doc_id=? AND art_no=? AND art_no_sub IS ?
				   AND valid_from <= ? AND (valid_to IS NULL OR valid_to > ?)
				 ORDER BY valid_from DESC LIMIT 1`,
			).all(d.doc_id, ref.art_no, ref.art_no_sub, date, date);
			for (const v of vs) {
				out.push({
					...d,
					ver_id: v.ver_id,
					valid_from: v.valid_from,
					valid_to: v.valid_to,
					version_label: v.version_label,
					text: v.text,
					art_label: ref.art_label,
					art_no: ref.art_no,
					art_no_sub: ref.art_no_sub,
					as_of: date,
				});
			}
		}
		if (out.length === 0) {
			const rows = db.prepare(
				"SELECT * FROM article WHERE doc_id=? AND art_no=? AND art_no_sub IS ?",
			).all(d.doc_id, ref.art_no, ref.art_no_sub);
			for (const a of rows) {
				out.push({ ...d, ...a, as_of: null });
			}
		}
	}
	return out;
}

/**
 * 条文版本链。
 * @param {import("node:sqlite").DatabaseSync} db - 语料库连接。
 * @param {string} docName - 法规名。
 * @param {string|number} artNo - 条号。
 * @returns {object[]} 版本列表（按生效时间升序）。
 */
export function articleHistory(db, docName, artNo) {
	const docs = resolveDoc(db, docName);
	if (docs.length === 0) return [];
	const ref = parseArticleFull(String(artNo));
	return db.prepare(
		`SELECT * FROM article_version
		 WHERE doc_id=? AND art_no=? AND art_no_sub IS ?
		 ORDER BY valid_from ASC`,
	).all(docs[0].doc_id, ref.art_no, ref.art_no_sub);
}

/**
 * 现行有效性判定。
 * @param {import("node:sqlite").DatabaseSync} db - 语料库连接。
 * @param {string} docName - 法规名。
 * @param {string|number} artNo - 条号。
 * @param {string} date - 基准日 YYYY-MM-DD。
 * @returns {object} 判定结果。
 */
export function isValidAt(db, docName, artNo, date) {
	const docs = resolveDoc(db, docName);
	if (docs.length === 0) {
		return {
			status: "未收录",
			reason: `本地库中未收录《${docName}》`,
			doc: null,
			version: null,
		};
	}
	const d = docs[0];
	const docInfo = {
		title: d.title, doc_type: d.doc_type, level: d.level,
		status: d.status, effective_date: d.effective_date,
		issuer: d.issuer, source_url: d.source_url,
	};
	if (d.status === "已废止") {
		return {
			status: "法规已废止",
			reason: `《${d.title}》状态为已废止`,
			doc: docInfo,
			version: null,
		};
	}
	const ref = parseArticleFull(String(artNo));
	if (ref.art_no < 0) {
		return {
			status: "未收录",
			reason: `条号无法解析: ${artNo}`,
			doc: docInfo,
			version: null,
		};
	}
	// 该日在有效区间内的版本
	const v = db.prepare(
		`SELECT * FROM article_version
		 WHERE doc_id=? AND art_no=? AND art_no_sub IS ?
		   AND valid_from <= ? AND (valid_to IS NULL OR valid_to > ?)
		 ORDER BY valid_from DESC LIMIT 1`,
	).get(d.doc_id, ref.art_no, ref.art_no_sub, date, date);
	if (v) {
		return {
			status: "现行有效",
			reason: `版本「${v.version_label || v.valid_from}」在 ${date} 处于有效区间`,
			doc: docInfo,
			version: v,
		};
	}
	// 无版本记录：看条文是否存在 + 法规生效日期
	const a = db.prepare(
		"SELECT * FROM article WHERE doc_id=? AND art_no=? AND art_no_sub IS ?",
	).get(d.doc_id, ref.art_no, ref.art_no_sub);
	if (!a) {
		return {
			status: "未收录",
			reason: `《${d.title}》中未找到 ${ref.art_label || artNo}`,
			doc: docInfo,
			version: null,
		};
	}
	if (d.effective_date && d.effective_date > date) {
		return {
			status: "尚未生效",
			reason: `该法规 ${d.effective_date} 才生效，早于该日期`,
			doc: docInfo,
			version: null,
		};
	}
	return {
		status: "现行有效",
		reason: "本地库未记录版本区间；已收录该条文且法规已生效（未做逐条时效核验）",
		doc: docInfo,
		version: null,
	};
}

/**
 * 语料库统计。
 * @param {import("node:sqlite").DatabaseSync} db - 语料库连接。
 * @returns {object} 统计信息。
 */
export function corpusStats(db) {
	const one = (sql) => Number(db.prepare(sql).get().c ?? 0);
	const byStatus = {};
	for (const r of db.prepare(
		"SELECT status, count(*) c FROM doc GROUP BY status ORDER BY c DESC",
	).all()) {
		byStatus[r.status] = Number(r.c);
	}
	const byType = {};
	for (const r of db.prepare(
		"SELECT doc_type, count(*) c FROM doc GROUP BY doc_type ORDER BY c DESC",
	).all()) {
		byType[r.doc_type] = Number(r.c);
	}
	return {
		docs: one("SELECT count(*) c FROM doc"),
		articles: one("SELECT count(*) c FROM article"),
		versions: one("SELECT count(*) c FROM article_version"),
		fts_rows: one("SELECT count(*) c FROM article_fts"),
		by_status: byStatus,
		by_type: byType,
	};
}

/**
 * 数据源注册表。
 * @param {import("node:sqlite").DatabaseSync} db - 语料库连接。
 * @returns {object[]} 数据源列表。
 */
export function sourceRegistry(db) {
	return db.prepare(
		`SELECT s.source_id, s.robots_policy, s.license_note,
		        count(d.doc_id) AS docs
		 FROM source_registry s LEFT JOIN doc d ON d.source_id = s.source_id
		 GROUP BY s.source_id ORDER BY s.priority`,
	).all();
}
