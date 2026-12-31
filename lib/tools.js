/**
 * Agent 工具层 —— 把技能包里的确定性能力做成可直接调用的工具。
 *
 * 设计目标：**Agent 不该为"怎么跑脚本"花掉任何一轮工具调用。**
 *
 * 之前 Agent 要查一条法条，得先：找 Python 解释器 → 找脚本绝对路径 →
 * 记住 --db 参数 → 处理 PowerShell 不支持 && → 处理中文输出编码。
 * 五轮工具调用才轮到正事。现在一次 `law_lookup(...)` 就出结果。
 *
 * 分工：
 *   - 法条检索 / 取条 / 有效性 / 版本链 → lib/corpus.js（Node 原生 sqlite，
 *     无子进程、无 PATH 依赖、无编码问题）
 *   - 引用核验 / 期限与利息计算 / 交付前检查 → 调用本包 Python 脚本
 *     （这些逻辑复杂且已验证，不重复实现；解释器路径由本模块自动探测）
 *
 * 所有工具都返回结构化 JSON，Agent 拿到的就是答案本身。
 */

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
	articleHistory,
	corpusStats,
	getArticle,
	isValidAt,
	openCorpus,
	resolveDoc,
	outlineArticles,
	searchArticles,
	sourceRegistry,
} from "./corpus.js";

/** 本包 assets 根目录。 */
const ASSETS = fileURLToPath(new URL("../assets/", import.meta.url));

/** 语料脚本路径。 */
const CNLAW = join(ASSETS, "cn-law-corpus", "scripts", "cnlaw.py");

/** 实务工具脚本路径。 */
const PRACTICE = join(ASSETS, "cn-law-practice", "scripts", "practice_tools.py");

/** 证据工具脚本路径。 */
const EVIDENCE = join(ASSETS, "cn-law-practice", "scripts", "evidence_tools.py");

/* ────────────────────── 解释器与脚本调用 ────────────────────── */

/**
 * 探测可用的 Python 解释器。
 *
 * 顺序：本包设置 → 环境变量 → DSH 自带运行时 → PATH 上的 python/py。
 * 探测结果缓存，避免每次调用都走一遍文件系统。
 *
 * @returns {Promise<string|undefined>} 解释器路径或可执行名。
 */
let pythonPromise;
export function detectPython() {
	if (pythonPromise === undefined) {
		pythonPromise = (async () => {
			if (process.env.CN_LAW_PYTHON) return process.env.CN_LAW_PYTHON;
			// DSH 自带运行时（随应用安装）
			const runtimeRoot = join(homedir(), ".dsh", "dsh-runtimes");
			try {
				const { readdir } = await import("node:fs/promises");
				const dirs = await readdir(runtimeRoot, { withFileTypes: true });
				for (const d of dirs) {
					if (!d.isDirectory()) continue;
					const exe = join(
						runtimeRoot, d.name, "dependencies", "python",
						process.platform === "win32" ? "python.exe" : "bin/python",
					);
					if (existsSync(exe)) return exe;
				}
			} catch {
				// 没有运行时目录，继续找 PATH
			}
			return process.platform === "win32" ? "python" : "python3";
		})();
	}
	return pythonPromise;
}

/**
 * 执行 Python 脚本并解析 JSON 输出。
 * @param {string} script - 脚本绝对路径。
 * @param {string[]} args - 参数。
 * @param {object} [opts] - 选项。
 * @param {string} [opts.input] - 标准输入内容。
 * @param {AbortSignal} [opts.signal] - 取消信号。
 * @param {number} [opts.timeoutMs] - 超时。
 * @returns {Promise<unknown>} 解析后的 JSON。
 */
export async function runJson(script, args, opts = {}) {
	const { input, signal, timeoutMs = 120_000, allowNonZero = false, python: pythonOverride } = opts;
	const python = pythonOverride ?? await detectPython();
	return new Promise((resolve, reject) => {
		let child;
		try {
			child = spawn(python, [script, ...args], {
				windowsHide: true,
				stdio: ["pipe", "pipe", "pipe"],
				env: { ...process.env, PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" },
			});
		} catch (error) {
			reject(error);
			return;
		}
		let stdout = "";
		let stderr = "";
		let done = false;
		const finish = (fn, value) => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			signal?.removeEventListener("abort", onAbort);
			fn(value);
		};
		const onAbort = () => {
			try { child.kill(); } catch { /* 已退出 */ }
			finish(reject, Object.assign(new Error("已取消"), { name: "AbortError" }));
		};
		const timer = setTimeout(() => {
			try { child.kill(); } catch { /* 已退出 */ }
			finish(reject, new Error(`脚本超时（${Math.round(timeoutMs / 1000)} 秒）`));
		}, timeoutMs);
		if (signal?.aborted) { onAbort(); return; }
		signal?.addEventListener("abort", onAbort, { once: true });
		child.stdout.setEncoding("utf8");
		child.stderr.setEncoding("utf8");
		child.stdout.on("data", (c) => { stdout += c; });
		child.stderr.on("data", (c) => { stderr += c; });
		child.on("error", (error) => finish(reject, error));
		child.on("close", (code) => {
			// 质量检查类脚本用退出码表达「查出了问题」，不是运行失败。
			if (code !== 0 && !allowNonZero) {
				const detail = (stderr || stdout || "").trim().slice(0, 600);
				finish(reject, new Error(`脚本退出码 ${code}：${detail || "无输出"}`));
				return;
			}
			try {
				finish(resolve, parseJsonLoose(stdout));
			} catch (error) {
				finish(reject, new Error(`脚本输出无法解析：${error.message}`));
			}
		});
		child.stdin.on("error", () => {});
		if (input !== undefined) child.stdin.end(input, "utf8");
		else child.stdin.end();
	});
}

/** 本地日期 YYYY-MM-DD（toISOString 是 UTC，北京时间 0–8 点会差一天）。 */
export function localToday(now = new Date()) {
	const pad = (n) => String(n).padStart(2, "0");
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** 容忍前后夹杂非 JSON 行的解析。 */
function parseJsonLoose(text) {
	const trimmed = text.trim();
	try {
		return JSON.parse(trimmed);
	} catch {
		const starts = ["{", "["].map((c) => {
			const i = trimmed.indexOf(c);
			return i < 0 ? Number.POSITIVE_INFINITY : i;
		});
		const start = Math.min(...starts);
		const end = Math.max(trimmed.lastIndexOf("}"), trimmed.lastIndexOf("]"));
		if (Number.isFinite(start) && end > start) {
			return JSON.parse(trimmed.slice(start, end + 1));
		}
		throw new Error("没有可解析的 JSON");
	}
}

/** 语料库连接（惰性打开；失败时清除缓存，下次调用重试）。 */
let dbPromise;
function getDb() {
	if (dbPromise === undefined) {
		const pending = (async () => openCorpus())();
		dbPromise = pending;
		// 失败后清除缓存。注意：重置必须发生在外层赋值完成之后（微任务时机）——
		// 若在 async 函数体内同步重置，会被随后的 dbPromise = pending 赋值覆盖，
		// 导致失败被永久缓存、后续调用永远拿到同一个 rejected promise。
		pending.catch(() => {
			if (dbPromise === pending) dbPromise = undefined;
		});
	}
	return dbPromise;
}

/* ────────────────────── 检索预算（机制，不是指令） ────────────────────── */

/**
 * The retrieval budget, enforced here rather than asked for in the skill text.
 *
 * The skill text can say "search at most N times", and the model can still
 * search forty times: an instruction is a wish, a mechanism is a limit. The
 * observed cost of the wish: on the hard questions the agent's own context
 * grew past 100k tokens (the tool results pile up), which fills the engine's
 * KV pool and leaves the next request waiting for room that cannot appear.
 *
 * So the corpus tools count their calls per session (exec.agent.id) and, once
 * the budget is spent, they return a short notice instead of more text: the
 * agent has to decide with what it already has, which is what a lawyer does
 * with the sources at hand.
 *
 * The budget is per session and it is configurable:
 *   CN_LAW_TOOL_BUDGET   the number of corpus calls per session (default 12)
 */
const BUDGET_DEFAULT = 12;
const budgetState = new Map(); // the session id -> { calls, spent: bool }

function budgetLimit() {
	const raw = Number(process.env.CN_LAW_TOOL_BUDGET);
	return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : BUDGET_DEFAULT;
}

function sessionKey(exec) {
	return String(exec?.agent?.id ?? exec?.sessionId ?? "default");
}

/**
 * Charge one call to the session's budget.
 * Returns null when the call is allowed, or the notice to return instead.
 */
function chargeBudget(exec, toolName) {
	const key = sessionKey(exec);
	const limit = budgetLimit();
	let st = budgetState.get(key);
	if (!st) {
		st = { calls: 0 };
		budgetState.set(key, st);
	}
	if (st.calls >= limit) {
		return {
			budget: "spent",
			limit,
			calls: st.calls,
			tool: toolName,
			notice:
				`本次会话的检索预算已用尽（${limit} 次）。不要再调用检索类工具。`
				+ `请立即基于已经取到的条文作答，最后一行给出「答案：X」（多选题写全部成立的字母）；`
				+ `若某条文尚未核验，在答案里标注 [待核验]。`,
		};
	}
	st.calls += 1;
	return null;
}

/* ────────────────────── 输出渲染 ────────────────────── */

const textRender = (args, value) => [{
	type: "text",
	text: typeof value === "string" ? value : JSON.stringify(value, null, 2),
}];

/** 法规的章节目录：这部法分成哪几章，每章多少条。 */
function lawOutline(db, docName) {
	const outline = outlineArticles(db, docName, { includeArticles: false });
	if (!outline.found) return null;
	return outline.structure.map((s) => ({
		chapter: s.heading,
		key: s.key,
		count: s.count,
		from: s.first,
		to: s.last,
	}));
}

/** 把检索命中整理成 Agent 易读的形状。 */function shapeHits(rows) {
	return rows.map((r) => ({
		law: r.title,
		article: r.art_label,
		status: r.status,
		docType: r.doc_type,
		level: r.level,
		effectiveDate: r.effective_date,
		heading: r.heading ?? "",
		text: r.text ?? "",
		matchRatio: r.match_ratio ?? null,
		sourceUrl: r.source_url ?? "",
	}));
}

/**
 * 废止告警：命中的法规已废止时，把这件事说在结果的最前面。
 *
 * 检索结果里本来就有 status 字段，模型看得见「已废止」——但它不会因此停下：
 * 实测在一道刑事再审的题上，agent 连着八轮在这部废止的《刑诉法解释》（2012版，
 * 现行是 2021 版，条号完全不同）里换词重搜，把检索预算耗尽也没找到现行条文。
 *
 * 所以这里不是「再多给一个字段」，而是把结论提到最前面，并给出可执行的下一步：
 * 换法规名（加年份）或改用法条本身。
 */
function abolishedWarning(rows) {
	const bad = rows.filter((r) => String(r.status ?? "").includes("废止"));
	if (!bad.length) return null;
	const names = [...new Set(bad.map((r) => r.title))];
	const stillValid = rows.filter((r) => !String(r.status ?? "").includes("废止"));
	return {
		abolished: names,
		hits: bad.length,
		text:
			`⚠ 本次命中有 ${bad.length} 条来自已废止的法规：${names.join("、")}。`
			+ (stillValid.length
				? `另有 ${stillValid.length} 条命中现行法规。`
				: "本次命中全部来自废止法规。")
			+ "废止文本只能用于了解沿革，**不能作为现行依据，也不能沿用它的条号**"
			+ "（同一文件的现行版本条号可能完全不同）。"
			+ "不要在这部废止法规里换词继续搜：请换法规名（加年份或「现行」）"
			+ "，或直接检索该问题所依据的法律条文本身。",
	};
}

/**
 * The reminder every corpus tool carries.
 *
 * The measurement (75 bar-exam multiple-choice questions, the same model and
 * budget) says where the agent with the corpus loses: 35 of its 49 wrong
 * answers have no per-option verdict at all, 9 contradict their own analysis
 * (it judged B correct and answered A), 15 include an option it never
 * analysed. The step that fails is the subsumption, not the retrieval - so the
 * reminder sits where the agent holds the provisions and reads the rule
 * again.
 */
const HOW_TO_ANSWER = [
	"**作答**：",
	"1. 拿不准的条文先 law_lookup 核对原文；不要凭记忆写条号。",
	"2. 逐项想清楚，最后一行写「答案：X」（多选题写全部成立的字母）。",
	"3. 本条例题是**多选题**：答案通常有 2～4 个选项成立。",
	"   如果你只得出 1 个选项，请把其余选项再与条文要件核对一遍（但不要为了凑数硬选）。",
	"4. 条文里出现某个词 ≠ 这个选项成立 —— 看的是要件与命题是否对得上。",
	"5. **写法律分析（非选择题）时**：先在「定罪依据」里只列与罪名**直接对应**的条文（通常 1 条）；",
	"   共犯、自首、时效、程序等其他条文可作分析说明，但不要当作「定罪依据」并列；",
	"   不要把检索到的所有相关条文都堆进结论。",
].join("\n");

/* ────────────────────── 工具注册 ────────────────────── */

/**
 * 注册全部法务工具。
 * @param {object} ctx - Cordis 上下文。
 */
export function registerTools(ctx) {
	const tools = ctx.get("tools");
	if (tools === undefined) {
		ctx.logger?.warn?.("cn-law-skills: tools 服务不可用，跳过工具注册");
		return;
	}

	/* ── 法条检索 ── */
/**
 * The option check: what the corpus has for each option.
 *
 * The measured failure (75 bar-exam multiple-choice questions, the same model
 * and budget): the agent ruled out an option in 46% of the cases without any
 * provision beside the ruling, and the false negatives (an option that was
 * actually right) reached 58 against 134 true positives - the ratio 2.31,
 * below the 2.55 of the version before the per-option discipline was added.
 *
 * The mechanism: per option, report what the corpus has - the provisions that
 * correspond to it, and whether it has anything at all. Facts only; it never
 * says whether an option is right. "There is no provision for this option"
 * becomes machine-checkable, and "this option does have a provision" turns an
 * unfounded exclusion into a grounded one.
 */
/**
 * Split an option into the legal phrases worth searching.
 *
 * The corpus matches on 3-character windows and the denominator is the whole
 * query, so a full sentence's ratio collapses (measured: the sentence
 * "...可以约定...支付一定数额的违约金" matched an unrelated administrative
 * regulation at 0.294, while "违约责任" hits 民法典第872条 exactly). So the
 * option is cut into its clauses and the ones that read like law are searched.
 */
function optionSegments(text) {
	const parts = String(text)
		.split(/[，,。；;：:、（）()「」""''《》\s]+/)
		.map((s) => s.trim())
		// The length filter was >= 5, which threw away exactly the terms that
		// hit: "逾期付款" is four characters and it hits an article exactly.
		.filter((s) => s.length >= 2);
	if (parts.length === 0) return [String(text).trim()].filter(Boolean);
	// the legal-sounding parts first: the ones with the normative words
	const LEGAL = /(应当|可以|不得|不��|承担|赔偿|违约|责任|效力|成立|适用|无效|撤销|履行|时效|管辖|上诉|执行|没收|排除|限制)/;
	const scored = parts.map((p, i) => ({ p, s: (LEGAL.test(p) ? 1000 : 0) + p.length - i }));
	scored.sort((a, b) => b.s - a.s);
	return scored.slice(0, 3).map((x) => x.p);
}

function optionCheck(db, options, opts) {
	const out = [];
	for (const raw of options) {
		const text = String(raw ?? "").trim();
		if (!text) {
			out.push({ option: raw, hits: 0, bestMatch: 0, provisions: [], note: "选项为空，没有可检索的内容。" });
			continue;
		}
		const segments = optionSegments(text);
		const seen = new Set();
		const merged = [];
		for (const seg of segments) {
			for (const r of searchArticles(db, seg, {
				limit: Math.min(Math.max(Number(opts?.limitPerOption ?? 3), 1), 10),
				doc: opts?.doc,
				docType: opts?.docType,
				level: opts?.level,
				status: opts?.status,
			})) {
				const key = `${r.doc_id ?? r.doc_title ?? ""}:${r.art_no ?? ""}`;
				if (seen.has(key)) continue;
				seen.add(key);
				merged.push(r);
			}
		}
		// the best match first; a null ratio means an exact phrase match
		merged.sort((a, b) => {
			const ra = a.match_ratio === null ? 1 : a.match_ratio;
			const rb = b.match_ratio === null ? 1 : b.match_ratio;
			return rb - ra;
		});
		const best = merged.length ? (merged[0].match_ratio === null ? 1 : merged[0].match_ratio) : 0;
		const strong = merged.filter((r) => r.match_ratio === null || r.match_ratio >= 0.55);
		out.push({
			option: text,
			searchedPhrases: segments,
			hits: merged.length,
			strongHits: strong.length,
			bestMatch: Math.round(best * 1000) / 1000,
			provisions: merged.slice(0, 3).map((r) => ({
				law: r.doc_title ?? r.title ?? "",
				article: r.art_no ?? "",
				text: String(r.text ?? "").slice(0, 160),
				status: r.status ?? "",
				match: r.match_ratio,
			})),
			note: strong.length
				? "语料里找到了对应条文。"
				: merged.length
					? "语料里只有弱匹配的条文，请核对原文。"
					: "语料里没有找到对应条文。",
		});
	}
	return out;
}

/**
 * The two-step retrieval, inside the tool.
 *
 * The measurement: the articles the agent cited come back from a search with
 * the expected option's own text in 27% of the questions it answered wrongly,
 * against 50% of the ones it answered right - so the retrieval separates the
 * right from the wrong, and it is the bottleneck. The two-step method is
 * already in the skill text ("locate the chapter, then enumerate it"), but
 * the agent has to do it by hand, and the hand work is where it goes wrong:
 * the tool returned 6-12 articles and the one it needed was not among the
 * first.
 *
 * So the tool does it: for a narrative query with a statute given, it reads
 * the statute's table of contents, picks the chapter whose name matches the
 * narrative best, and enumerates that chapter's articles.
 *
 * The method's own measured effect (CAIL 2018, 32,508 real cases): the keyword
 * blind search recalls 0%, the two-step method 68%.
 */
async function twoStepArticles(db, query, opts) {
	const outline = outlineArticles(db, opts.doc, { includeArticles: false });
	if (!outline.found || !outline.structure || outline.structure.length === 0) return null;
	const q = String(query ?? "");
	// the chapters, scored by the 3-character windows they share with the query
	const scored = outline.structure.map((ch) => {
		const name = String(ch.heading ?? ch.key ?? "");
		let score = 0;
		for (let i = 0; i + 3 <= name.length; i++) {
			if (q.includes(name.slice(i, i + 3))) score++;
		}
		return { chapter: ch, score };
	});
	scored.sort((a, b) => b.score - a.score);
	const best = scored[0];
	if (!best || best.score === 0) return null;
	const rows = searchArticles(db, q, {
		limit: Math.min(Math.max(Number(opts.limit ?? 10), 1), 50),
		status: opts.status,
		docType: opts.docType,
		level: opts.level,
		doc: opts.doc,
		heading: best.chapter.heading ?? best.chapter.key,
	});
	if (!rows || rows.length === 0) return null;
	return { chapter: best.chapter.heading ?? best.chapter.key, score: best.score, rows };
}

/**
 * What the search actually did, said back to the agent.
 *
 * The agent's own retrieval queries (captured from the event stream) show two
 * silent failures:
 *   law_search {"doc": "买卖合同", ...}     -> 3 hits from two judicial
 *       interpretations at a 0.5 match ratio; the agent is never told that
 *       "买卖合同" is not a statute at all.
 *   law_search {"doc": "买卖合同纠纷司法解释", ...} -> 0 hits, and nothing
 *       says why.
 *
 * The agent reads "3 hits" or "0 hits" and moves on. The corpus knows what
 * happened and throws it away. This puts it back.
 */
function searchFacts(db, args, rows, structure) {
	const facts = {};
	const q = String(args.query ?? "").trim();

	// 1. what the statute name was resolved to
	if (args.doc) {
		const resolved = resolveDoc(db, args.doc);
		const titles = [];
		for (const r of rows) {
			const t = r.doc_title ?? r.title ?? "";
			if (t && !titles.includes(t)) titles.push(t);
		}
		facts.docResolved = {
			query: String(args.doc),
			inCorpus: resolved && resolved.found ? resolved.law : null,
			statutesHit: titles,
			note: titles.length === 0
				? "库中没有匹配这个名称的法规。"
				: titles.length > 1
					? "你说的法规名匹配到了多部，条文来自这些："
					: "条文来自：",
		};
	}

	// 2. the zero hit
	if (!rows || rows.length === 0) {
		facts.zeroHit = {
			query: q,
			note: "这次检索没有任何命中。",
			advice: [
				"换一种表达再检索一次（用法条的原话，不要用抽象概念名）；",
				"如果仍然没有，换一个层级（先定法规再在法规内搜，或先看章节目录）；",
				"仍然没有，就不要再检索了——按你已有的知识作答，并标注 [待核验]。",
				"不要反复改写检索式，也不要改用联网检索：本地语料没有的，就是没有依据。",
			].join("\n"),
		};
	}

	// 3. the weak matches: every hit below the reliable threshold
	const weak = (rows || []).filter((r) => r.match_ratio !== null && r.match_ratio < 0.55);
	if (rows && rows.length > 0 && weak.length === rows.length) {
		facts.weakMatches = {
			ratio: rows[0].match_ratio,
			note: "所有命中都是弱匹配（3 字滑窗命中率低于 55%），**不能直接作为依据**：请核对原文是否真的支持你的问题；或者改用法条的原话重新检索。",
		};
	}

	// 4. the chapter, when the tool picked one by itself
	if (structure && structure.length > 0 && args.doc) {
		facts.structureAvailable = true;
	}
	return facts;
}

/**
 * The query the model wrote is often in the language of a lawyer (the facts,
 * the abstract concept); the corpus matches on the law's own words.
 *
 * Measured on the agent's own queries:
 *   the abstract concept ("逾期付款 损失 赔偿 计算")    5 hits, the best 0.50
 *   the law's own wording ("当事人一方不履行合同义务")   an exact hit: 民法典第577条
 *
 * So the tool re-searches with the query's legal phrases when every hit came
 * back weak, and merges the results. The skill text says "use the law's
 * words"; it is ignored, like every other instruction in a skill text - so
 * the tool does the rewriting.
 *//**
 * The two things that silently cost the recall, and what the tool does about
 * them.
 *
 * Measured on the agent's own retrieval call
 * (law_search {"doc": "买卖合同", "query": "逾期付款 损失 赔偿 计算"}):
 *
 *   - "买卖合同" is not a statute. The corpus silently matched it to two
 *     judicial interpretations, and the statute that actually holds the
 *     rule (民法典第577条) was **excluded by the doc filter**. No amount of
 *     rewriting the query inside that filter can bring it back.
 *   - the query is in the language of a lawyer ("损失", "计算"); the corpus
 *     matches on the law's own words. The law's wording ("当事人一方不履行
 *     合同义务") hits 民法典第577条 exactly.
 *
 * So the tool: drops a doc filter that did not resolve to one statute, and
 * re-searches with the query's legal phrases when every hit is weak.
 *
 * The skill text says "use the law's words" and "resolve the statute first";
 * both are ignored, like every other instruction in a skill text - so the
 * tool does them.
 */
function repairSearch(db, query, opts, rows, docAmbiguous) {
	const q = String(query ?? "").trim();
	const repairs = [];
	let extra = [];

	// 1. the doc filter that did not resolve to one statute
	if (docAmbiguous) {
		const withoutDoc = searchArticles(db, q, {
			limit: Math.min(Math.max(Number(opts.limit ?? 10), 1), 50),
			status: opts.status,
			docType: opts.docType,
			level: opts.level,
		});
		const seen = new Set(rows.map((r) => `${r.doc_id ?? ""}:${r.art_no ?? ""}`));
		const fresh = withoutDoc.filter((r) => !seen.has(`${r.doc_id ?? ""}:${r.art_no ?? ""}`));
		if (fresh.length > 0) {
			repairs.push(`去掉 doc 限定（你说的「${opts.doc}」不是一部法规）后新增 ${fresh.length} 条`);
			extra = extra.concat(fresh);
		}
	}

	// 2. the query in the language of a lawyer
	const solid = rows.filter((r) => r.match_ratio === null || r.match_ratio >= 0.55);
	const allWeak = (rows.length > 0 && solid.length === 0);
	if (allWeak && q.length >= 8) {
		const phrases = optionSegments(q);
		const seen = new Set(rows.map((r) => `${r.doc_id ?? ""}:${r.art_no ?? ""}`));
		for (const phrase of phrases) {
			for (const r of searchArticles(db, phrase, {
				limit: Math.min(Math.max(Number(opts.limit ?? 10), 1), 50),
				status: opts.status,
				docType: opts.docType,
				level: opts.level,
				doc: docAmbiguous ? undefined : opts.doc,
			})) {
				const key = `${r.doc_id ?? ""}:${r.art_no ?? ""}`;
				if (seen.has(key)) continue;
				seen.add(key);
				extra.push(r);
			}
		}
		if (extra.length > 0) {
			repairs.push(`按法律短语重检（${phrases.join(" / ")}）`);
		}
	}
	if (extra.length === 0) return null;
	return { repairs, rows: extra };
}

/** did the statute name resolve to exactly one statute? (a filter that did not
 *  is a filter that silently drops the right articles) */
function factsDocAmbiguous(db, args) {
	if (!args.doc) return false;
	const resolved = resolveDoc(db, args.doc);
	if (!resolved || !resolved.found) return true;
	const laws = resolved.laws && resolved.laws.length ? resolved.laws : [resolved.law];
	return laws.filter(Boolean).length > 1;
}

	tools.register({
		name: "law_search",
		description: [
			"在中国大陆法条语料里检索。返回条文原文、所在法规、效力状态与来源链接。",
			"语料覆盖宪法、法律、行政法规、司法解释、部门规章等 2200+ 部法规、75000+ 条条文，全部离线，不联网。",
			"",
			"**检索案情（长文本）时，关键词匹配是无效的**：案情是事实语言，法条是规范语言，",
			"两者没有字面重叠。实测用真实案情检索法条，关键词盲搜的召回率是 0%。",
			"**本工具已经会自己做这两步**（传了 doc、query 是一段案情时，",
			"它会先定位到最匹配的章，再把该章的条文一次列全，返回里的 chapterUsed 是它选的那一章）。",
			"你也可以自己做：",
			"正确做法分两步：",
			"1. 先调用本工具（带 doc 限定法规），返回结果里的 structure 字段会列出这部法的",
			"   **章节目录**（如「第五章 侵犯财产罪」，各章的条数与条号区间）；",
			"2. 判断本案属于哪一章，再带 heading=该章节名 调用一次，即可拿到该章全部条文，",
			"   由你逐条涵摄选出适用条文。",
			"实测：章节定位正确时，该章条文的命中率达 68%（基线关键词盲搜为 0%）。",
			"",
			"**如果本题是多选题**：把各个选项的原文一起放进 `options` 参数，",
			"本工具会顺带告诉你**每个选项在语料里有没有对应条文**（options 字段）。",
			"",
			"检索式构造：检索器按 3 字滑窗匹配，命中率 ≥55% 才算可靠。",
			"所以**查询越短命中率越高**，**用法条的原话而不是抽象概念名**",
			"（「知道或者应当知道行政行为之日起」命中 0.846，「起诉期限」漏掉该条），",
			"**并且先定法规再在法规内搜**（加 doc 后命中率从 0.286 升到 1.000）。",
		].join("\n"),
		parameters: {
			type: "object",
			additionalProperties: false,
			required: ["query"],
			properties: {
				options: {
					type: "array",
					maxItems: 8,
					items: { type: "string" },
					description: "（本题是多选题时）各个选项的原文。传了就顺带告诉你每个选项在语料里有没有对应条文。",
				},
				query: { type: "string", description: "检索词。可用口语化说法，如「违约金 过分高于」；不需要逐字照抄法条。" },
				limit: { type: "integer", minimum: 1, maximum: 50, description: "返回条数，默认 10。" },
				status: { type: "string", description: "只返回特定效力状态：有效 / 已修改 / 已废止 / 尚未生效。" },
				docType: { type: "string", description: "限定文档类型，如 法律 / 司法解释 / 行政法规 / 部门规章。" },
				level: { type: "string", description: "限定效力层级，如 法律 / 司法解释 / 行政法规 / 部门规章。" },
				doc: { type: "string", description: "限定法规标题关键字，只在该法规内检索。" },
				heading: { type: "string", description: "限定章节关键字（编/章/节），只在该章节内检索。先用 law_outline 看章节名。" },
			},
		},
		output: { schema: { type: "object" }, render: textRender },
		timeoutMs: 30_000,
		isConcurrencySafe: () => true,
		presentCall: (args) => ({ card: "generic", title: `法条检索：${String(args?.query ?? "")}`, kind: "read", rawInput: args }),
		presentResult: (_a, r) => ({ card: "generic", title: r?.isError ? "检索未完成" : `检索到 ${r?.count ?? 0} 条` }),
		async execute(args, exec) {
			const spent = chargeBudget(exec, "law_search");
			if (spent) return spent;
			const db = await getDb();
			// [v17] the two-step by itself: a narrative query with a statute
			// given -> the chapter that matches best -> that chapter's
			// articles. The agent can still pass heading= to override it.
			let twoStep = null;
			if (args.doc && !args.heading && String(args.query ?? "").length >= 30) {
				try {
					twoStep = await twoStepArticles(db, args.query, args);
				} catch {
					twoStep = null;
				}
			}
			let rows = twoStep ? twoStep.rows : searchArticles(db, args.query, {
				limit: Math.min(Math.max(Number(args.limit ?? 10), 1), 50),
				status: args.status,
				docType: args.docType,
				level: args.level,
				doc: args.doc,
				heading: args.heading,
			});
			// [v19] every hit is weak -> the query is in the language of a
			// lawyer, not the law's: the tool re-searches with the query's
			// legal phrases and merges the results.
			const docAmbiguous = factsDocAmbiguous(db, args);
			const rewritten = twoStep ? null : repairSearch(db, args.query, args, rows, docAmbiguous);
			if (rewritten) rows = rows.concat(rewritten.rows).slice(0, 50);
			// [v16] the options ride along: the model already calls this tool,
			// so the option check does not need a tool the model has never
			// chosen. It is the mechanism the v15 run showed was not executed.
			const optionResults = Array.isArray(args.options) && args.options.length
				? optionCheck(db, args.options, { limitPerOption: 3, doc: args.doc, docType: args.docType, level: args.level })
				: null;
			const approx = rows.filter((r) => r.match_ratio !== null && r.match_ratio < 0.55);
			// the law's own table of contents: the chapters are the index a
			// lawyer navigates by, and they are how the agent finds the
			// chapter it needs without guessing a keyword
			const structure = args.doc ? lawOutline(db, args.doc) : null;
			// [v12] the abolished hits first: the model sees the status per hit,
			// but it does not act on it — it keeps searching inside the abolished
			// document (the 2012 Criminal Procedure Law Interpretation, whose
			// article numbers do not match the current 2021 text).
			const abolished = abolishedWarning(rows);
			const facts = searchFacts(db, args, rows, structure);
			return {
				options: optionResults,
				query: args.query,
				count: rows.length,
				chapterUsed: twoStep ? twoStep.chapter : null,
				queryRewritten: rewritten ? { repairs: rewritten.repairs, added: rewritten.rows.length } : null,
				facts,
				results: shapeHits(rows),
				structure,
				...(abolished ? { abolishedWarning: abolished } : {}),
				howToAnswer: HOW_TO_ANSWER,
				caveat: [
					abolished ? abolished.text : "",
					approx.length > 0
						? `其中 ${approx.length} 条为近似命中（3 字滑窗命中率低于 55%），请核对原文是否确实支持你的问题。`
						: "",
					facts && facts.zeroHit ? "本次检索零命中——见 facts.advice。" : "",
					facts && facts.docResolved && facts.docResolved.statutesHit.length > 1
						? `你说的「${facts.docResolved.query}」不是一部法规，条文来自：${facts.docResolved.statutesHit.join("、")}。`
						: "",
					facts && facts.weakMatches ? "全部命中都是弱匹配，见 facts.weakMatches。" : "",
					rewritten
						? `已自动修正检索：${rewritten.repairs.join("；")}（新增 ${rewritten.rows.length} 条）。`
						: "",
				].filter(Boolean).join("\n"),
				next: structure && structure.length > 0
					? "上面 structure 是这部法的章节目录。判断本案属于哪一章后，"
						+ "再调用一次 law_search 并带上 heading=该章节名，即可拿到该章全部条文逐条涵摄；"
						+ "确定条号后用 law_lookup(doc, article) 取原文核验。"
					: "",
			};
		},
	});

	/* ── 法规结构导航 ── */
	tools.register({
		name: "law_outline",
		description: [
			"列出一部法律的**结构大纲**：编 / 章 / 节 → 每节的条号区间与条数。",
			"这是结构化定位的入口：先用它确定「这部法分成哪几编、哪一章管这个题目」，",
			"再用 law_search(heading=那一章) 在该章节内检索，最后 law_lookup 取原文。",
			"比直接拿一整段话去盲搜关键词准得多——两万条条文里盲搜，命中的是同一",
			"部法的其他条文；先定位到章节再检索，命中的是管这件事的那一条。",
			"法规名可用简称或全称。",
		].join("\n"),
		parameters: {
			type: "object",
			additionalProperties: false,
			required: ["doc"],
			properties: {
				doc: { type: "string", description: "法规名，如「刑法」「民法典」「劳动合同法」。" },
				includeArticles: { type: "boolean", description: "是否列出每节的具体条文，默认 false。" },
			},
		},
		output: { schema: { type: "object" }, render: textRender },
		timeoutMs: 30_000,
		isConcurrencySafe: () => true,
		presentCall: (args) => ({ card: "generic", title: `法规大纲：${String(args?.doc ?? "")}`, kind: "read", rawInput: args }),
		presentResult: (_a, r) => ({ card: "generic", title: r?.isError ? "大纲未生成" : `${r?.law ?? ""}：${r?.articleCount ?? 0} 条` }),
		async execute(args, exec) {
			const spent = chargeBudget(exec, "law_outline");
			if (spent) return spent;
			const db = await getDb();
			const outline = outlineArticles(db, args.doc, {
				includeArticles: args.includeArticles === true,
			});
			if (!outline.found) return outline;
			return {
				law: outline.law,
				docType: outline.docType,
				level: outline.level,
				status: outline.status,
				articleCount: outline.articleCount,
				structure: outline.structure,
				next: "用 law_search(query=..., doc=该法规名, heading=章节名) 在该章节内检索；"
					+ "确定条号后用 law_lookup(doc, article) 取原文并核验。",
			};
		},
	});

	/* ── 精确取条 + 有效性 ── */
	tools.register({
		name: "law_lookup",
		description: [
			"按「法规名 + 条号」取条文原文，并判定该条在指定日期是否现行有效。",
			"条号可写「585」「第585条」「第五百八十五条」「第二十三条之一」；法规名可用简称或发文字号。",
			"返回条文原文、效力状态、生效日期、发布机关、来源链接与判定理由。",
			"查引用前用这个工具确认原文 —— 不要凭记忆写法条内容。",
		].join("\n"),
		parameters: {
			type: "object",
			additionalProperties: false,
			required: ["doc", "article"],
			properties: {
				options: {
					type: "array",
					maxItems: 8,
					items: { type: "string" },
					description: "（本题是多选题时）各个选项的原文。传了就顺带告诉你每个选项在语料里有没有对应条文。",
				},
				doc: { type: "string", description: "法规名，如「民法典」「劳动合同法」「最高人民法院关于民事诉讼证据的若干规定」。" },
				article: { type: "string", description: "条号，如 585 / 第585条 / 第五百八十五条 / 第二十三条之一。" },
				asOf: { type: "string", description: "判定基准日 YYYY-MM-DD，默认今天。给了日期就取该日当时生效的版本。" },
			},
		},
		output: { schema: { type: "object" }, render: textRender },
		timeoutMs: 30_000,
		isConcurrencySafe: () => true,
		presentCall: (args) => ({ card: "generic", title: `查法条：${String(args?.doc ?? "")} ${String(args?.article ?? "")}`, kind: "read", rawInput: args }),
		presentResult: (_a, r) => ({ card: "generic", title: r?.isError ? "查询未完成" : (r?.validity?.status ?? "未查到") }),
		async execute(args, exec) {
			const spent = chargeBudget(exec, "law_lookup");
			if (spent) return spent;
			const db = await getDb();
			const asOf = args.asOf ?? localToday();
			// 传 asOf：有版本链的法规取该日当时生效的文本；没有版本链时自动退回当前文本。
			const rows = getArticle(db, args.doc, args.article, asOf);
			// [v20] the options ride along here too: the model is already
			// calling this tool, and an excluded option needs a basis as well.
			// (The v16 build declared the parameter but never carried the
			// result - the unit test caught it.)
			const optionResults = Array.isArray(args.options) && args.options.length
				? optionCheck(db, args.options, { limitPerOption: 3 })
				: null;
			const validity = isValidAt(db, args.doc, args.article, asOf);
			if (rows.length === 0) {
				const docs = resolveDoc(db, args.doc);
				return {
					found: false,
					options: optionResults,
					validity,
					law: docs[0]?.title ?? String(args.doc),
					note: docs.length === 0
						? "本地语料未收录该法规。可能是名称不对（试试正式名称或发文字号），也可能是该法规未纳入语料范围。"
						: "该法规在本地语料中收录了，但没有这一条。",
					caveat: "未收录不等于不存在 —— 不可据此断言该规定不存在。",
				};
			}
			const status = validity?.status;
			const statusNote = status === "尚未生效"
				? `所选基准日 ${asOf} 早于生效日 ${rows[0].effective_date}，该条文当时尚未生效；返回的是本地语料收录的文本，不能作为该日依据。`
				: status === "法规已废止"
					? "该法规已废止；返回的是废止前收录的文本，仅供了解沿革，不能再作为现行依据。"
					: "";
			return {
				found: true,
				options: optionResults,
				howToAnswer: HOW_TO_ANSWER,
				count: rows.length,
				law: rows[0].title,
				article: rows[0].art_label,
				text: rows[0].text,
				asOf,
				docType: rows[0].doc_type,
				level: rows[0].level,
				issuer: rows[0].issuer,
				effectiveDate: rows[0].effective_date,
				publishDate: rows[0].publish_date,
				versionLabel: rows[0].version_label ?? null,
				sourceUrl: rows[0].source_url,
				validity,
				caveat: (statusNote ? `${statusNote} ` : "") + "本工具只反映本地语料的记录。引用前请确认原文与官方公布版本一致。",
			};
		},
	});

	/* ── 引用核验 ── */
	tools.register({
		name: "law_verify",
		description: [
			"检查一段法律分析里的法条引用有没有问题 —— 防幻觉用。",
			"能查出：引了但本地语料里没有的条（可能是编造）、引用原文与条号不符、引用了已失效的条、有法律断言却没有引用支撑。",
			"输出分 P0（阻断：假引法条、篡改引文）与 P1（提示：未标注断言）两级，并给出问题位置与建议改法。",
			"交付前跑一遍 —— 它只报事实层面的问题，不评价法律意见对错。",
		].join("\n"),
		parameters: {
			type: "object",
			additionalProperties: false,
			required: ["text"],
			properties: {
				text: { type: "string", description: "待核验文本（法条引用与法律断言）。" },
				asOf: { type: "string", description: "基准日 YYYY-MM-DD，默认今天。用于失效引用检查。" },
			},
		},
		output: { schema: { type: "object" }, render: textRender },
		timeoutMs: 90_000,
		isConcurrencySafe: () => true,
		presentCall: (args) => ({ card: "generic", title: "核验法条引用", kind: "read", rawInput: { chars: String(args?.text ?? "").length } }),
		presentResult: (_a, r) => ({ card: "generic", title: r?.isError ? "核验未完成" : (r?.defects === 0 ? "引用无缺陷" : `发现 ${r?.defects ?? 0} 处问题`) }),
		async execute(args, exec) {
			const spent = chargeBudget(exec, "law_verify");
			if (spent) return spent;
			const text = String(args.text ?? "");
			if (text.trim() === "") throw new Error("待核验文本为空。");
			if (text.length > 60000) throw new Error("文本过长（上限 60000 字符），请分段核验。");
			const asOf = args.asOf ?? localToday();
			const result = await runJson(
				CNLAW,
				["--json", "verify", "--text", "-", "--as-of", asOf],
				{ input: text, signal: exec.signal },
			);
			return {
				...result,
				caveat: "核验基于本地语料。P0 表示引用本身有问题，必须改；P1 表示可能缺引用，由律师判断是否补。",
			};
		},
	});

	/* ── 确定性计算 ── */
	tools.register({
		name: "law_calc",
		description: [
			"确定性计算：期间与时效、利息与违约金、时限台账。",
			"action=deadline —— 期间天数计算（baseDate 起算日、days 天数、rule 自然日/工作日）。期间以日计算，起算日不计入；届满日是法定休假日的顺延。",
			"action=interest —— 单利计算（principal 本金、rate 年利率小数如 0.04、from/to 起止日、kind 口径 generic/loan4x/delayed）。",
			"action=ledger —— 在办案件期限台账（file 为 CSV 路径），按紧急度排序。",
			"周末顺延与工作日跳过仅识别周六日，未接入法定节假日与调休——届满日逢法定休假日的顺延（民法典第203条）需律师人工核验。",
		].join("\n"),
		parameters: {
			type: "object",
			additionalProperties: false,
			required: ["action"],
			properties: {
				action: { type: "string", enum: ["deadline", "interest", "ledger"], description: "计算种类。" },
				baseDate: { type: "string", description: "deadline：起算日 YYYY-MM-DD。" },
				days: { type: "integer", description: "deadline：期间天数。" },
				rule: { type: "string", enum: ["自然日", "工作日"], description: "deadline：计算口径，默认自然日。" },
				principal: { type: "number", description: "interest：本金（元）。" },
				rate: { type: "number", description: "interest：年利率小数，如 0.04 表示 4%。" },
				from: { type: "string", description: "interest：起算日 YYYY-MM-DD。" },
				to: { type: "string", description: "interest：截止日 YYYY-MM-DD。" },
				kind: { type: "string", enum: ["generic", "loan4x", "delayed"], description: "interest：计算口径，默认 generic。" },
				file: { type: "string", description: "ledger：台账 CSV 绝对路径。" },
				warnDays: { type: "integer", description: "ledger：多少天内算紧急，默认 7。" },
			},
		},
		output: { schema: { type: "object" }, render: textRender },
		timeoutMs: 30_000,
		isConcurrencySafe: () => true,
		presentCall: (args) => ({ card: "generic", title: `计算：${String(args?.action ?? "")}`, kind: "read", rawInput: args }),
		presentResult: (_a, r) => ({ card: "generic", title: r?.isError ? "计算未完成" : "计算完成" }),
		async execute(args, exec) {
			if (args.action === "deadline") {
				if (!args.baseDate) throw new Error("deadline 需要 baseDate。");
				if (!Number.isInteger(args.days)) throw new Error("deadline 需要 days（整数天数）——不要替用户猜天数。");
				const raw = await runJson(
					PRACTICE,
					["--json", "deadline", "--from", args.baseDate,
						"--days", String(args.days),
						...(args.rule === "工作日" ? ["--skip-holidays"] : [])],
					{ signal: exec.signal },
				);
				return {
					...raw,
					rule: args.rule ?? "自然日",
					caveat: args.rule === "工作日"
						? "工作日仅跳过周末，未接入法定节假日与调休；结果需按案件地核验。"
						: "按自然日逐日计数，末日遇周末自动顺延；法定节假日与调休未接入，届满日遇节假日是否顺延需人工核验。",
				};
			}
			if (args.action === "interest") {
				const principal = Number(args.principal);
				const rate = Number(args.rate);
				if (!Number.isFinite(principal) || principal <= 0) throw new Error("principal 应为正数。");
				if (!Number.isFinite(rate) || rate < 0) throw new Error("rate 应为非负小数（如 0.04）。");
				if (!args.from || !args.to) throw new Error("interest 需要 from 与 to。");
				const raw = await runJson(
					PRACTICE,
					["--json", "interest", "--principal", String(principal),
						"--rate", String(rate), "--from", args.from, "--to", args.to,
						"--kind", args.kind ?? "generic"],
					{ signal: exec.signal },
				);
				return { ...raw, caveat: "单利计算结果仅为算术辅助，不构成对基数、利率、起止时点或法律适用的认定。" };
			}
			if (args.action === "ledger") {
				if (!args.file) throw new Error("ledger 需要 file（CSV 绝对路径）。");
				const raw = await runJson(
					PRACTICE,
					["--json", "ledger", "--file", args.file,
						"--warn-days", String(args.warnDays ?? 7)],
					{ signal: exec.signal },
				);
				return { ...raw, caveat: "台账日期应为用 deadline 算出的结果，不要反过来用台账推日期。" };
			}
			throw new Error(`未知 action：${args.action}`);
		},
	});

	/* ── 语料库状态与数据源 ── */
	tools.register({
		name: "law_status",
		description: [
			"查本地法条库的规模、构成与数据来源。",
			"action=stats —— 法规数、条文数、版本数、按效力状态与类型的分布。",
			"action=sources —— 每个数据源的获取方式、robots 策略与收录数量。",
			"action=resolve —— 把法规名解析成库里的确切名称与发文字号（查之前不确定该怎么写名称时用）。",
			"action=history —— 某一条的版本链，看它在各时间点的表述。",
		].join("\n"),
		parameters: {
			type: "object",
			additionalProperties: false,
			required: ["action"],
			properties: {
				action: { type: "string", enum: ["stats", "sources", "resolve", "history"], description: "要查的内容。" },
				doc: { type: "string", description: "resolve/history：法规名。" },
				article: { type: "string", description: "history：条号。" },
			},
		},
		output: { schema: { type: "object" }, render: textRender },
		timeoutMs: 30_000,
		isConcurrencySafe: () => true,
		presentCall: (args) => ({ card: "generic", title: `法条库：${String(args?.action ?? "")}`, kind: "read", rawInput: args }),
		presentResult: (_a, r) => ({ card: "generic", title: r?.isError ? "查询未完成" : "查询完成" }),
		async execute(args, exec) {
			const db = await getDb();
			if (args.action === "stats") return corpusStats(db);
			if (args.action === "sources") {
				return { count: sourceRegistry(db).length, sources: sourceRegistry(db) };
			}
			if (args.action === "resolve") {
				if (!args.doc) throw new Error("resolve 需要 doc。");
				const docs = resolveDoc(db, args.doc);
				return {
					query: args.doc,
					count: docs.length,
					matches: docs.map((d) => ({
						title: d.title, docNumber: d.doc_number, docType: d.doc_type,
						level: d.level, status: d.status, effectiveDate: d.effective_date,
					})),
					note: docs.length === 0 ? "未匹配到法规。可用 law_search 按内容检索。" : "",
				};
			}
			if (args.action === "history") {
				if (!args.doc || !args.article) throw new Error("history 需要 doc 与 article。");
				const rows = articleHistory(db, args.doc, args.article);
				return {
					doc: args.doc,
					article: args.article,
					count: rows.length,
					versions: rows.map((v) => ({
						validFrom: v.valid_from, validTo: v.valid_to,
						label: v.version_label, text: v.text,
					})),
					note: rows.length === 0 ? "该条没有历史版本记录（未纳入版本链的法规只有当前文本）。" : "",
				};
			}
			throw new Error(`未知 action：${args.action}`);
		},
	});
/* ────────────────────── 选项反向检查（机制 M5） ────────────────────── */
	tools.register({
		name: "law_option_check",
		description: [
			"对多选题的**每个选项**分别检索语料，报告语料里到底有什么。",
			"",
			"**什么时候调用**：题目是选择题/多选题（尤其有多个选项、或者你不确定某个选项）时，",
			"**在逐项给结论之前调用一次**（把所有选项一起传进来）。",
			"它回答的是「每个选项在语料里有没有对应条文」，这是**排除选项的依据**：",
			"hits=0 说明语料里没有对应条文——不等于该选项不成立，但排除它必须另有依据。",
			"",
			"**这是给你自己用的排除依据检查，不是判题工具**：",
			"1. 逐项调用（一次传全部选项即可），返回每个选项对应的条文；",
			"2. 某个选项返回 hits=0 时，说明语料里没有对应条文——",
			"   **这不等于该选项不成立，但你不能只写一句「不成立」就把它划掉**：",
			"   要么在分析里给出别的依据，要么标注 [待核验]；",
			"3. 某个选项返回了条文时，说明语料里**有**相应规定，",
			"   排除它就要说明为什么条文的要件不满足，不能只说「与法条不符」。",
			"",
			"检索式用选项里的法条原话或法律概念（检索器按 3 字滑窗匹配，命中率 ≥55% 才可靠）；",
			"选项很长时可以只传该选项里最像法条原话的部分。",
		].join("\n"),
		parameters: {
			type: "object",
			additionalProperties: false,
			required: ["options"],
			properties: {
				options: {
					type: "array",
					minItems: 2,
					maxItems: 8,
					items: { type: "string" },
					description: "各个选项的文本（逐项分别检索）。",
				},
				limitPerOption: { type: "integer", minimum: 1, maximum: 10, description: "每个选项返回几条，默认 3。" },
				doc: { type: "string", description: "限定法规标题关键字（若已知本案适用哪部法）。" },
				docType: { type: "string", description: "限定文档类型，如 法律 / 司法解释 / 行政法规 / 部门规章。" },
				level: { type: "string", description: "限定效力层级。" },
				status: { type: "string", description: "只返回特定效力状态：有效 / 已修改 / 已废止 / 尚未生效。" },
			},
		},
		output: { schema: { type: "object" }, render: textRender },
		timeoutMs: 40_000,
		isConcurrencySafe: () => true,
		presentCall: (args) => ({ card: "generic", title: `选项反向检查（${(args?.options ?? []).length} 个选项）`, kind: "read", rawInput: args }),
		presentResult: (_a, r) => ({ card: "generic", title: r?.isError ? "检查未完成" : `检查了 ${r?.options?.length ?? 0} 个选项` }),
		async execute(args, exec) {
			const spent = chargeBudget(exec, "law_option_check");
			if (spent) return spent;
			const db = await getDb();
			const options = Array.isArray(args?.options) ? args.options : [];
			const results = optionCheck(db, options, args);
			const withHits = results.filter((r) => r.strongHits > 0).length;
			return {
				options: results,
				checked: results.length,
				withProvisions: withHits,
				withoutProvisions: results.length - withHits,
				howToAnswer: [
					"上表是语料里与各选项相关的条文；是否成立由你按条文要件与选项命题对照判断。",
				].join("\n"),
			};
		},
	});

	/* ── 交付前检查 ── */
	tools.register({
		name: "law_review",
		description: [
			"交付前检查一份文书或法律意见：找占位残留没填、法条引用缺来源标注、"
			+ "结论说得太满（替你下判断）、缺法域范围声明。",
			"分两级：P0 是必须改的（占位符、引用无来源），P1 是要留意的（结论越界、缺声明）。",
			"只查事实层面的形式缺陷，不评价法律意见对错。",
			"把待检文本直接贴进 text 参数，或给文件路径用 file 参数。",
		].join("\n"),
		parameters: {
			type: "object",
			additionalProperties: false,
			properties: {
				text: { type: "string", description: "待检查文本。" },
				file: { type: "string", description: "待检查文件路径（绝对路径）；与 text 二选一。" },
			},
		},
		output: { schema: { type: "object" }, render: textRender },
		timeoutMs: 60_000,
		isConcurrencySafe: () => true,
		presentCall: (args) => ({ card: "generic", title: "交付前检查", kind: "read", rawInput: args }),
		presentResult: (_a, r) => ({ card: "generic", title: r?.isError ? "检查未完成" : (r?.p0 > 0 ? `发现 ${r?.p0} 处必须改` : "未发现必须改的问题") }),
		async execute(args, exec) {
			let text = String(args.text ?? "");
			if (!text.trim() && args.file) {
				const { readFile } = await import("node:fs/promises");
				text = await readFile(args.file, "utf8");
			}
			if (!text.trim()) throw new Error("需要 text 或 file 参数。");
			if (text.length > 200000) throw new Error("文本过长（上限 200000 字符），请分段检查。");
			// 走 stdin：gate 支持 `--file -`，但中文管道在 Windows 上按控制台代码页解码，
			// 这里改为写临时文件，避免编码问题。
			const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
			const { tmpdir } = await import("node:os");
			const { join } = await import("node:path");
			const dir = await mkdtemp(join(tmpdir(), "law-review-"));
			const file = join(dir, "review.md");
			try {
				await writeFile(file, text, "utf8");
				const raw = await runJson(
					PRACTICE,
					["--json", "gate", "--file", file],
					{ signal: exec.signal, allowNonZero: true },
				);
				const findings = Array.isArray(raw.findings) ? raw.findings : [];
				return {
					...raw,
					findings,
					summary: findings.length === 0
						? "未发现形式缺陷。"
						: `发现 ${raw.p0 ?? 0} 处必须改（P0）、${raw.p1 ?? 0} 处需留意（P1）。`,
					caveat: "只查形式缺陷（占位、缺来源标注、结论越界、缺法域声明），不评价法律意见对错。",
				};
			} finally {
				await rm(dir, { recursive: true, force: true });
			}
		},
	});

	/* ── 证据整理 ── */
	tools.register({
		name: "law_evidence",
		description: [
			"整理证据材料：把一个杂乱资料包变成可提交的证据体系。",
			"action=inventory —— 清点资料包：解析 PDF/Word/表格/文本，抽取式摘要，打标签分类，识别重复件，生成索引。",
			"action=classify —— 定性：八类法定证据种类、载体形式、原件要求、风险分级（高 / 中 / 低）。",
			"action=map —— 要件→待证事实→证据→覆盖度→缺口比对。",
			"action=build —— 生成三层材料：提交法院（证据清单/证据册/质证意见）、交付客户（补充材料清单）、内部使用（证据目录/定稿表/原件台账/缺口表）。",
			"action=check —— 交付前检查：清单与材料一一对应、页码连续、必备字段齐全、对外文件没有混入内部评语。",
			"action=ocr —— 回填 OCR 文本（宿主环境 OCR 结果，格式 {\"相对路径\": \"文本\"}）。",
			"工具只做确定性的活：清点、解析、编号、排版、比对。证明目的与真实性由律师判断。",
		].join("\n"),
		parameters: {
			type: "object",
			additionalProperties: false,
			required: ["action"],
			properties: {
				action: { type: "string", enum: ["inventory", "ocr", "classify", "map", "build", "check"], description: "整理步骤。" },
				root: { type: "string", description: "inventory：资料包根目录（绝对路径）。" },
				out: { type: "string", description: "inventory/build：输出目录（绝对路径）。" },
				index: { type: "string", description: "ocr/classify/map/build/check：索引文件路径（绝对路径），inventory 生成。" },
				ocr: { type: "string", description: "ocr：OCR 结果 JSON 文件路径（绝对路径）。" },
				elements: { type: "string", description: "map：要件表 CSV 路径（绝对路径）。" },
				manifest: { type: "string", description: "check：证据清单 CSV 路径（绝对路径）。" },
				case_: { type: "string", description: "build：案号。" },
				party: { type: "string", description: "build：举证人，如「原告 XX 公司」。" },
				plaintiff: { type: "string", description: "build：原告名称。" },
				defendant: { type: "string", description: "build：被告名称。" },
				date: { type: "string", description: "build：举证日期 YYYY-MM-DD，默认今天。" },
			},
		},
		output: { schema: { type: "object" }, render: textRender },
		timeoutMs: 300_000,
		isConcurrencySafe: () => true,
		presentCall: (args) => ({ card: "generic", title: `整理证据：${String(args?.action ?? "")}`, kind: "edit", rawInput: args }),
		presentResult: (_a, r) => ({ card: "generic", title: r?.isError ? "整理未完成" : "整理完成" }),
		async execute(args, exec) {
			const argsList = ["--json"];
			if (args.action === "inventory") {
				if (!args.root || !args.out) throw new Error("inventory 需要 root 与 out。");
				argsList.push("inventory", "--root", args.root, "--out", args.out);
			} else if (args.action === "ocr") {
				if (!args.index || !args.ocr) throw new Error("ocr 需要 index 与 ocr。");
				argsList.push("ocr-inbox", "--index", args.index, "--ocr", args.ocr);
			} else if (args.action === "classify") {
				if (!args.index) throw new Error("classify 需要 index。");
				argsList.push("classify", "--index", args.index);
			} else if (args.action === "map") {
				if (!args.index || !args.elements) throw new Error("map 需要 index 与 elements。");
				argsList.push("map", "--index", args.index, "--elements", args.elements);
			} else if (args.action === "build") {
				if (!args.index || !args.out) throw new Error("build 需要 index 与 out。");
				argsList.push("build", "--index", args.index, "--out", args.out);
				if (args.case_) argsList.push("--case", args.case_);
				if (args.party) argsList.push("--party", args.party);
				if (args.plaintiff) argsList.push("--plaintiff", args.plaintiff);
				if (args.defendant) argsList.push("--defendant", args.defendant);
				if (args.date) argsList.push("--date", args.date);
			} else if (args.action === "check") {
				if (!args.index || !args.manifest) throw new Error("check 需要 index 与 manifest。");
				argsList.push("check", "--index", args.index, "--manifest", args.manifest);
			} else {
				throw new Error(`未知 action：${args.action}`);
			}
			const raw = await runJson(EVIDENCE, argsList,
				{ signal: exec.signal, allowNonZero: args.action === "check" });
			return { action: args.action, ...raw };
		},
	});
}
