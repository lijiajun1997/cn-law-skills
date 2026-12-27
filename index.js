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
import { isAbsolute, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { BUNDLED_SKILL_RANK } from "@deepseek-ai/dsh-skill";

import { registerTools } from "./lib/tools.js";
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
	// 法条工具：Agent 直接调用
	registerTools(ctx);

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
