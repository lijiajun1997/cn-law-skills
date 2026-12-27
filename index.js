import { readFile } from "node:fs/promises";
import { isAbsolute, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { BUNDLED_SKILL_RANK } from "@deepseek-ai/dsh-skill";
import { registerTools } from "./lib/tools.js";

/**
 * cn-law-skills —— 中国大陆法 / 域外法技能包。
 *
 * 注册一个 skill provider，向会话暴露本包内的 9 个技能。
 *
 * **零运行时依赖**：目录元数据（name / description / argument-hint / whenToUse）
 * 预先写在 `assets/registry.json`，由 `tools/build-registry.py` 从各 SKILL.md 生成，
 * 因此本文件不需要解析 YAML —— 这既让本地链接安装（pnpm link）也能跑，
 * 也让列举技能目录时不必读磁盘。
 *
 * `resourceBase` 指向技能**所属的包目录**而不是技能文件所在目录 ——
 * 场景技能（如 cn-law-contract）与包级技能（cn-law-practice）共用同一个
 * 知识层目录，技能正文里的 `references/…`、`scripts/…`、`skills/…`
 * 相对路径因此原样可用，不需要为每个子技能复制一份知识层。
 */

/** 清单文件位置。 */
const REGISTRY_PATH = fileURLToPath(new URL("./assets/registry.json", import.meta.url));

/** provider 名（出现在技能的 provider 字段里）。 */
const PROVIDER_NAME = "cn-law";

/** Cordis 插件名。 */
const name = "cn-law-skills";

/** 依赖的 service：技能注册 + 工具注册。 */
const inject = ["skills", "tools"];

/** 去掉 SKILL.md 的 frontmatter，返回正文。 */
function stripFrontmatter(raw, path) {
	const match = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/u.exec(raw);
	if (!match) {
		throw new Error(`cn-law-skills: ${path} has no YAML frontmatter`);
	}
	return raw.slice(match[0].length).trim();
}

/**
 * 注册技能 provider。
 *
 * @param ctx - 携带 skill registry 的上下文
 */
function apply(ctx) {
	const reported = new Map();

	// 工具层：把确定性能力做成 Agent 可直接调用的工具，
	// 免去「找解释器 → 找脚本 → 拼参数」这几轮环境考古。
	registerTools(ctx);

	async function readRegistry(signal) {
		const raw = await readFile(REGISTRY_PATH, { encoding: "utf8", signal });
		const parsed = JSON.parse(raw);
		if (!Array.isArray(parsed.skills) || parsed.skills.length === 0) {
			throw new Error("cn-law-skills: assets/registry.json lists no skills");
		}
		return parsed.skills;
	}

	async function readBody(entry, signal) {
		const path = join(fileURLToPath(new URL("./assets/", import.meta.url)), entry.locator);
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

export { apply, inject, name };
