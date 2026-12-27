/**
 * 与本包内确定性脚本的桥接。
 *
 * 法条检索、取条、有效性判定走共享的 Node 语料层（lib/corpus.js）；
 * 引用核验与期间/利息计算仍调用本机已有的 Python 脚本（仅标准库），
 * 不联网、不安装任何东西：
 * - assets/cn-law-corpus/scripts/cnlaw.py：引用核验。
 * - assets/cn-law-practice/scripts/practice_tools.py：期间/利息计算。
 *
 * 工作台与技能包已合并为同一个 bundle，所以脚本就在本包内 ——
 * 路径固定，不再需要全盘探测。
 *
 * 所有结果原样保留脚本的提示与告警；插件不替脚本下法律结论。
 */
import { access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { getArticle, isValidAt, openCorpus } from '../../lib/corpus.js';
import { runJson } from '../../lib/tools.js';

/** 本包内的 assets 目录（工作台与技能包已合并，路径固定）。 */
const LOCAL_ASSETS = fileURLToPath(new URL('../../assets/', import.meta.url));

/**
 * 定位 assets 目录。
 *
 * 合并后技能包与工作台同属一个 bundle，assets 就在包内，不需要全盘探测。
 * 但仍保留两个覆盖入口：设置里指定的路径、以及 CN_LAW_SKILLS_DIR 环境变量 ——
 * 用户可能把语料或技能放到别处（比如共享盘上的只读副本）。
 *
 * @param {object} [settings] - 工作台设置。
 * @returns {Promise<string|undefined>} assets 目录。
 */
export async function detectAssetsDir(settings = {}) {
	const candidates = [];
	if (settings.cnLawSkillsDir) {
		candidates.push(settings.cnLawSkillsDir, join(settings.cnLawSkillsDir, 'assets'));
	}
	if (process.env.CN_LAW_SKILLS_DIR) candidates.push(process.env.CN_LAW_SKILLS_DIR);
	candidates.push(LOCAL_ASSETS);
	for (const candidate of candidates) {
		try {
			const base = candidate;
			await access(join(base, 'cn-law-corpus', 'scripts', 'cnlaw.py'), constants.R_OK);
			return base;
		} catch {
			// 继续尝试下一个候选位置。
		}
	}
	return undefined;
}

/**
 * 调用本包 Python 脚本并解析 JSON 输出。
 *
 * 统一走 lib/tools.js 的 runJson：解释器探测（DSH 自带运行时优先）、超时、
 * 取消、UTF-8 环境与 JSON 解析只有一份实现。
 * settings.pythonPath 留作显式覆盖；不填时用共享探测，不再硬编码 'py'。
 *
 * @param {string} script - 脚本绝对路径。
 * @param {string[]} args - 参数。
 * @param {object} settings - 工作台设置（可含 pythonPath）。
 * @param {AbortSignal} [signal] - 取消信号。
 * @param {string} [input] - 标准输入。
 * @returns {Promise<unknown>} 解析后的 JSON。
 */
async function runJsonScript(script, args, settings, signal, input) {
	return runJson(script, args, {
		input,
		signal,
		python: settings?.pythonPath || undefined,
	});
}

async function requireAssets(settings) {
	const base = await detectAssetsDir(settings);
	if (base === undefined) {
		const error = new Error('未找到本包内的 assets 目录（法条脚本缺失）。请重新安装本插件；'
			+ '若把技能放到了别处，可在“工作台 → 设置”中填写对应目录。');
		error.code = 'CN_LAW_NOT_FOUND';
		throw error;
	}
	return base;
}

/**
 * 调用 cnlaw.py。
 * @param {object} settings - 工作台设置。
 * @param {string[]} args - `--json` 之后的参数（子命令在前）。
 * @param {{signal?: AbortSignal, input?: string}} [options] - 取消信号与标准输入。
 * @returns {Promise<unknown>} JSON 结果。
 */
export async function runCnlaw(settings, args, options = {}) {
	const base = await requireAssets(settings);
	const script = join(base, 'cn-law-corpus', 'scripts', 'cnlaw.py');
	return runJsonScript(script, ['--json', ...args], settings, options.signal, options.input);
}

/**
 * 调用 practice_tools.py。
 * @param {object} settings - 工作台设置。
 * @param {string[]} args - 子命令与参数（`--json` 由本函数加在最前）。
 * @param {{signal?: AbortSignal}} [options] - 取消信号。
 * @returns {Promise<unknown>} JSON 结果。
 */
export async function runPractice(settings, args, options = {}) {
	const base = await requireAssets(settings);
	const script = join(base, 'cn-law-practice', 'scripts', 'practice_tools.py');
	return runJsonScript(script, ['--json', ...args], settings, options.signal);
}

/* ───────────── 面向工作台的高层封装 ───────────── */

/**
 * 精确查询法条并核验现行有效性。
 * @param {object} settings - 设置。
 * @param {string} doc - 法规名（可为简称）。
 * @param {string} artNo - 条号（阿拉伯数字或中文）。
 * @param {string} date - 基准日 YYYY-MM-DD。
 * @param {AbortSignal} [signal] - 取消信号（Node 层查询是同步的，保留参数以兼容调用方）。
 * @returns {Promise<{found: boolean, article?: object, validity?: object, warnings: string[]}>} 查询结果。
 */
export async function lookupArticle(settings, doc, artNo, date, signal) {
	// 走共享的 Node 语料层（lib/corpus.js），与 law_lookup 工具同一套实现 ——
	// 同一份语料、同一套检索语义，不会出现「工具和面板答案不一致」。
	const warnings = [];
	let list = [];
	let validity;
	try {
		const db = openCorpus();
		list = getArticle(db, String(doc), String(artNo), date);
		validity = isValidAt(db, String(doc), String(artNo), date);
	} catch (error) {
		if (error?.code === 'CORPUS_NOT_BUILT') {
			return { found: false, warnings: [error.message] };
		}
		warnings.push(`法条查询失败：${error.message}`);
	}
	if (list.length === 0) {
		return { found: false, warnings: ['本地语料未收录该法规或条号，不能据此认定不存在该规定。'] };
	}
	const row = list[0];
	if (list.length > 1) warnings.push(`命中 ${list.length} 条，已取第一条；可改用法规全称缩小范围。`);
	const article = {
		law: row.title,
		article: row.art_label ?? String(artNo),
		text: row.text ?? '',
		version: row.effective_date ? `截至 ${date}（本地语料记录版本）` : '',
		verified: true,
		verifiedAt: new Date().toISOString(),
		tool: '本地语料层（node:sqlite）',
		docId: row.doc_id ?? '',
		docType: row.doc_type ?? '',
		level: row.level ?? '',
		status: row.status ?? '',
		issuer: row.issuer ?? '',
		effectiveDate: row.effective_date ?? '',
		publishDate: row.publish_date ?? '',
		artId: row.art_id ?? null,
		sourceUrl: row.source_url ?? '',
		contentSha256: row.content_sha256 ?? '',
	};
	if (validity && typeof validity === 'object') {
		article.validity = {
			status: validity.status ?? '',
			reason: validity.reason ?? '',
			version: validity.version ?? null,
		};
	}
	return { found: true, article, validity, warnings };
}

/**
 * 核验一段文本中的法条引用。
 * @param {object} settings - 设置。
 * @param {string} text - 待核验文本。
 * @param {string} asOf - 基准日。
 * @param {AbortSignal} [signal] - 取消信号。
 * @returns {Promise<object>} cnlaw verify 的输出。
 */
export async function verifyCitations(settings, text, asOf, signal) {
	const result = await runCnlaw(settings, ['verify', '--text', '-', '--as-of', asOf], { signal, input: text });
	return typeof result === 'object' && result !== null ? result : { raw: result };
}
