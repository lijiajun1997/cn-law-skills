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

/* ────────────────────── 输出渲染 ────────────────────── */

const textRender = (args, value) => [{
	type: "text",
	text: typeof value === "string" ? value : JSON.stringify(value, null, 2),
}];

/** 把检索命中整理成 Agent 易读的形状。 */
function shapeHits(rows) {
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
	tools.register({
		name: "law_search",
		description: [
			"在中国大陆法条语料里检索。返回条文原文、所在法规、效力状态与来源链接。",
			"语料覆盖宪法、法律、行政法规、司法解释、部门规章等 2200+ 部法规、75000+ 条条文，全部离线，不联网。",
			"检索会自动降级：精确短语匹配不到时改用 3 字滑窗宽松匹配；命中率 20%–55% 的结果标注 matchRatio（约），低于 20% 视为噪音不返回。",
			"查不到不等于不存在——可能是法规别名没对上，换用正式名称或发文字号重试。",
		].join("\n"),
		parameters: {
			type: "object",
			additionalProperties: false,
			required: ["query"],
			properties: {
				query: { type: "string", description: "检索词。可用口语化说法，如「违约金 过分高于」；不需要逐字照抄法条。" },
				limit: { type: "integer", minimum: 1, maximum: 50, description: "返回条数，默认 10。" },
				status: { type: "string", description: "只返回特定效力状态：有效 / 已修改 / 已废止 / 尚未生效。" },
				docType: { type: "string", description: "限定文档类型，如 法律 / 司法解释 / 行政法规 / 部门规章。" },
				level: { type: "string", description: "限定效力层级，如 法律 / 司法解释 / 行政法规 / 部门规章。" },
				doc: { type: "string", description: "限定法规标题关键字，只在该法规内检索。" },
			},
		},
		output: { schema: { type: "object" }, render: textRender },
		timeoutMs: 30_000,
		isConcurrencySafe: () => true,
		presentCall: (args) => ({ card: "generic", title: `法条检索：${String(args?.query ?? "")}`, kind: "read", rawInput: args }),
		presentResult: (_a, r) => ({ card: "generic", title: r?.isError ? "检索未完成" : `检索到 ${r?.count ?? 0} 条` }),
		async execute(args, exec) {
			const db = await getDb();
			const rows = searchArticles(db, args.query, {
				limit: Math.min(Math.max(Number(args.limit ?? 10), 1), 50),
				status: args.status,
				docType: args.docType,
				level: args.level,
				doc: args.doc,
			});
			const approx = rows.filter((r) => r.match_ratio !== null && r.match_ratio < 0.55);
			return {
				query: args.query,
				count: rows.length,
				results: shapeHits(rows),
				caveat: approx.length > 0
					? `其中 ${approx.length} 条为近似命中（3 字滑窗命中率低于 55%），请核对原文是否确实支持你的问题。`
					: "",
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
			const db = await getDb();
			const asOf = args.asOf ?? localToday();
			// 传 asOf：有版本链的法规取该日当时生效的文本；没有版本链时自动退回当前文本。
			const rows = getArticle(db, args.doc, args.article, asOf);
			const validity = isValidAt(db, args.doc, args.article, asOf);
			if (rows.length === 0) {
				const docs = resolveDoc(db, args.doc);
				return {
					found: false,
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
