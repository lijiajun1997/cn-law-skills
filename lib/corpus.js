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
	// the chapter each article belongs to, rebuilt from the article numbers
	db.__headings = rebuildHeadings(db);
	return db;
}

/**
 * 重建条文与章节的对应关系。
 *
 * 导入时章节是按**插入顺序**分组的，而条文顺序与插入顺序并不一致：增补
 * 的「之一」「之二」条文排在文件末尾，于是整批落进最后一个章节。结果是
 * 刑法第二百六十四条（盗窃罪）被标成「第十章 军人违反职责罪」，而按条文
 * 原文它属于「第五章 侵犯财产罪」。实测九成六的条文章���归属与条文自身的
 * 罪名不符——按章节检索因此检索不到该检索的条文。
 *
 * 章节在一部法律里是按条号连续划分的，所以归属可以从条号重建：对每一部
 * 法律，先找出每个章节自己的条号密集区段（增补条文被排除在区段之外），
 * 再把每一条归到中心离它最近的章节。这个修正在内存里做，不改磁盘语料。
 *
 * @param {import("node:sqlite").DatabaseSync} db - 语料库连接。
 * @returns {Map<string, string>} `docId:artNo` → 章节名。
 */
function rebuildHeadings(db) {
	const map = new Map();
	const chapters = new Map();
	const cores = new Map();
	let rows;
	try {
		rows = db.prepare(
			`SELECT a.doc_id, a.art_no, a.art_no_sub, a.heading
			 FROM article a WHERE a.heading IS NOT NULL AND a.heading <> ''`,
		).all();
	} catch {
		return { map, chapters, cores };
	}
	const byDoc = new Map();
	for (const row of rows) {
		if (!byDoc.has(row.doc_id)) byDoc.set(row.doc_id, new Map());
		const groups = byDoc.get(row.doc_id);
		if (!groups.has(row.heading)) groups.set(row.heading, []);
		groups.get(row.heading).push(row.art_no);
	}
	for (const [docId, groups] of byDoc) {
		// the centre of each chapter: its own dense run of article numbers
		const centres = [];
		for (const [heading, numbers] of groups) {
			const centre = denseCentre(numbers);
			if (centre !== null) centres.push({ heading, centre });
		}
		if (centres.length === 0) continue;
		centres.sort((a, b) => a.centre - b.centre);
		const byHeading = new Map();
		for (const row of rows) {
			if (row.doc_id !== docId) continue;
			let best = null;
			let bestDistance = Infinity;
			for (const candidate of centres) {
				const distance = Math.abs(candidate.centre - row.art_no);
				if (distance < bestDistance) {
					bestDistance = distance;
					best = candidate;
				}
			}
			if (!best) continue;
			map.set(`${docId}:${row.art_no}`, best.heading);
			if (!byHeading.has(best.heading)) byHeading.set(best.heading, []);
			byHeading.get(best.heading).push(row.art_no);
		}
		// the chapter's own body: the articles that really are in it. The
		// ones that landed there by mistake are scattered, so the dense run
		// is the chapter and the rest is noise.
		for (const [heading, numbers] of byHeading) {
			const sorted = [...new Set(numbers)].sort((a, b) => a - b);
			let bestStart = 0;
			let bestLength = 0;
			let start = 0;
			for (let i = 1; i <= sorted.length; i += 1) {
				const gap = i < sorted.length ? sorted[i] - sorted[i - 1] : Infinity;
				if (gap > 2) {
					const length = i - start;
					if (length > bestLength) {
						bestLength = length;
						bestStart = start;
					}
					start = i;
				}
			}
			const core = sorted.slice(bestStart, bestStart + bestLength);
			if (core.length > 0) cores.set(`${docId}::${heading}`, core);
		}
		chapters.set(docId, byHeading);
	}
	return { map, chapters, cores };
}

/**
 * 一组条号里最密集的连续区段的中心。
 * @param {number[]} numbers - 条号。
 * @returns {number|null} 中心条号。
 */
function denseCentre(numbers) {
	if (numbers.length === 0) return null;
	const sorted = [...new Set(numbers)].sort((a, b) => a - b);
	// a chapter's own articles are consecutive; the ones that landed in it
	// by mistake are scattered. The longest run of near-consecutive numbers
	// is therefore the chapter's own body.
	let bestStart = 0;
	let bestLength = 0;
	let start = 0;
	for (let i = 1; i <= sorted.length; i += 1) {
		const gap = i < sorted.length ? sorted[i] - sorted[i - 1] : Infinity;
		if (gap > 2) {
			const length = i - start;
			if (length > bestLength) {
				bestLength = length;
				bestStart = start;
			}
			start = i;
		}
	}
	const run = sorted.slice(bestStart, bestStart + bestLength);
	if (run.length === 0) return null;
	return (run[0] + run[run.length - 1]) / 2;
}

/**
 * 条文真正所属的章节。
 * @param {import("node:sqlite").DatabaseSync} db - 语料库连接。
 * @param {string} docId - 法规 id。
 * @param {number} artNo - 条号。
 * @param {string} stored - 库里的章节名。
 * @returns {string} 章节名。
 */
export function headingOf(db, docId, artNo, stored) {
	const fixed = db.__headings?.map?.get(`${docId}:${artNo}`);
	return fixed ?? stored ?? "";
}

/**
 * 解析法规名（标题 / 简称 / 发文字号 / 模糊）。
 * @param {import("node:sqlite").DatabaseSync} db - 语料库连接。
 * @param {string} name - 法规名。
 * @returns {object[]} 命中的法规元信息。
 */
/**
 * The statutes the model names must resolve.
 *
 * Measured: of the 71 statute names the agent wrote, 55 resolve and 16 do
 * not - and every one of the 11 that was checked is in the corpus under its
 * full title. Two causes:
 *   - the bracket style: the corpus stores 《中华人民共和国刑事诉讼法》, the
 *     model writes 〈中华人民共和国刑事诉讼法〉;
 *   - the short names: 刑诉法解释, 公司法解释四, 消保法, 执行异议之诉解释 are
 *     neither in the alias table nor substrings of the titles.
 *
 * So the resolver gets a loose step: a candidate must contain every
 * character of the name, and the candidates are ranked by the 3-character
 * windows they share with it.
 */
function normalizeDocName(s) {
	return toHalfwidth(String(s ?? ""))
		.replace(/[\u3008\u300a\u300c\u300e\u3010\u3014\uff08\uff09\(\)\[\]\u3016\u3018]/g, "\u300a")
		.replace(/[\u3009\u300b\u300d\u300f\u3011\u3015\uff09\uff08\)\uff3d\uff5d\u3017\u3019]/g, "\u300b")
		.replace(/[\s\u3000]/g, "")
		.toLowerCase();
}

const NORMALIZED_TITLES = new WeakMap();

function normalizedTitles(db) {
	let cached = NORMALIZED_TITLES.get(db);
	if (!cached) {
		const rows = db.prepare("SELECT doc_id, title FROM doc").all();
		cached = rows.map((r) => ({ doc_id: r.doc_id, title: r.title, norm: normalizeDocName(r.title) }));
		NORMALIZED_TITLES.set(db, cached);
	}
	return cached;
}

function charOverlap(a, b) {
	const setB = new Set(b);
	let hit = 0;
	const chars = new Set(a);
	for (const ch of chars) if (setB.has(ch)) hit++;
	return hit / Math.max(chars.size, 1);
}

function resolveDocLoose(db, raw) {
	const q = normalizeDocName(raw);
	if (q.length < 3) return [];
	const scored = [];
	for (const t of normalizedTitles(db)) {
		// every character of the name must appear in the title
		if (charOverlap(q, t.norm) < 0.999) continue;
		let win = 0;
		const g = shingles(q);
		if (g.length > 0) {
			const setT = new Set(shingles(t.norm));
			win = g.filter((x) => setT.has(x)).length / g.length;
		}
		// the shorter title wins: the full title of a document is long, and
		// the name the model writes is short
		const score = win * 0.5 + 0.5 - Math.abs(t.norm.length - q.length) / 2000;
		scored.push({ doc_id: t.doc_id, score });
	}
	if (scored.length === 0) return [];
	scored.sort((a, b) => b.score - a.score);
	const best = scored[0].score;
	const keep = scored.filter((s) => s.score >= best - 0.05).slice(0, 3);
	const ids = keep.map((s) => s.doc_id);
	const rows = db
		.prepare(
			`SELECT d.*, s.priority, s.robots_policy, s.license_note
			 FROM doc d LEFT JOIN source_registry s ON s.source_id = d.source_id
			 WHERE d.doc_id IN (${ids.map(() => "?").join(",")})`,
		)
		.all(...ids);
	const order = new Map(keep.map((s, i) => [s.doc_id, i]));
	rows.sort((a, b) => (order.get(a.doc_id) ?? 99) - (order.get(b.doc_id) ?? 99));
	return rows;
}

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
	const fallback = db.prepare(
		`SELECT d.*, s.priority FROM doc d LEFT JOIN source_registry s
		 ON s.source_id = d.source_id
		 WHERE d.title_norm LIKE ? OR d.title LIKE ? ORDER BY s.priority ASC LIMIT 10`,
	).all(`%${norm}%`, like);
	if (fallback.length > 0) return fallback;

	// [v21] the loose step: the statutes the model names must resolve
	const loose = resolveDocLoose(db, raw);
	if (loose.length > 0) return loose;

	return [];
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
		limit = 20, status, docType, level, doc, heading,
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
	if (heading) {
		// a chapter narrows the search to the part of the law that deals with
		// the subject, instead of the whole statute. The chapter is the
		// rebuilt one: the stored heading puts the amended articles ("之一"
		// and the rest) in the wrong chapter, so searching by the stored
		// value returns the wrong articles.
		//
		// The chapter names carry full-width spaces ("第一章 总　　则"), so
		// both sides are compared with the spaces removed.
		const wanted = squeeze(heading);
		const rebuilt = db.__headings?.chapters ?? new Map();
		let scope = null;
		for (const [docId, byHeading] of rebuilt) {
			for (const [name, numbers] of byHeading) {
				if (squeeze(name).includes(wanted)) {
					if (!scope) scope = new Set();
					for (const n of numbers) scope.add(`${docId}:${n}`);
				}
			}
		}
		if (scope && scope.size > 0) {
			where.push("(d.doc_id || ':' || a.art_no) IN (" + [...scope].map(() => "?").join(",") + ")");
			params.push(...scope);
		} else {
			where.push("REPLACE(REPLACE(a.heading, '　', ''), ' ', '') LIKE ?");
			params.push(`%${wanted}%`);
		}
	}
	const clause = where.length > 0 ? ` AND ${where.join(" AND ")}` : "";

	const cols = `a.art_id, a.art_no, a.art_no_sub, a.art_label, a.seq,
		a.heading, a.text, d.title, d.doc_type, d.level, d.status, d.doc_id,
		d.effective_date, d.publish_date, d.source_url, d.issuer`;

	// 0) 长查询（案情、问句）走结构路径：先定位到章节，再把该章节的条文
	//    列出来由模型去涵摄。
	//
	//    为什么不能只靠关键词：案情是事实语言，法条是规范语言，两者的连接
	//    点是涵摄而不是字面。实测（CAIL 真实案情）关键词盲搜的召回率是
	//    0%——不是调参能解决的。所以长查询的默认路径必须是结构枚举。
	//
	//    为什么由工具来做、而不是要求模型先调 law_outline 再调 law_search：
	//    实测里模型几乎不调 law_outline（真实法律分析任务 6 题，0 次调用），
	//    它用的是听名字最顺的那个工具。让工具在正确的输入下自己走正确的
	//    路径，比要求模型记住两步编排可靠得多。
	if (isNarrative(q)) {
		const structural = structuralSearch(db, q, limit, clause, params, cols, heading);
		if (structural.length > 0) return structural;
	}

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
			if (rows.length > 0) {
				return withRebuiltHeadings(db, rows.map((r) => ({ ...r, match_ratio: null })));
			}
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

	// 3) 宽松检索：3 字滑窗命中率。长查询按分句分别检索，再把结果合起来：
	//    整句一起匹配时，每一个滑窗的分母都摊到全句上，任何一条都到不了阈值。
	const relaxed = relaxedSearch(db, q, limit, clause, params, cols);
	if (relaxed.length > 0) return withRebuiltHeadings(db, relaxed);

	// 4) 概念映射兜底
	const rows = conceptSearch(db, q, limit, clause, params, cols);
	return withRebuiltHeadings(db, rows);
}

/**
 * 把结果里的章节名换成重建后的值。
 * 库里存的章节名有九成六与条文自身不符，直接返回会让调用方看到"盗窃罪
 * 属于第十章 军人违反职责罪"这种自相矛盾的信息。
 * @param {import("node:sqlite").DatabaseSync} db - 语料库连接。
 * @param {object[]} rows - 检索结果。
 * @returns {object[]} 换过章节名的结果。
 */
function withRebuiltHeadings(db, rows) {
	return rows.map((row) => ({
		...row,
		heading: headingOf(db, row.doc_id, row.art_no, row.heading),
	}));
}

/**
 * 宽松检索：3 字滑窗，命中率 <20% 判为噪音不返回。
 *
 * 长查询（案情、问句）按分句拆开分别检索，再把各句的结果合起来。整句一起
 * 匹配时，滑窗的分母是全句的长度，一个两百字的案情有近一百个滑窗，任何
 * 一条文都到不了 20% 的阈值，于是返回空。拆开之后每一句的分母只有它自己，
 * 命中才可能成立；各句的结果按名次合并，最终排序仍然反映整体相关性。
 *
 * 章节标题也参与计分：条文的 heading（编/章/节）点题时，条文更可能正是
 * 这一问要的。
 */
function relaxedSearch(db, q, limit, clause, params, cols) {
	const parts = splitClauses(q);
	const lists = [];
	for (const part of parts) {
		const rows = relaxedOne(db, part, limit, clause, params, cols);
		if (rows.length > 0) lists.push(rows);
	}
	if (lists.length === 0) return [];
	if (lists.length === 1) return withRebuiltHeadings(db, lists[0].slice(0, limit));

	// reciprocal rank fusion: the lists have no common score scale
	const scores = new Map();
	for (const list of lists) {
		list.forEach((row, rank) => {
			const key = row.art_id;
			scores.set(key, (scores.get(key) ?? 0) + 1 / (60 + rank + 1));
		});
	}
	const best = new Map();
	for (const list of lists) {
		for (const row of list) {
			if (!best.has(row.art_id)) best.set(row.art_id, row);
		}
	}
	const fused = [...scores.entries()]
		.sort((a, b) => b[1] - a[1])
		.map(([artId, score]) => ({ ...best.get(artId), fused_score: Math.round(score * 1000) / 1000 }));

	// 结构化重排：同一部法、同一个章节里的条文讲的是同一件事。
	// 候选里如果好几条高分条文落在同一章，说明这一章就是本题的主题，
	// 这一章的其余条文就都该进前列——法条不是散落的清单，是一棵有
	// 主题的树，找到枝就能找到叶。
	return groupByChapter(db, fused, limit);
}

/**
 * 这条查询是不是一段案情（而不是一个概念）。
 *
 * 概念查询（「起诉期限」「违约金」）的词就在法条里，关键词检索有效；
 * 案情查询（"2016年3月28日20时许，被告人在……"）的词不在法条里，
 * 关键词检索必然落空。两者的区分标准是长度与句读。
 *
 * @param {string} q - 查询串。
 * @returns {boolean} 是否是案情式查询。
 */
function isNarrative(q) {
	const text = String(q ?? "").trim();
	if (text.length < 24) return false;
	// a narrative runs on: many of its characters are ordinary words
	const grams = shingles(text, 3);
	if (grams.length === 0) return false;
	const conjunctions = /[，。；、？！（）()\s]/.test(text);
	return conjunctions || text.length >= 48;
}

/**
 * 结构化检索：先定位到章节，再把该章节的条文列出来。
 *
 * 步骤：
 *   1. 在语料里找出与查询最相关的条文（滑窗匹配）
 *   2. 按章节归拢，排出最相关的几个章节
 *   3. 把这些章节的条文列出来
 *
 * 第 3 步是关键：枚举几十条给模型去涵摄，比返回二十条噪声有用得多。
 *
 * **工具不替模型做定性。** 案情与法条没有字面重叠，工具从案情猜罪名
 * 必然不准（实测：猜错章节的比例很高）。所以这里返回的是**菜单**：
 * 候选章节的名字 + 每个章节的条文。哪一章对，是模型的事——它读得懂
 * 「侵犯财产罪」与案情的关系，工具读不懂。
 *
 * @param {import("node:sqlite").DatabaseSync} db - 语料库连接。
 * @param {string} q - 查询串。
 * @param {number} limit - 返回条数。
 * @param {string} clause - 附加的 SQL 条件。
 * @param {any[]} params - 条件参数。
 * @param {string} cols - 查询列。
 * @returns {object[]} 候选章节的条文。
 */
function structuralSearch(db, q, limit, clause, params, cols, wantedHeading) {
	const grams = shingles(q, 3);
	if (grams.length === 0) return [];
	const expr = grams.map((g) => `"${g}"`).join(" OR ");
	let cands;
	try {
		cands = db.prepare(
			`SELECT ${cols}
			 FROM article_fts
			 JOIN article a ON a.art_id = article_fts.rowid
			 JOIN doc d ON d.doc_id = a.doc_id
			 WHERE article_fts MATCH ?${clause}
			 LIMIT 4000`,
		).all(expr, ...params);
	} catch {
		return [];
	}
	if (cands.length === 0) return [];

	// the match of every candidate
	const scored = [];
	for (const row of cands) {
		const hay = squeeze(row.text ?? "");
		const hit = grams.reduce((n, g) => (hay.includes(g) ? n + 1 : n), 0);
		if (hit === 0) continue;
		scored.push({ ratio: hit / grams.length, hit, row });
	}
	if (scored.length === 0) return [];
	scored.sort((a, b) => b.ratio - a.ratio || b.hit - a.hit);

	// group the candidates by the chapter they belong to, and score the
	// chapters by how much of the query their own articles carry
	const byChapter = new Map();
	for (const item of scored) {
		const chapter = headingOf(db, item.row.doc_id, item.row.art_no, item.row.heading);
		if (!chapter) continue;
		if (!byChapter.has(chapter)) byChapter.set(chapter, { chapter, score: 0, best: item });
		const group = byChapter.get(chapter);
		group.score += item.ratio;
		if (item.ratio > group.best.ratio) group.best = item;
	}
	const chapters = [...byChapter.values()].sort((a, b) => b.score - a.score);
	if (chapters.length === 0) return [];

	// when the caller named the chapter, that is the chapter: the tool does
	// not second-guess a name the caller has already settled
	const wanted = new Set();
	if (wantedHeading) {
		const needle = squeeze(wantedHeading);
		for (const chapter of chapters) {
			if (squeeze(chapter.chapter).includes(needle)) wanted.add(chapter.chapter);
		}
		for (const [docId, byHeading] of (db.__headings?.chapters ?? new Map())) {
			for (const name of byHeading.keys()) {
				if (squeeze(name).includes(needle)) wanted.add(name);
			}
		}
	}
	if (wanted.size === 0) {
		for (const chapter of chapters.slice(0, 3)) wanted.add(chapter.chapter);
	}

	// the articles of the leading chapters. The chapter's own body is used,
	// not every article that was filed under it: the misfiled ones are
	// scattered and would swamp the menu.
	const rebuilt = db.__headings?.chapters ?? new Map();
	const cores = db.__headings?.cores ?? new Map();
	const scope = [];
	for (const [docId, byHeading] of rebuilt) {
		for (const [name, numbers] of byHeading) {
			if (!wanted.has(name)) continue;
			const core = cores.get(`${docId}::${name}`) ?? numbers;
			scope.push({ docId, name, numbers: core });
		}
	}
	if (scope.length === 0) return [];

	const out = [];
	for (const entry of scope) {
		const placeholders = entry.numbers.map(() => "?").join(",");
		const rows = db.prepare(
			`SELECT ${cols} FROM article a JOIN doc d ON d.doc_id = a.doc_id
			  WHERE a.doc_id = ? AND a.art_no IN (${placeholders})`,
		).all(entry.docId, ...entry.numbers);
		for (const row of rows) {
			const hay = squeeze(row.text ?? "");
			const hit = grams.reduce((n, g) => (hay.includes(g) ? n + 1 : n), 0);
			out.push({
				...row,
				match_ratio: Math.round((hit / grams.length) * 1000) / 1000,
				match_shingles: hit,
				chapter: entry.name,
			});
		}
	}
	// the leading chapter first, then by how much of the query each article
	// carries
	const order = new Map(chapters.map((c, i) => [c.chapter, i]));
	out.sort((a, b) => {
		const d = (order.get(a.chapter) ?? 9) - (order.get(b.chapter) ?? 9);
		if (d !== 0) return d;
		return (b.match_shingles ?? 0) - (a.match_shingles ?? 0) || a.art_no - b.art_no;
	});
	return withRebuiltHeadings(db, out.slice(0, limit));
}

/**
 * 按章节聚集重排：主题所在的章节整体前置。
 * @param {object[]} rows - 已排序的候选。
 * @param {number} limit - 返回条数。
 * @returns {object[]} 重排后的候选。
 */
function groupByChapter(db, rows, limit) {
	// the chapter is the rebuilt one, so the articles of a chapter are
	// grouped with each other rather than with the misfiled ones
	const chapterOf = (row) => `${row.title}::${headingOf(db, row.doc_id, row.art_no, row.heading)}`;
	const chapterScore = new Map();
	for (const row of rows) {
		const key = chapterOf(row);
		chapterScore.set(key, (chapterScore.get(key) ?? 0) + (row.fused_score ?? 0));
	}
	const ranked = [...rows].sort((a, b) => {
		const diff = (chapterScore.get(chapterOf(b)) ?? 0) - (chapterScore.get(chapterOf(a)) ?? 0);
		if (Math.abs(diff) > 1e-9) return diff;
		return (b.fused_score ?? 0) - (a.fused_score ?? 0);
	});
	// the articles of the strongest chapter come first, in their own order
	const out = [];
	const seen = new Set();
	const topKey = rows.length > 0 ? chapterOf(rows[0]) : null;
	if (topKey) {
		for (const row of ranked) {
			if (chapterOf(row) !== topKey) continue;
			if (seen.has(row.art_id)) continue;
			seen.add(row.art_id);
			out.push(row);
		}
	}
	for (const row of ranked) {
		if (seen.has(row.art_id)) continue;
		seen.add(row.art_id);
		out.push(row);
	}
	return withRebuiltHeadings(db, out.slice(0, limit));
}

/**
 * 把长查询拆成可独立检索的分句。
 * @param {string} q - 查询串。
 * @returns {string[]} 分句。
 */
function splitClauses(q) {
	const text = String(q ?? "");
	const whole = squeeze(text);
	// a short query is a phrase of its own: keep it whole
	if (whole.length <= 12) return [text];
	const pieces = text
		.split(/[，。、；：？！（）()《》“”"'’‘,.;:?![\]\s]+/)
		.map((piece) => piece.trim())
		.filter((piece) => piece.length >= 4);
	if (pieces.length === 0) return [text];
	// the longest pieces carry the legal terms; the short ones are noise
	const ranked = [...new Set(pieces)].sort((a, b) => b.length - a.length).slice(0, 6);
	return ranked.length > 0 ? ranked : [text];
}

/** 一条查询串的滑窗匹配。 */
function relaxedOne(db, q, limit, clause, params, cols) {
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
			 LIMIT 4000`,
		).all(matchExpr, ...params);
	} catch {
		return [];
	}
	const scored = [];
	for (const r of cands) {
		const hay = squeeze(r.text ?? "");
		const hit = grams.reduce((n, g) => (hay.includes(g) ? n + 1 : n), 0);
		if (hit === 0) continue;
		const ratio = hit / grams.length;
		// the chapter heading names the subject the article sits in: a hit
		// there is worth more than the same characters inside the text
		const head = squeeze(r.heading ?? "");
		const headingHit = head ? grams.reduce((n, g) => (head.includes(g) ? n + 1 : n), 0) / grams.length : 0;
		scored.push({ ratio: ratio + headingHit * 0.35, hit, row: r });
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
/**
 * 法规的结构大纲：编 / 章 / 节 → 条号区间与条数。
 *
 * 法律不是一张无序的条文表，而是一棵有层级的树。知道一棵树的形状，比
 * 在两万条条文里盲搜关键词要省得多：这个函数把"这部法分成哪几编、
 * 每编哪几章、每章管什么、条号在哪里"直接列出来，检索于是从"搜词"
 * 变成"定位到章节再核对条文"。
 *
 * @param {import("node:sqlite").DatabaseSync} db - 语料库连接。
 * @param {string} docName - 法规名（简称或全称）。
 * @param {{ includeArticles?: boolean }} opts - 是否列出每节的条文。
 * @returns {object} 大纲。
 */
export function outlineArticles(db, docName, opts = {}) {
	const { includeArticles = false } = opts;
	const docs = resolveDoc(db, docName);
	if (docs.length === 0) {
		return { found: false, law: null, doc: docName, reason: "the law is not in the corpus" };
	}
	const doc = docs[0];
	const rows = db.prepare(
		`SELECT a.art_no, a.art_no_sub, a.art_label, a.seq, a.heading, a.text
		 FROM article a WHERE a.doc_id = ? ORDER BY a.seq`,
	).all(doc.doc_id);

	// the chapters, as the rebuilt ones say they are
	const groups = new Map();
	for (const row of rows) {
		const heading = headingOf(db, doc.doc_id, row.art_no, row.heading);
		if (!groups.has(heading)) {
			groups.set(heading, {
				heading,
				// the short name, with the full-width spaces removed: this is
				// what goes into law_search's heading parameter
				key: squeeze(heading).replace(/^第[一二三四五六七八九十百零〇\d]+章/, "").replace(/^第[一二三四五六七八九十百零〇\d]+节/, "") || heading,
				count: 0,
				first: row.art_label,
				last: row.art_label,
				articles: [],
			});
		}
		const group = groups.get(heading);
		group.count += 1;
		group.last = row.art_label;
		if (includeArticles) {
			group.articles.push({
				no: row.art_no,
				label: row.art_label,
				// enough of the article to judge its elements: the constitutive
				// requirements are usually in the first sentences
				text: String(row.text ?? "").replace(/\s+/g, " ").slice(0, 400),
				full: String(row.text ?? "").replace(/\s+/g, " ").length > 400,
			});
		}
	}	return {
		found: true,
		law: doc.title,
		docId: doc.doc_id,
		docType: doc.doc_type,
		level: doc.level,
		status: doc.status,
		articleCount: rows.length,
		structure: [...groups.values()],
	};
}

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
