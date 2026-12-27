/**
 * 随包技能 provider：向 DSH 的 skill registry 注册律师工作台的方法技能。
 *
 * Host 全局注册一次；律师助手预设作用域内也会再注册一次（相同内容、名称相同，预设层优先），
 * 确保无论从哪个入口查看技能目录都能看到它们。技能正文按需从磁盘读取。
 */
import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 与 DSH `@deepseek-ai/dsh-skill` 的 BUNDLED_SKILL_RANK 相同的数值；此处取常量以免技能模块强依赖 DSH 运行时（便于纯 Node 单测）。 */
const BUNDLED_SKILL_RANK = 600;

/** 技能目录的绝对路径（POSIX 分隔符）。 */
export const SKILLS_DIR = fileURLToPath(new URL('../skills/', import.meta.url)).split('\\').join('/');

/** 随包技能清单。 */
export const SKILLS = [
	{
		name: 'lawyer-workbench',
		description: '律师工作台操作手册：跨对话管理项目、进展、任务、期限、资料、研究依据与工时；说明 lawbench_matter / lawbench_record / lawbench_verify / lawbench_team / lawbench_data 工具的调用方式、权限边界与不确定性标注。',
		whenToUse: '当用户提到某个案件/项目、要求记录或查询案件进展、期限、任务、证据/资料整理、检索依据入库，或需要先了解律师工作台里有什么时加载。',
		locator: 'lawyer-workbench/SKILL.md',
	},
	{
		name: 'lawyer-assistant-mode',
		description: '律师助手工作模式的行为准则：严谨、管理清晰、不越权、有依据；规定事实/假设/结论分离、法条核验纪律、期限与文书谨慎义务、权限升级与本地优先原则。',
		whenToUse: '在“律师助手”工作模式下处理任何法律实务任务时加载；其他模式需要按律师标准输出时也可参考。',
		locator: 'lawyer-assistant-mode/SKILL.md',
	},
	{
		name: 'lawbench-data',
		description: '律师工作台 JSON 数据协议：以 JSON 批量读取（export）与更新（import，默认预检 dryRun）项目、进展、期限、资料、依据、成员档案、能力画像与办案分工等业务数据；给出字段说明、示例、幂等 upsert 规则、调用者权限约束与脚本化流程（lawbench_data）。',
		whenToUse: '当需要一次性导入/更新多条工作台记录、批量维护团队成员档案与能力画像、把外部数据（CSV/Excel/其他系统导出的 JSON）整理进工作台、做数据备份或迁移，或需要知道工作台 JSON 字段格式时加载。',
		locator: 'lawbench-data/SKILL.md',
	},
	{
		name: 'lawyer-team',
		description: '合伙人视角的团队管理与办案分工方法：团队人员档案、能力画像（专业领域×1–5级×依据）、负荷与在手案件口径、为项目推荐/比较人选（lawbench_team）、分配与调整分工（assignment 提案由合伙人批准）、带教与复核提示；明确不做自动绩效定论与强制排班。',
		whenToUse: '当用户以合伙人/管理者身份询问“谁适合办这个案子”“团队现在谁忙谁闲”“帮我分配/调整办案人员”“建一份律师档案或能力画像”“某人手上有哪些案子”时加载。',
		locator: 'lawyer-team/SKILL.md',
	},
];

function stripFrontmatter(raw, path) {
	const match = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/u.exec(raw);
	if (!match) throw new Error(`cn-law-workbench: ${path} has no YAML frontmatter`);
	return raw.slice(match[0].length).trim();
}

/**
 * 在调用者所在作用域注册随包技能 provider。
 * @param {object} ctx - 拥有 `skills` 服务的上下文（Host 根或预设子上下文）。
 */
export function registerSkills(ctx) {
	const skills = ctx.get('skills');
	if (skills === undefined) return;
	skills.registerProvider((control) => ({
		name: 'lawyer-workbench',
		async list() {
			return SKILLS.map((skill) => ({
				name: skill.name,
				description: skill.description,
				whenToUse: skill.whenToUse,
				invocation: { modelInvocable: true, userInvocable: true },
				provider: 'lawyer-workbench',
				source: 'bundled',
				rank: BUNDLED_SKILL_RANK,
				resourceBase: { kind: 'directory', path: SKILLS_DIR },
				locator: skill.locator,
			}));
		},
		async get(candidate, options) {
			const skill = SKILLS.find((entry) => entry.name === candidate.name);
			if (skill === undefined) return undefined;
			const locator = skill.locator;
			if (isAbsolute(locator) || locator.includes('..')) return undefined;
			try {
				const raw = await readFile(join(SKILLS_DIR, locator), { encoding: 'utf8', signal: options?.signal });
				const { rank: _rank, locator: _locator, ...summary } = candidate;
				return { ...summary, content: stripFrontmatter(raw, locator) };
			} catch (error) {
				if (options?.signal?.aborted) return undefined;
				control.invalidate();
				throw error;
			}
		},
	}));
}
