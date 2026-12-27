/**
 * 与本包内确定性脚本的桥接。
 *
 * 只调用本机已有的脚本（Python 标准库），不联网、不安装任何东西：
 * - assets/cn-law-corpus/scripts/cnlaw.py：法条精确查询、现行有效性、引用核验。
 * - assets/cn-law-practice/scripts/practice_tools.py：期间/利息计算。
 *
 * 工作台与技能包已合并为同一个 bundle，所以脚本就在本包内 ——
 * 路径固定，不再需要全盘探测。
 *
 * 所有结果原样保留脚本的提示与告警；插件不替脚本下法律结论。
 */
import { spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { getArticle, isValidAt, openCorpus } from '../../lib/corpus.js';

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
			const base = isAbsolute(candidate) ? candidate : candidate;
			await access(join(base, 'cn-law-corpus', 'scripts', 'cnlaw.py'), constants.R_OK);
			return base;
		} catch {
			// 继续尝试下一个候选位置。
		}
	}
	return undefined;
}

async function detectPython(settings = {}) {
	if (settings.pythonPath) return settings.pythonPath;
	if (process.env.CN_LAW_PYTHON) return process.env.CN_LAW_PYTHON;
	return process.platform === 'win32' ? 'py' : 'python3';
}

function runProcess(file, args, { input, settings = {}, signal, timeoutMs = 60_000 } = {}) {
	return new Promise((resolve, reject) => {
		let child;
		try {
			child = spawn(file, args, {
				windowsHide: true,
				stdio: ['pipe', 'pipe', 'pipe'],
				env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
			});
		} catch (error) {
			reject(error);
			return;
		}
		let stdout = '';
		let stderr = '';
		let settled = false;
		const finish = (fn, value) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			signal?.removeEventListener('abort', onAbort);
			fn(value);
		};
		const onAbort = () => {
			try {
				child.kill();
			} catch {
				// 进程可能已退出。
			}
			finish(reject, Object.assign(new Error('已取消'), { name: 'AbortError' }));
		};
		const timer = setTimeout(() => {
			try {
				child.kill();
			} catch {
				// 进程可能已退出。
			}
			finish(reject, new Error(`脚本执行超时（${Math.round(timeoutMs / 1000)} 秒）`));
		}, timeoutMs);
		if (signal?.aborted) {
			onAbort();
			return;
		}
		signal?.addEventListener('abort', onAbort, { once: true });
		child.stdout.setEncoding('utf8');
		child.stderr.setEncoding('utf8');
		child.stdout.on('data', (chunk) => { stdout += chunk; });
		child.stderr.on('data', (chunk) => { stderr += chunk; });
		child.on('error', (error) => finish(reject, error));
		child.on('close', (code) => finish(resolve, { code, stdout, stderr }));
		child.stdin.on('error', () => {});
		if (input !== undefined) child.stdin.end(input, 'utf8');
		else child.stdin.end();
	});
}

/**
 * 解析脚本的 JSON 输出；容忍前后非 JSON 行。
 * @param {string} text - 标准输出。
 * @returns {unknown} 解析后的值。
 */
function parseJsonOutput(text) {
	const trimmed = text.trim();
	try {
		return JSON.parse(trimmed);
	} catch {
		const start = Math.min(
			...['{', '['].map((ch) => {
				const index = trimmed.indexOf(ch);
				return index < 0 ? Number.POSITIVE_INFINITY : index;
			}),
		);
		const end = Math.max(trimmed.lastIndexOf('}'), trimmed.lastIndexOf(']'));
		if (Number.isFinite(start) && end > start) return JSON.parse(trimmed.slice(start, end + 1));
		throw new Error('脚本没有返回可解析的 JSON');
	}
}

async function runJsonScript(script, args, settings, signal, input) {
	const python = await detectPython(settings);
	const result = await runProcess(python, [script, ...args], { input, settings, signal });
	if (result.code !== 0) {
		const detail = (result.stderr || result.stdout || '').trim().slice(0, 800);
		throw new Error(`脚本退出码 ${result.code}：${detail || '无输出'}`);
	}
	return parseJsonOutput(result.stdout);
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
 * @param {AbortSignal} [signal] - 取消信号。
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
		list = getArticle(db, String(doc), String(artNo));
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
