/**
 * 随包技能 provider：向 DSH 的 skill registry 注册律师工作台的方法技能。
 *
 * Host 全局注册一次；律师助手预设作用域内也会再注册一次（相同内容、名称相同，预设层优先），
 * 确保无论从哪个入口查看技能目录都能看到它们。
 *
 * 元数据（name / description / whenToUse / argument-hint）**只从各 SKILL.md 的
 * frontmatter 读**——不在本文件里另抄一份，避免两处文案漂移。
 */
import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 与 DSH `@deepseek-ai/dsh-skill` 的 BUNDLED_SKILL_RANK 相同的数值；此处取常量以免技能模块强依赖 DSH 运行时（便于纯 Node 单测）。 */
const BUNDLED_SKILL_RANK = 600;

/** 技能目录的绝对路径（POSIX 分隔符）。 */
export const SKILLS_DIR = fileURLToPath(new URL('../skills/', import.meta.url)).split('\\').join('/');

/** provider 名。 */
const PROVIDER = 'lawyer-workbench';

/** 随包技能清单（只列名字与位置；文案在各自的 SKILL.md 里）。 */
export const SKILLS = [
	{ name: 'lawyer-workbench', locator: 'lawyer-workbench/SKILL.md' },
	{ name: 'lawyer-assistant-mode', locator: 'lawyer-assistant-mode/SKILL.md' },
	{ name: 'lawbench-data', locator: 'lawbench-data/SKILL.md' },
	{ name: 'lawyer-team', locator: 'lawyer-team/SKILL.md' },
];

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u;

/**
 * 拆出 frontmatter 与正文。只认单行 `key: value`（本包四份技能都用这种写法）。
 * @param {string} raw - 文件原文。
 * @param {string} path - 文件路径（报错用）。
 * @returns {{meta: Record<string,string>, body: string}} 元数据与正文。
 */
function splitFrontmatter(raw, path) {
	const match = FRONTMATTER.exec(raw);
	if (!match) throw new Error(`cn-law-skills: ${path} has no YAML frontmatter`);
	const meta = {};
	for (const line of match[1].split(/\r?\n/)) {
		const km = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
		if (km) meta[km[1]] = km[2].trim();
	}
	return { meta, body: raw.slice(match[0].length).trim() };
}

/**
 * 在调用者所在作用域注册随包技能 provider。
 * @param {object} ctx - 拥有 `skills` 服务的上下文（Host 根或预设子上下文）。
 */
export function registerSkills(ctx) {
	const skills = ctx.get('skills');
	if (skills === undefined) return;
	skills.registerProvider((control) => ({
		name: PROVIDER,
		async list() {
			const out = [];
			for (const skill of SKILLS) {
				try {
					const raw = await readFile(join(SKILLS_DIR, skill.locator), { encoding: 'utf8' });
					const { meta } = splitFrontmatter(raw, skill.locator);
					out.push({
						name: meta.name || skill.name,
						description: meta.description ?? '',
						whenToUse: meta.whenToUse ?? '',
						invocation: { modelInvocable: true, userInvocable: true },
						provider: PROVIDER,
						source: 'bundled',
						rank: BUNDLED_SKILL_RANK,
						resourceBase: { kind: 'directory', path: SKILLS_DIR },
						locator: skill.locator,
					});
				} catch {
					// 单个技能文件读不到不应拖垮其余三个；运行时按名称仍可定位。
					out.push({
						name: skill.name,
						description: '',
						whenToUse: '',
						invocation: { modelInvocable: true, userInvocable: true },
						provider: PROVIDER,
						source: 'bundled',
						rank: BUNDLED_SKILL_RANK,
						resourceBase: { kind: 'directory', path: SKILLS_DIR },
						locator: skill.locator,
					});
				}
			}
			return out;
		},
		async get(candidate, options) {
			const skill = SKILLS.find((entry) => entry.name === candidate.name);
			if (skill === undefined) return undefined;
			const locator = skill.locator;
			if (isAbsolute(locator) || locator.includes('..')) return undefined;
			try {
				const raw = await readFile(join(SKILLS_DIR, locator), { encoding: 'utf8', signal: options?.signal });
				const { meta, body } = splitFrontmatter(raw, locator);
				const summary = {
					name: candidate.name,
					description: meta.description ?? candidate.description ?? '',
					whenToUse: meta.whenToUse ?? candidate.whenToUse ?? '',
					invocation: candidate.invocation ?? { modelInvocable: true, userInvocable: true },
					provider: candidate.provider ?? PROVIDER,
					source: candidate.source ?? 'bundled',
					resourceBase: candidate.resourceBase ?? { kind: 'directory', path: SKILLS_DIR },
				};
				return { ...summary, content: body };
			} catch (error) {
				if (options?.signal?.aborted) return undefined;
				control.invalidate();
				throw error;
			}
		},
	}));
}
