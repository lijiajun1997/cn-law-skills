/**
 * cn-law-skills —— 中国大陆法与域外法的一体化插件。
 *
 * 一个包装下四件事：
 *
 * 1. **技能**（10 个 cn-law-*）：法条检索核验、合同审查、诉讼办案、法律研究、
 *    文书写作、实务计算、证据整理、域外法索引。
 * 2. **法条工具**（7 个 law_*）：law_search / law_lookup / law_verify / law_review /
 *    law_calc / law_status / law_evidence —— Agent 直接调用，不用再找解释器和脚本。
 * 3. **律师工作台**（lawbench_*）：跨会话的案件空间、团队分工、期限台账、工时，
 *    配一个 Web 侧边栏面板。
 * 4. **律师助手预设**（lawyer-assistant）：一套行为准则 + 工具护栏，
 *    独立于其他预设，不覆盖任何现有配置。
 *
 * 技能与工作台共用同一份法条语料（assets/），走同一套 Node 语料层
 * （lib/corpus.js），所以「工具查到的」和「面板显示的」必然一致。
 */

import { readFile } from "node:fs/promises";
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, sep } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { BUNDLED_SKILL_RANK } from "@deepseek-ai/dsh-skill";

import { registerTools } from "./lib/tools.js";
/**
 * The network guard, in the plugin's own scope (not the preset's).
 *
 * The v19 run showed the model sending the question text to bing, baidu and
 * sogou (7 web_fetch calls in 25 questions). Two problems: the case facts
 * leave the machine (the skill's own rule 6 forbids it), and the evaluation
 * stops measuring the corpus skill if the answer can be read online.
 *
 * The lawyer-assistant preset has had this guard all along, but it is scoped
 * to that preset - and the evaluation profile does not use it. The corpus is
 * offline on purpose: a legal question must not leave the machine.
 *
 * The guard's contract (the same as the preset's): return a string to refuse,
 * undefined to allow. It has to cover the shell as well: the model fetched
 * pages with `Invoke-WebRequest` inside pwsh, not only with web_fetch.
 */
const NETWORK_TOOL = /^(web_search|web_fetch|browser_|browser\.|mcp__|connector_subagent$|cua_|cua\.)/i;
const SHELL_TOOL = /^(pwsh|powershell|bash|shell|terminal|run_shell)$/i;
const NETWORK_COMMAND = /\b(?:Invoke-WebRequest|Invoke-RestMethod|iwr|irm|curl(?:\.exe)?|wget(?:\.exe)?|Start-BitsTransfer|ssh(?:\.exe)?|scp(?:\.exe)?|sftp(?:\.exe)?|Telnet|Test-NetConnection|Resolve-DnsName|nslookup|dig|System\.Net\.WebClient|System\.Net\.Http\.HttpClient)\b|DownloadString\s*\(|DownloadFile\s*\(/i;

function commandOf(exec) {
	const args = exec?.arguments;
	if (args === null || typeof args !== "object") return "";
	for (const key of ["command", "cmd", "script", "input"]) {
		if (typeof args[key] === "string") return args[key];
	}
	return "";
}

function networkDenial(exec) {
	const name = String(exec?.name ?? "");
	if (NETWORK_TOOL.test(name)) {
		return `cn-law-skills 拒绝联网工具「${name}」：本地法条语料是离线的，案件事实与问题原文不得发到外部服务。`
			+ `请改用 law_search / law_lookup / law_option_check 在本地语料里检索；`
			+ `如果语料确实没有依据，就按已有依据作答并标注 [待核验]。`;
	}
	if (SHELL_TOOL.test(name) && NETWORK_COMMAND.test(commandOf(exec))) {
		return `cn-law-skills 拒绝这条联网命令：本地法条语料是离线的，案件事实与问题原文不得发到外部服务。`
			+ `请改用 law_search / law_lookup / law_option_check 在本地语料里检索。`;
	}
	return undefined;
}
import { CORPUS_DB } from "./lib/corpus.js";
import { LawyerWorkbenchService } from "./workbench/lib/workbench.js";
import { registerTools as registerWorkbenchTools } from "./workbench/lib/tools.js";
import { registerSkills as registerWorkbenchSkills } from "./workbench/lib/skills.js";

export const name = "cn-law-skills";

/** 依赖的 service：技能注册 + 工具注册 + 存储域（工作台用）。 */
export const inject = ["skills", "tools", "storageDomain"];

/** 清单文件位置。 */
const REGISTRY_PATH = fileURLToPath(new URL("./assets/registry.json", import.meta.url));

/** 技能内容根目录。 */
const ASSETS_DIR = fileURLToPath(new URL("./assets/", import.meta.url));

/** provider 名（出现在技能的 provider 字段里）。 */
const PROVIDER_NAME = "cn-law";

/**
 * 语料库种子缓存目录（DSH_HOME 之下，跨插件重装/升级持久保存）。
 * npm 包与 git 安装都不含 corpus.db（体积原因被排除在 files 白名单外），
 * 重装后新一代目录的 data/ 是空的 —— 缓存让新一代激活时能自动恢复。
 * @returns {string} 缓存目录绝对路径。
 */
function corpusCacheDir() {
	const anchor = process.env.DSH_HOME || join(homedir(), ".dsh");
	return join(anchor, "cn-law-corpus-cache");
}

/** 把非空 WAL 一并复制（SQLite 打开时自动重放，避免丢失已提交数据）。 */
function copyWithWal(src, dst) {
	copyFileSync(src, dst);
	const wal = `${src}-wal`;
	if (existsSync(wal) && statSync(wal).size > 0) copyFileSync(wal, `${dst}-wal`);
}

/**
 * 语料库自愈（激活时同步执行，一次 114 MB 复制约 1–2 秒，仅在缺失时发生）：
 * 1. 包内有 corpus.db 而缓存没有 → 写入缓存（一次性播种）；
 * 2. 包内缺失而缓存有 → 复制回包内（重装/升级后自动修复）；
 * 3. 两者皆无 → 记录可操作的修复指引。
 * @param {object} logger - Cordis logger。
 */
function ensureCorpusSeed(logger) {
	const cacheDir = corpusCacheDir();
	const cacheDb = join(cacheDir, "corpus.db");
	try {
		if (existsSync(CORPUS_DB)) {
			if (!existsSync(cacheDb)) {
				mkdirSync(cacheDir, { recursive: true });
				copyWithWal(CORPUS_DB, cacheDb);
				logger?.info?.(`cn-law-skills: 已把法条语料种子写入缓存（${cacheDb}），重装后可自动恢复`);
			}
			return;
		}
		if (existsSync(cacheDb)) {
			mkdirSync(dirname(CORPUS_DB), { recursive: true });
			copyWithWal(cacheDb, CORPUS_DB);
			logger?.info?.(`cn-law-skills: 法条语料已从缓存恢复（${CORPUS_DB}）`);
			return;
		}
		logger?.warn?.(
			`cn-law-skills: 缺少法条语料（${CORPUS_DB}），law_lookup / law_search / law_verify / law_review 暂不可用。\n`
			+ `修复：把 corpus.db 放到 ${CORPUS_DB}（或 ${cacheDb}，下次激活自动复制）。\n`
			+ `建库：在 assets/cn-law-corpus 目录运行 python scripts/cnlaw.py seed（需要 seed 数据，详见 cn-law-corpus 技能）。`,
		);
	} catch (error) {
		logger?.warn?.(`cn-law-skills: 语料库自愈失败：${String(error)}`);
	}
}

const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/u;

/**
 * 去掉 SKILL.md 的 frontmatter，返回正文。
 * @param {string} raw - 文件原文。
 * @param {string} path - 文件路径（报错用）。
 * @returns {string} 正文。
 */
function stripFrontmatter(raw, path) {
	const match = FRONTMATTER.exec(raw);
	if (!match) {
		throw new Error(`cn-law-skills: ${path} has no YAML frontmatter`);
	}
	return raw.slice(match[0].length).trim();
}

/**
 * 注册技能 provider。
 * @param {object} ctx - Cordis 上下文。
 */
function registerSkillProvider(ctx) {
	const reported = new Map();

	async function readRegistry(signal) {
		const raw = await readFile(REGISTRY_PATH, { encoding: "utf8", signal });
		const parsed = JSON.parse(raw);
		if (!Array.isArray(parsed.skills) || parsed.skills.length === 0) {
			throw new Error("cn-law-skills: assets/registry.json lists no skills");
		}
		return parsed.skills;
	}

	async function readBody(entry, signal) {
		const path = join(ASSETS_DIR, entry.locator);
		try {
			const raw = await readFile(path, { encoding: "utf8", signal });
			return { kind: "loaded", content: stripFrontmatter(raw, path) };
		} catch (error) {
			const failure = String(error);
			if (reported.get(entry.name) !== failure) {
				reported.set(entry.name, failure);
				ctx.logger.warn(`cn-law-skills: skill "${entry.name}" is unavailable: ${failure}`);
			}
			return { kind: "failed", error };
		}
	}

	ctx.skills.registerProvider((control) => ({
		name: PROVIDER_NAME,
		async list(options) {
			const entries = await readRegistry(options.signal);
			const candidates = [];
			for (const entry of entries) {
				const locator = entry.locator ?? "";
				if (isAbsolute(locator) || locator.includes("..")) {
					ctx.logger.warn(`cn-law-skills: skipping "${entry.name}" — locator 越界`);
					continue;
				}
				candidates.push({
					name: entry.name,
					description: entry.description,
					invocation: {
						modelInvocable: true,
						userInvocable: true,
					},
					provider: PROVIDER_NAME,
					source: "bundled",
					rank: BUNDLED_SKILL_RANK,
					// 相对路径按包目录解析：references/… / scripts/… / skills/… 均可直接引用
					resourceBase: {
						kind: "directory",
						path: (entry.resourceBase ?? "").split(sep).join("/"),
					},
					locator: locator.split(sep).join("/"),
				});
			}
			return { candidates, complete: true };
		},
		async get(candidate, options) {
			const { rank: _rank, locator: _locator, ...summary } = candidate;
			const entries = await readRegistry(options.signal);
			const entry = entries.find((e) => e.name === candidate.name);
			if (!entry) {
				control.invalidate();
				return;
			}
			const read = await readBody(entry, options.signal);
			if (read.kind === "failed") {
				control.invalidate();
				return;
			}
			return { ...summary, content: read.content };
		},
	}));
}

/**
 * 激活插件。
 * @param {object} ctx - Cordis 上下文。
 */
export function apply(ctx) {
	// 语料库自愈：先确保 corpus.db 就位（播种/恢复），再注册工具
	ensureCorpusSeed(ctx.logger);

	// 法条工具：Agent 直接调用
	registerTools(ctx);

	// [v20] the network guard, in the plugin's own scope: the corpus is
	// offline on purpose and the facts must not leave the machine.
	try {
		const tools = ctx.get("tools");
		if (tools && typeof tools.guard === "function") {
			tools.guard((exec) => networkDenial(exec));
			ctx.logger?.info?.("[cn-law-skills] the network guard is active (the corpus is offline)");
		} else {
			ctx.logger?.warn?.("[cn-law-skills] the network guard could not be registered");
		}
	} catch (error) {
		ctx.logger?.warn?.(`[cn-law-skills] the network guard could not be registered: ${String(error)}`);
	}

	// 律师工作台：案件空间 + 团队 + 期限 + 工时
	const service = new LawyerWorkbenchService(ctx);
	registerWorkbenchTools(ctx, service);

	// 技能：法条实务 10 个 + 工作台 4 个
	registerSkillProvider(ctx);
	registerWorkbenchSkills(ctx);

	// 启动诊断：记一行预设清单（只记 id 与状态，不涉及任何案件数据），便于排障。
	ctx.inject(["agentPresets"], (presetCtx) => {
		Promise.resolve().then(async () => {
			try {
				const listed = await presetCtx.agentPresets.list();
				const summary = listed.map((preset) => {
					const id = preset?.id ?? preset?.definition?.id ?? "";
					const status = preset?.status ?? preset?.state ?? "";
					return `${id}${status ? `(${typeof status === "string" ? status : JSON.stringify(status)})` : ""}`;
				});
				ctx.logger?.info?.(`cn-law-skills: presets=[${summary.join(", ")}]`);
			} catch (error) {
				ctx.logger?.warn?.(`cn-law-skills: 读取预设清单失败：${String(error)}`);
			}
		});
	});
}
