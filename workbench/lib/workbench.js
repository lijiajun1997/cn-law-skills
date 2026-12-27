/**
 * 律师工作台 Host 服务 —— 数据操作、权限分级、确定性工具桥接与 Remote 入口。
 *
 * 同一套 dispatch 同时服务两类调用者：
 * - Client UI（经 Typert Gateway 的 `lawyerWorkbench/execute`，视为 `user`）；
 * - Agent 工具（经 `dispatch`，视为 `agent`）。
 *
 * 权限分级（「不越权」的落点）：
 * - 删除项目、将项目改为「结案/归档」、删除关键记录、批准/驳回待确认事项，只有用户可执行；
 * - Agent 发起这些动作时得到一条「待确认事项」，由用户在面板里批准后才会生效；
 * - Agent 不能把期限标记为已核验，也不能把研究条目标为已核验——只有工具实际核验或用户确认才可以。
 */
import { randomUUID } from 'node:crypto';
import { readdir, stat } from 'node:fs/promises';
import { basename, extname, isAbsolute, resolve } from 'node:path';
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { WorkbenchStore, workbenchDomain } from './store.js';
import {
	ACTIVE_STATUSES, ASSIGNABLE_MEMBER_STATUSES, ASSIGNMENT_ROLES, ASSIGNMENT_STATUSES, CAPABILITY_LABELS, DATA_KINDS, DEADLINE_STATUSES,
	DEFAULT_SETTINGS, DOC_CATEGORIES, KINDS, MATTER_CHILD_KINDS, MATTER_STATUSES, MEMBER_ROLES, MEMBER_STATUSES, ModelError,
	NO_EGRESS_CONFIDENTIALITY, PRACTICE_AREAS, RECORDS, TASK_OPEN_STATUSES, TERMINAL_STATUSES,
	daysBetween, deadlineState, isActiveMatter, localDate, maskIdNumber, normalizeRecord, normalizeSettings,
	stagePosition, taskProgress,
} from './model.js';
import { detectAssetsDir, lookupArticle, runPractice, verifyCitations } from './external.js';
import { buildTeamOverview, inferRequiredAreas, suggestStaffing, workloadOf, withWorkload } from './team.js';

const REMOTE_DESCRIPTOR = '@deepseek-ai/dsh-typert-protocol/remote-methods';

/** 错误码：需要用户确认而不是执行失败。 */
export class ActionError extends Error {
	constructor(code, message, details) {
		super(message);
		this.name = 'ActionError';
		this.code = code;
		this.details = details;
	}
}

const AGENT_DIRECT_DELETE = new Set(['task', 'note', 'link']);

function nowIso() {
	return new Date().toISOString();
}

function str(value, fallback = '') {
	return typeof value === 'string' ? value : fallback;
}

function isObject(value) {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** JSON 批量导入的处理顺序：先人员与项目，再其从属记录，最后是依赖人与项目的分工。 */
const DATA_IMPORT_ORDER = ['member', 'matter', 'party', 'event', 'task', 'deadline', 'doc', 'note', 'research', 'time', 'link', 'assignment'];
const DATA_AUDIT_FIELDS = new Set(['createdAt', 'updatedAt', 'createdBy', 'updatedBy', 'sessionId', 'actor']);

/** 把导入 JSON 的键（单数实体名、存储表名或复数别名）解析为实体种类。 */
function resolveDataKind(key) {
	for (const kind of DATA_IMPORT_ORDER) {
		const table = RECORDS[kind].table;
		if (key === kind || key === table || key === `${kind}s` || key === table.replaceAll('_', '')) return kind;
	}
	if (key === 'timeEntries' || key === 'timeentries') return 'time';
	return undefined;
}

/** 将字段规格投影为可读的 JSON Schema 风格说明（用于 data.schema）。 */
function describeField(spec) {
	const out = {};
	switch (spec.type) {
		case 'str': out.type = 'string'; break;
		case 'enum': out.type = 'string'; out.enum = [...spec.values]; break;
		case 'num': out.type = 'number'; break;
		case 'int': out.type = 'integer'; break;
		case 'bool': out.type = 'boolean'; break;
		case 'date': out.type = 'string'; out.format = 'date (YYYY-MM-DD)'; break;
		case 'iso': out.type = 'string'; out.format = 'ISO 8601 datetime'; break;
		case 'strarr': out.type = 'array'; out.items = { type: 'string' }; break;
		case 'numarr': out.type = 'array'; out.items = { type: 'number' }; break;
		case 'obj': out.type = 'object'; out.properties = Object.fromEntries(Object.entries(spec.shape).map(([key, child]) => [key, describeField(child)])); break;
		case 'arr': out.type = 'array'; out.items = { type: 'object', properties: Object.fromEntries(Object.entries(spec.shape).map(([key, child]) => [key, describeField(child)])) }; break;
		case 'json': out.type = 'any (JSON)'; break;
		default: out.type = String(spec.type);
	}
	if (spec.required) out.required = true;
	if (spec.min !== undefined) out.minimum = spec.min;
	if (spec.max !== undefined) out.maximum = spec.max;
	if (spec.d !== undefined) out.default = spec.d;
	return out;
}

/** 把 JSON 中的新记录整理为可交给 dispatch(kind+'.add') 的负载。 */
function prepareImportCreate(kind, rec) {
	const payload = {};
	for (const [key, value] of Object.entries(rec)) {
		if (DATA_AUDIT_FIELDS.has(key) || key === 'policyBypass') continue;
		payload[key] = value;
	}
	if (kind === 'matter') {
		// 新建项目一律非终态；Agent 传入终态会在 createMatter 被置为立项，这里不改动 user 导入的历史数据。
		if (payload.status === undefined) delete payload.status;
	}
	return payload;
}

/** 计算一份 JSON 记录相对现有记录的字段差异（忽略审计字段与调用者无权改写的字段）。 */
function importPatch(kind, existing, rec, actor) {
	const patch = {};
	for (const [key, value] of Object.entries(rec)) {
		if (key === 'id' || DATA_AUDIT_FIELDS.has(key) || key === 'policyBypass') continue;
		if (value === undefined) continue;
		if (actor === 'agent') {
			if (kind === 'party' && key === 'idNumber' && typeof value === 'string' && value.includes('*')) continue; // 脱敏导出值不回写
			if (kind === 'research' && (key === 'articles' || key === 'report')) continue;
			if (kind === 'doc' && key === 'citations') continue;
			if (kind === 'deadline' && key === 'verified') continue;
		}
		if (JSON.stringify(existing[key]) === JSON.stringify(value)) continue;
		if (kind === 'member' && key === 'capabilities' && Array.isArray(value)) {
			// 能力画像按领域去重、取较高等级后再比较，避免把规范化的排序差异当成修改。
			const normalized = normalizeRecord('member', { ...existing, capabilities: value }).capabilities;
			if (JSON.stringify(existing.capabilities) === JSON.stringify(normalized)) continue;
			patch[key] = value;
			continue;
		}
		patch[key] = value;
	}
	return patch;
}

function addDays(date, days) {
	const d = new Date(`${date}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
}

function sortByDateDesc(records, field = 'date') {
	return [...records].sort((a, b) => String(b[field] ?? '').localeCompare(String(a[field] ?? '')) || String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
}

function deriveNextAction(matter, openTasks, upcomingDeadlines) {
	if (matter.nextAction) return matter.nextAction;
	const sorted = [...openTasks].filter((task) => task.status !== '已取消').sort((a, b) => String(a.due || '9999').localeCompare(String(b.due || '9999')));
	if (sorted.length > 0) return `${sorted[0].title}${sorted[0].due ? `（${sorted[0].due} 前）` : ''}`;
	if (upcomingDeadlines.length > 0) return `${upcomingDeadlines[0].title}（${upcomingDeadlines[0].dueDate}）`;
	return matter.nextAction;
}

/**
 * 工作台服务。类由插件的 apply 用 `new` 创建；原型上的 Remote 标记在模块加载时写入。
 */
export class LawyerWorkbenchService extends TypertRemoteService {
	/**
	 * @param {object} ctx - Host 上下文（需已注入 storageDomain）。
	 */
	constructor(ctx) {
		super(ctx, 'lawyerWorkbench');
		/** @type {WorkbenchStore | undefined} */
		this.store = undefined;
		this.ready = ctx.storageDomain.open(workbenchDomain).then((domain) => {
			this.store = new WorkbenchStore(domain);
			return this.store;
		});
		ctx.effect(() => () => this.disposeStore(), 'lawyerWorkbench.store');
	}

	async disposeStore() {
		const store = this.store;
		if (store === undefined) return;
		await store.chain;
		await store.domain.close();
		this.store = undefined;
	}

	async getStore() {
		return this.ready;
	}

	/* ───────────────────── Remote 入口（Client UI） ───────────────────── */

	/**
	 * 返回工作台聚合快照，供 UI 渲染。
	 * @returns {Promise<object>} 快照。
	 */
	async snapshot() {
		const store = await this.getStore();
		const today = localDate();
		const revision = store.revision;
		const matters = store.all('matter');
		const tasks = store.all('task');
		const deadlines = store.all('deadline');
		const events = store.all('event');
		const docs = store.all('doc');
		const proposals = store.all('proposal');
		const assignments = store.all('assignment');
		const members = withWorkload(store.all('member'), assignments, matters);
		const enrichedMatters = matters.map((matter) => {
			const ownTasks = tasks.filter((t) => t.matterId === matter.id);
			const ownDeadlines = deadlines.filter((d) => d.matterId === matter.id && d.status === '待办')
				.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
			const states = ownDeadlines.map((d) => ({ ...d, ...deadlineState(d, today) }));
			const progress = taskProgress(ownTasks);
			const lastActivity = [matter.updatedAt, ...events.filter((e) => e.matterId === matter.id).map((e) => e.createdAt)]
				.filter(Boolean).sort().at(-1) ?? matter.updatedAt;
			return {
				...matter,
				progress,
				stagePos: stagePosition(matter),
				nextActionResolved: deriveNextAction(matter, ownTasks.filter((t) => TASK_OPEN_STATUSES.includes(t.status)), states),
				counts: {
					events: events.filter((e) => e.matterId === matter.id).length,
					docs: docs.filter((d) => d.matterId === matter.id).length,
					openTasks: ownTasks.filter((t) => TASK_OPEN_STATUSES.includes(t.status)).length,
					deadlines: ownDeadlines.length,
					overdue: states.filter((d) => d.urgency === 'overdue').length,
					soon: states.filter((d) => d.urgency === 'soon').length,
					members: assignments.filter((a) => a.matterId === matter.id && a.status === '在任').length,
				},
				nextDeadline: states[0] ? { id: states[0].id, title: states[0].title, dueDate: states[0].dueDate, daysLeft: states[0].daysLeft, urgency: states[0].urgency } : null,
				lastActivity,
				active: isActiveMatter(matter),
			};
		});
		const skills = [];
		try {
			const catalog = this.ctx.get('skills');
			const listed = catalog === undefined ? [] : await catalog.list({});
			for (const skill of listed) {
				skills.push({
					name: skill.name,
					description: skill.description,
					whenToUse: skill.whenToUse ?? '',
					provider: skill.provider ?? '',
					source: skill.source ?? '',
					invocable: skill.invocation?.modelInvocable !== false,
					legal: String(skill.provider ?? '').includes('cn-law') || String(skill.name ?? '').startsWith('cn-law-') || String(skill.name ?? '').startsWith('prc-legal') || String(skill.name ?? '').startsWith('yuandian') || ['lawyer-workbench', 'lawyer-assistant-mode'].includes(skill.name),
				});
			}
		} catch (error) {
			this.ctx.logger?.warn?.(`lawyerWorkbench: 读取技能目录失败：${String(error)}`);
		}
		const presets = [];
		try {
			const registry = this.ctx.get('agentPresets');
			const listed = registry === undefined ? [] : await registry.list();
			for (const preset of listed) {
				presets.push({ id: preset.id ?? preset.definition?.id ?? '', name: preset.name ?? preset.definition?.name ?? preset.id ?? '', description: preset.description ?? preset.definition?.description ?? '' });
			}
		} catch {
			// 预设清单是附加信息，读取失败不影响工作台。
		}
		const assetsDir = await detectAssetsDir(store.settings()).catch(() => undefined);
		const payload = {
			revision,
			today,
			matters: enrichedMatters,
			parties: store.all('party'),
			events: sortByDateDesc(events, 'date'),
			tasks: [...tasks].sort((a, b) => String(a.due || '9999').localeCompare(String(b.due || '9999'))),
			deadlines: deadlines.map((d) => ({ ...d, ...deadlineState(d, today), matterName: matters.find((m) => m.id === d.matterId)?.name ?? '' }))
				.sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
			docs: [...docs].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))),
			notes: sortByDateDesc(store.all('note'), 'date'),
			research: [...store.all('research')].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))),
			timeEntries: [...store.all('time')].sort((a, b) => String(b.date).localeCompare(String(a.date))),
			links: store.all('link'),
			proposals: [...proposals].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
			bindings: store.all('binding'),
			members: [...members].sort((a, b) => Number(a.status === '已离职') - Number(b.status === '已离职') || MEMBER_ROLES.indexOf(a.role) - MEMBER_ROLES.indexOf(b.role) || a.name.localeCompare(b.name, 'zh-Hans-CN')),
			assignments: [...assignments].sort((a, b) => String(b.assignedAt).localeCompare(String(a.assignedAt)) || String(b.createdAt).localeCompare(String(a.createdAt))),
			settings: store.settings(),
			runtime: { assetsDir: assetsDir ?? '', cnLawAvailable: assetsDir !== undefined },
			skills: skills.sort((a, b) => Number(b.legal) - Number(a.legal) || a.name.localeCompare(b.name)),
			presets,
			descriptors: { kinds: KINDS, categories: DOC_CATEGORIES, practiceAreas: PRACTICE_AREAS, memberRoles: MEMBER_ROLES, assignmentRoles: ASSIGNMENT_ROLES },
		};
		return JSON.parse(JSON.stringify(payload));
	}

	/**
	 * 执行一次用户界面发起的操作。
	 * @param {{action: string, payload?: object}} request - 操作名与参数。
	 * @returns {Promise<object>} 操作结果。
	 */
	async execute(request) {
		if (!isObject(request) || typeof request.action !== 'string') throw new ActionError('bad-request', '缺少 action');
		return this.dispatch(request.action, isObject(request.payload) ? request.payload : {}, 'user', '');
	}

	/**
	 * 读取一份技能的正文（供 UI 预览）。
	 * @param {{name: string}} request - 技能名。
	 * @returns {Promise<object>} 技能详情。
	 */
	async readSkill(request) {
		const name = str(request?.name);
		if (name === '') throw new ActionError('bad-request', '缺少技能名');
		const registry = this.ctx.get('skills');
		if (registry === undefined) throw new ActionError('unavailable', '技能目录服务不可用');
		const skill = await registry.get(name, {});
		if (skill === undefined) throw new ActionError('not-found', `没有名为 ${name} 的技能`);
		return { name: skill.name, description: skill.description, whenToUse: skill.whenToUse ?? '', provider: skill.provider ?? '', source: skill.source ?? '', resourceBase: skill.resourceBase ?? null, content: skill.content ?? '' };
	}

	/* ───────────────────── 权限与提案 ───────────────────── */

	async propose(store, action, args, actorMeta, reason, options = {}) {
		const kind = action.startsWith('assignment.') ? '人员调配' : action.startsWith('matter.setStatus') ? '状态变更' : action.includes('delete') || action.includes('.remove') ? '删除' : '其他';
		// 提案要挂在真正的项目下：args.id 可能是期限、任务、分工等记录，需要回溯其 matterId。
		let matterId = str(options.matterId ?? args.matterId);
		if (!matterId && args.id) {
			for (const candidate of ['matter', 'deadline', 'task', 'doc', 'event', 'party', 'research', 'time', 'note', 'link', 'assignment']) {
				const target = store.get(candidate, String(args.id));
				if (target !== undefined) { matterId = candidate === 'matter' ? target.id : target.matterId; break; }
			}
		}
		if (!matterId && action === 'member.delete') matterId = '';
		const record = normalizeRecord('proposal', {
			id: this.newId('proposal'),
			matterId,
			kind,
			targetKind: options.targetKind ?? 'action',
			targetId: str(options.targetId ?? args.id),
			targetLabel: str(options.targetLabel),
			payload: { action, args },
			reason: reason || `Agent 请求执行 ${action}，需用户确认。`,
			status: '待确认',
			createdAt: nowIso(),
			createdBy: actorMeta.actor,
			sessionId: actorMeta.sessionId,
		});
		await store.put('proposal', record);
		return { ok: true, pending: true, proposal: this.publicRecord('proposal', record), message: `此操作需要用户确认，已登记为待确认事项 ${record.id}。在用户于工作台批准之前不会生效。` };
	}

	publicRecord(kind, record) {
		if (kind === 'party') return { ...record, idNumber: maskIdNumber(record.idNumber) };
		return record;
	}

	/* ───────────────────── 统一分发 ───────────────────── */

	/**
	 * 执行一项工作台操作。UI 与 Agent 工具共用此入口。
	 * @param {string} action - 操作名，如 `matter.create`。
	 * @param {object} payload - 参数。
	 * @param {'user'|'agent'} actor - 调用者身份。
	 * @param {string} sessionId - Agent 所在会话（用户界面调用为空）。
	 * @returns {Promise<object>} 操作结果。
	 */
	async dispatch(action, payload = {}, actor = 'user', sessionId = '') {
		const store = await this.getStore();
		const meta = { actor, sessionId };
		const request = isObject(payload) ? payload : {};
		const [entity, verb] = action.split('.');

		if (entity === 'proposal') {
			if (verb === 'list') return { proposals: store.all('proposal') };
			if (verb === 'decide') {
				if (actor !== 'user') throw new ActionError('forbidden', '只有用户可以批准或驳回待确认事项。');
				return this.decideProposal(store, request, meta);
			}
			if (verb === 'approve') {
				if (actor !== 'user') throw new ActionError('forbidden', '只有用户可以批准待确认事项。');
				return this.decideProposal(store, { ...request, decision: 'approve' }, meta);
			}
			if (verb === 'reject') {
				if (actor !== 'user') throw new ActionError('forbidden', '只有用户可以驳回待确认事项。');
				return this.decideProposal(store, { ...request, decision: 'reject' }, meta);
			}
		}

		if (action === 'settings.get') return { settings: store.settings() };
		if (action === 'settings.update') {
			if (actor !== 'user') throw new ActionError('forbidden', 'Agent 不能修改工作台设置（网络策略、目录等）。');
			return this.updateSettings(store, request.patch ?? request, meta);
		}
		if (action === 'matter.context') return this.matterContext(store, request, meta);
		if (action === 'matter.brief' || action === 'brief') return this.brief(store, request, meta);
		if (action === 'matter.list') return { matters: this.listMatters(store, request) };
		if (action === 'matter.setStatus') {
			const target = await this.require(store, 'matter', request.id);
			const status = str(request.status);
			if (!MATTER_STATUSES.includes(status)) throw new ActionError('invalid', `状态应为：${MATTER_STATUSES.join(' / ')}`);
			if (actor === 'agent' && TERMINAL_STATUSES.includes(status)) {
				return this.propose(store, 'matter.setStatus', { id: target.id, status, reason: str(request.reason, `拟将项目「${target.name}」状态改为「${status}」`) }, meta, str(request.reason) || `Agent 请求将项目「${target.name}」置为「${status}」。该状态对外生效，需用户确认。`);
			}
		}
		if (action === 'matter.delete' && actor === 'agent') {
			const target = await this.require(store, 'matter', request.id);
			return this.propose(store, 'matter.delete', { id: target.id }, meta, `Agent 请求删除项目「${target.name}」及其全部关联记录。`);
		}
		if ((verb === 'delete' || verb === 'remove') && RECORDS[entity] !== undefined && entity !== 'matter' && entity !== 'assignment' && actor === 'agent' && !(entity === 'binding') && !(entity === 'proposal') && !AGENT_DIRECT_DELETE.has(entity)) {
			const target = await this.require(store, entity, request.id);
			const options = entity === 'member' ? { targetKind: 'member', targetId: target.id, targetLabel: target.name } : {};
			return this.propose(store, `${entity}.${verb}`, { id: target.id }, meta, `Agent 请求删除${RECORDS[entity].label}「${target.title ?? target.name ?? target.id}」。`, options);
		}
		if (entity === 'team') {
			if (verb === 'overview') return this.teamOverview(store, request);
			if (verb === 'suggest') return this.teamSuggest(store, request);
			if (verb === 'workload') {
				const member = await this.require(store, 'member', request.memberId ?? request.id);
				return { memberId: member.id, name: member.name, workload: workloadOf(member, store.all('assignment'), store.all('matter')) };
			}
			throw new ActionError('unknown-action', `未知团队操作：team.${verb}`);
		}
		if (entity === 'data') {
			if (verb === 'schema') return this.dataSchema(request);
			if (verb === 'export') return this.dataExport(store, request, meta);
			if (verb === 'import') {
				if (meta.actor === 'user' && request.confirm !== true) throw new ActionError('confirm-required', '导入会写入工作台数据；请确认（confirm: true）后执行。');
				return this.dataImport(store, request, meta);
			}
			throw new ActionError('unknown-action', `未知数据操作：data.${verb}`);
		}
		if (entity === 'assignment' && actor === 'agent' && ['add', 'create', 'update', 'patch', 'delete', 'remove'].includes(verb)) {
			const normalizedVerb = verb === 'create' ? 'add' : verb === 'patch' ? 'update' : verb === 'remove' ? 'delete' : verb;
			const args = normalizedVerb === 'add' ? { ...request } : normalizedVerb === 'update' ? { ...request } : { id: request.id };
			if (normalizedVerb === 'add') {
				const clean = { ...args };
				delete clean.policyBypass;
				const matter = await this.require(store, 'matter', clean.matterId);
				const member = await this.require(store, 'member', clean.memberId);
				const probe = normalizeRecord('assignment', { ...clean, id: str(clean.id) || this.newId('assignment'), assignedAt: str(clean.assignedAt) || localDate(), createdAt: nowIso(), updatedAt: nowIso() });
				if (probe.status === '在任') {
					if (!ASSIGNABLE_MEMBER_STATUSES.includes(member.status)) throw new ActionError('member-unavailable', `「${member.name}」当前状态为「${member.status}」，不能新增在任分工。`);
					if (store.all('assignment').some((item) => item.matterId === probe.matterId && item.memberId === probe.memberId && item.status === '在任')) throw new ActionError('already-assigned', `「${member.name}」已在本项目在任。如需调整请编辑现有分工。`);
				}
				const normalizedArgs = { id: probe.id, matterId: probe.matterId, memberId: probe.memberId, role: probe.role, allocationPct: probe.allocationPct, status: probe.status, assignedAt: probe.assignedAt, endAt: probe.endAt, note: probe.note };
				const reason = `Agent 提请人员调配：拟在项目「${matter.name}」安排 ${member.name} 担任 ${probe.role}，投入 ${probe.allocationPct}%。人员分配由合伙人决定，请确认。`;
				return this.propose(store, 'assignment.add', normalizedArgs, meta, reason, { matterId: matter.id });
			}
			if (normalizedVerb === 'update') {
				const target = await this.require(store, 'assignment', args.id);
				const member = store.get('member', target.memberId);
				const rawPatch = isObject(args.patch) ? { ...args.patch } : {};
				for (const key of ['id', 'createdAt', 'createdBy', 'sessionId', 'matterId', 'memberId', 'updatedAt', 'updatedBy', 'actor']) delete rawPatch[key];
				delete rawPatch.policyBypass;
				const merged = { ...target, ...rawPatch };
				if (merged.status === '在任') {
					merged.endAt = '';
					if (target.status !== '在任') {
						if (!ASSIGNABLE_MEMBER_STATUSES.includes(member.status)) throw new ActionError('member-unavailable', `「${member.name}」当前状态为「${member.status}」，不能重新启用分工。`);
						if (store.all('assignment').some((item) => item.id !== target.id && item.matterId === target.matterId && item.memberId === target.memberId && item.status === '在任')) throw new ActionError('already-assigned', `「${member.name}」已在本项目有另一项在任分工。`);
					}
				} else if (merged.status === '已结束' && !str(merged.endAt)) merged.endAt = localDate();
				const probe = normalizeRecord('assignment', merged);
				const normalizedPatch = { role: probe.role, allocationPct: probe.allocationPct, status: probe.status, assignedAt: probe.assignedAt, endAt: probe.endAt, note: probe.note };
				const reason = `Agent 提请调整分工：${member?.name ?? target.memberId} 的分工拟改为 ${probe.role}、投入 ${probe.allocationPct}%（${probe.status}），请合伙人确认。`;
				return this.propose(store, 'assignment.update', { id: target.id, patch: normalizedPatch }, meta, reason, { matterId: target.matterId });
			}
			const target = await this.require(store, 'assignment', args.id);
			const member = store.get('member', target.memberId);
			return this.propose(store, 'assignment.delete', args, meta, `Agent 提请移除分工：${member?.name ?? target.memberId}（${target.role}）。请合伙人确认。`, { matterId: target.matterId });
		}
		if (entity === 'matter') return this.matterAction(store, verb, request, meta);
		if (['party', 'event', 'task', 'deadline', 'doc', 'note', 'research', 'time', 'link', 'binding', 'proposal', 'member', 'assignment'].includes(entity)) {
			return this.recordAction(store, entity, verb, request, meta);
		}
		if (action === 'deadline.compute') return this.computeDeadline(request, store.settings());
		if (action === 'legal.lookup') return this.legalLookup(store, request, meta, false);
		if (action === 'legal.verifyText') return this.legalVerifyText(store, request, meta);
		throw new ActionError('unknown-action', `未知操作：${action}`);
	}

	/* ───────────────────── 项目 ───────────────────── */

	newId(kind) {
		const prefix = RECORDS[kind]?.prefix ?? 'x';
		return `${prefix}-${randomUUID().replaceAll('-', '').slice(0, 10)}`;
	}

	async require(store, kind, id) {
		const record = typeof id === 'string' && id !== '' ? store.get(kind, id) : undefined;
		if (record === undefined) throw new ActionError('not-found', `找不到${RECORDS[kind]?.label ?? kind}：${String(id ?? '（空）')}`);
		return record;
	}

	listMatters(store, filter = {}) {
		let matters = store.all('matter');
		if (filter.status) matters = matters.filter((m) => m.status === filter.status);
		if (filter.active === true) matters = matters.filter(isActiveMatter);
		if (filter.query) {
			const q = String(filter.query).toLowerCase();
			matters = matters.filter((m) => [m.name, m.code, m.client, m.opposing, m.caseNumber, m.cause, ...(m.tags ?? [])].join(' ').toLowerCase().includes(q));
		}
		return matters.sort((a, b) => Number(isActiveMatter(b)) - Number(isActiveMatter(a)) || String(b.updatedAt).localeCompare(String(a.updatedAt)));
	}

	async nextMatterCode(store) {
		const year = new Date().getFullYear();
		const prefix = `${store.settings().matterCodePrefix || 'M'}-${year}-`;
		let max = 0;
		for (const matter of store.all('matter')) {
			if (typeof matter.code === 'string' && matter.code.startsWith(prefix)) {
				const n = Number.parseInt(matter.code.slice(prefix.length), 10);
				if (Number.isFinite(n) && n > max) max = n;
			}
		}
		return `${prefix}${String(max + 1).padStart(3, '0')}`;
	}

	async bindSession(store, sessionId, matterId, meta) {
		if (!sessionId || !matterId || store.get('matter', matterId) === undefined) return undefined;
		const id = `b-${sessionId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80)}`;
		const existing = store.get('binding', id);
		if (existing?.matterId === matterId) return existing;
		const record = normalizeRecord('binding', {
			id,
			matterId,
			sessionId,
			boundAt: existing?.boundAt ?? nowIso(),
			note: existing && existing.matterId !== matterId ? `曾关联 ${existing.matterId}` : '',
			createdAt: existing?.createdAt ?? nowIso(),
			createdBy: meta.actor,
			sessionIdActor: meta.sessionId,
		});
		await store.put('binding', record);
		return record;
	}

	async touchMatter(store, matterId, meta) {
		if (!matterId) return;
		const matter = store.get('matter', matterId);
		if (matter === undefined) return;
		await store.put('matter', { ...matter, updatedAt: nowIso(), updatedBy: meta.actor });
	}

	async addSystemEvent(store, matterId, meta, event) {
		if (store.get('matter', matterId) === undefined) return undefined;
		const record = normalizeRecord('event', {
			id: this.newId('event'),
			matterId,
			date: localDate(),
			type: '其他',
			title: event.title,
			detail: event.detail ?? '',
			change: event.change ?? null,
			docIds: [],
			createdAt: nowIso(),
			createdBy: meta.actor,
			sessionId: meta.sessionId,
		});
		await store.put('event', record);
		return record;
	}

	async matterAction(store, verb, request, meta) {
		if (verb === 'create') return this.createMatter(store, request, meta);
		if (verb === 'update') return this.updateMatter(store, request, meta);
		if (verb === 'advanceStage') return this.advanceStage(store, request, meta);
		if (verb === 'delete' || verb === 'remove') return this.deleteMatter(store, request, meta);
		if (verb === 'bind') {
			const matterId = str(request.matterId ?? request.id);
			await this.require(store, 'matter', matterId);
			const sessionId = meta.sessionId || str(request.sessionId);
			if (!sessionId) throw new ActionError('bad-request', '缺少会话标识');
			const binding = await this.bindSession(store, sessionId, matterId, meta);
			return { ok: true, binding };
		}
		if (verb === 'get') {
			const matter = await this.require(store, 'matter', request.id);
			return { matter };
		}
		throw new ActionError('unknown-action', `未知项目操作：matter.${verb}`);
	}

	async createMatter(store, request, meta) {
		const input = { ...request };
		delete input.policyBypass;
		if (!input.id) input.id = this.newId('matter');
		if (!str(input.code)) input.code = await this.nextMatterCode(store);
		if (!str(input.openedAt)) input.openedAt = localDate();
		if (!str(input.status)) input.status = '立项';
		// 新建项目永远从非终态开始：Agent 不能通过新建（或 JSON 导入）直接创建已结案/已归档项目来绕过确认。
		if (meta.actor === 'agent' && TERMINAL_STATUSES.includes(input.status)) input.status = '立项';
		if (TERMINAL_STATUSES.includes(input.status) && !str(input.closedAt)) input.closedAt = localDate();
		input.createdAt = nowIso();
		input.updatedAt = input.createdAt;
		input.createdBy = meta.actor;
		input.sessionId = meta.sessionId;
		const record = normalizeRecord('matter', input);
		await store.put('matter', record);
		await this.addSystemEvent(store, record.id, meta, { title: '项目立项', detail: `${record.code} · ${record.type}${record.client ? ` · 委托人 ${record.client}` : ''}`, change: { field: 'created', to: record.status } });
		if (meta.sessionId) await this.bindSession(store, meta.sessionId, record.id, meta);
		return { ok: true, record };
	}

	async updateMatter(store, request, meta) {
		const existing = await this.require(store, 'matter', request.id);
		const patch = { ...(isObject(request.patch) ? request.patch : {}) };
		const protectedKeys = ['id', 'createdAt', 'createdBy', 'openedAt', 'closedAt'];
		for (const key of protectedKeys) delete patch[key];
		if ('status' in patch) {
			if (patch.status !== existing.status && meta.actor === 'agent' && TERMINAL_STATUSES.includes(patch.status)) {
				return this.propose(store, 'matter.setStatus', { id: existing.id, status: patch.status, reason: str(request.reason) }, meta, str(request.reason) || `Agent 请求将项目「${existing.name}」置为「${patch.status}」。`);
			}
		}
		if ('createdBy' in patch) delete patch.createdBy;
		const merged = { ...existing, ...patch };
		if (isObject(patch.conflict)) merged.conflict = { ...existing.conflict, ...patch.conflict };
		if ('custom' in merged) merged.custom = isObject(merged.custom) ? merged.custom : {};
		merged.updatedAt = nowIso();
		merged.updatedBy = meta.actor;
		const record = normalizeRecord('matter', merged);
		const changes = [];
		for (const field of ['status', 'stage', 'priority', 'risk', 'confidentiality', 'nextAction']) {
			if (record[field] !== existing[field]) changes.push({ field, from: existing[field], to: record[field] });
		}
		if (record.status !== existing.status) {
			if (TERMINAL_STATUSES.includes(record.status)) record.closedAt = localDate();
			else record.closedAt = '';
		}
		await store.put('matter', record);
		if (changes.some((c) => c.field === 'status')) {
			await this.addSystemEvent(store, record.id, meta, { title: `状态：${existing.status} → ${record.status}`, type: '状态变更', detail: str(request.reason), change: { field: 'status', from: existing.status, to: record.status } });
		}
		if (changes.some((c) => c.field === 'stage')) {
			await this.addSystemEvent(store, record.id, meta, { title: `阶段：${existing.stage} → ${record.stage}`, type: '阶段变更', detail: '', change: { field: 'stage', from: existing.stage, to: record.stage } });
		}
		return { ok: true, record, changes };
	}

	async advanceStage(store, request, meta) {
		const existing = await this.require(store, 'matter', request.id);
		let target = str(request.stage);
		if (!target) {
			const nextIndex = existing.stages.indexOf(existing.stage) + 1;
			if (nextIndex >= existing.stages.length) return { ok: false, reason: '已是最后一个阶段', record: existing };
			target = existing.stages[nextIndex];
		}
		return this.updateMatter(store, { id: existing.id, patch: { stage: target }, reason: str(request.reason, '推进阶段') }, meta);
	}

	async deleteMatter(store, request, meta) {
		const existing = await this.require(store, 'matter', request.id);
		if (meta.actor !== 'user') return this.propose(store, 'matter.delete', { id: existing.id }, meta);
		if (request.confirmName !== undefined && request.confirmName !== existing.name) throw new ActionError('confirm-mismatch', '确认文本与项目名称不一致，未删除。');
		let cascaded = 0;
		for (const kind of MATTER_CHILD_KINDS) {
			const victims = store.all(kind).filter((r) => r.matterId === existing.id);
			for (const victim of victims) {
				if (await store.remove(kind, victim.id)) cascaded += 1;
			}
		}
		for (const binding of store.all('binding').filter((b) => b.matterId === existing.id)) {
			await store.remove('binding', binding.id);
		}
		await store.remove('matter', existing.id);
		return { ok: true, removed: existing.id, name: existing.name, cascaded };
	}

	async matterContext(store, request, meta) {
		const today = localDate();
		let matterId = str(request.matterId ?? request.id);
		if (!matterId && meta.sessionId) matterId = store.get('binding', `b-${meta.sessionId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80)}`)?.matterId ?? '';
		if (!matterId) {
			return { bound: false, matters: this.listMatters(store, {}).map((m) => ({ id: m.id, code: m.code, name: m.name, status: m.status, stage: m.stage, client: m.client })) };
		}
		const matter = await this.require(store, 'matter', matterId);
		if (meta.actor === 'agent' && meta.sessionId) await this.bindSession(store, meta.sessionId, matterId, meta);
		const limit = Math.min(Math.max(Number(request.recentLimit ?? 15), 1), 50);
		const tasks = store.byMatter('task', matterId);
		const deadlines = store.byMatter('deadline', matterId).map((d) => ({ ...d, ...deadlineState(d, today) })).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
		const docs = store.byMatter('doc', matterId);
		return {
			bound: true,
			matter,
			stagePos: stagePosition(matter),
			progress: taskProgress(tasks),
			nextAction: deriveNextAction(matter, tasks.filter((t) => TASK_OPEN_STATUSES.includes(t.status)), deadlines.filter((d) => d.status === '待办')),
			parties: store.byMatter('party', matterId).map((p) => ({ ...p, idNumber: maskIdNumber(p.idNumber) })),
			tasks: [...tasks].sort((a, b) => Number(TASK_OPEN_STATUSES.includes(b.status)) - Number(TASK_OPEN_STATUSES.includes(a.status)) || String(a.due || '9999').localeCompare(String(b.due || '9999'))),
			deadlines,
			docs,
			events: sortByDateDesc(store.byMatter('event', matterId), 'date').slice(0, limit),
			notes: sortByDateDesc(store.byMatter('note', matterId), 'date').slice(0, limit),
			research: store.byMatter('research', matterId),
			timeEntries: store.byMatter('time', matterId),
			links: store.byMatter('link', matterId),
			pendingProposals: store.byMatter('proposal', matterId).filter((p) => p.status === '待确认'),
			bindings: store.all('binding').filter((b) => b.matterId === matterId).map((b) => ({ sessionId: b.sessionId ?? '', boundAt: b.boundAt })),
			policy: { network: store.settings().network, writeScope: store.settings().writeScope },
		};
	}

	async brief(store, request, meta) {
		const today = localDate();
		const tasks = store.all('task');
		const deadlines = store.all('deadline').map((d) => ({ ...d, ...deadlineState(d, today), matterName: store.get('matter', d.matterId)?.name ?? '' }));
		const pending = deadlines.filter((d) => d.status === '待办');
		const matters = this.listMatters(store, {}).map((matter) => {
			const ownTasks = tasks.filter((t) => t.matterId === matter.id);
			const ownDeadlines = pending.filter((d) => d.matterId === matter.id).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
			return {
				id: matter.id, code: matter.code, name: matter.name, type: matter.type, status: matter.status, stage: matter.stage,
				client: matter.client, priority: matter.priority, risk: matter.risk, confidentiality: matter.confidentiality,
				progress: taskProgress(ownTasks), nextDeadline: ownDeadlines[0] ? { title: ownDeadlines[0].title, dueDate: ownDeadlines[0].dueDate, daysLeft: ownDeadlines[0].daysLeft, urgency: ownDeadlines[0].urgency } : null,
				nextAction: deriveNextAction(matter, ownTasks.filter((t) => TASK_OPEN_STATUSES.includes(t.status)), ownDeadlines),
				overdue: ownDeadlines.filter((d) => d.urgency === 'overdue').length,
				openTasks: ownTasks.filter((t) => TASK_OPEN_STATUSES.includes(t.status)).length,
			};
		});
		return {
			today,
			boundMatterId: meta.sessionId ? store.get('binding', `b-${meta.sessionId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80)}`)?.matterId ?? '' : '',
			counts: { matters: matters.length, activeMatters: matters.filter((m) => ACTIVE_STATUSES.includes(m.status)).length, overdue: pending.filter((d) => d.urgency === 'overdue').length, dueSoon: pending.filter((d) => d.urgency === 'soon').length, openTasks: tasks.filter((t) => TASK_OPEN_STATUSES.includes(t.status)).length, pendingProposals: store.all('proposal').filter((p) => p.status === '待确认').length, unverifiedResearch: store.all('research').filter((r) => r.status === '待核验').length },
			urgentDeadlines: pending.filter((d) => d.urgency !== 'upcoming').map((d) => ({ id: d.id, matterId: d.matterId, matterName: d.matterName, title: d.title, dueDate: d.dueDate, daysLeft: d.daysLeft, urgency: d.urgency, kind: d.kind, verified: d.verified })),
			upcomingDeadlines: pending.filter((d) => d.urgency === 'upcoming').slice(0, 10).map((d) => ({ id: d.id, matterId: d.matterId, matterName: d.matterName, title: d.title, dueDate: d.dueDate, daysLeft: d.daysLeft, verified: d.verified })),
			matters,
			pendingProposals: store.all('proposal').filter((p) => p.status === '待确认').map((p) => ({ id: p.id, matterId: p.matterId, kind: p.kind, reason: p.reason })),
		};
	}

	async updateSettings(store, patch, meta) {
		if (!isObject(patch)) throw new ActionError('invalid', '设置补丁应为对象');
		const next = normalizeSettings({ ...store.settings(), ...patch, lastBackupAt: store.settings().lastBackupAt || '' });
		next.remindDays = [...new Set(next.remindDays.filter((n) => Number.isFinite(n) && n >= 0))].sort((a, b) => b - a).slice(0, 8);
		await store.setSettings(next);
		return { ok: true, settings: next };
	}

	/* ───────────────────── 通用记录 ───────────────────── */

	async recordAction(store, entity, verb, request, meta) {
		if (entity === 'proposal') {
			if (verb === 'create') return this.createProposal(store, request, meta);
			throw new ActionError('forbidden', '待确认事项只能由用户批准或驳回。');
		}
		if (entity === 'binding') {
			if (verb === 'bind') {
				await this.require(store, 'matter', request.matterId);
				const sessionId = str(request.sessionId) || meta.sessionId;
				const binding = await this.bindSession(store, sessionId, request.matterId, meta);
				return { ok: true, binding };
			}
			if (verb === 'delete' || verb === 'remove') {
				if (meta.actor !== 'user') throw new ActionError('forbidden', '只有用户可以解除会话绑定。');
				const existing = await this.require(store, 'binding', request.id);
				await store.remove('binding', existing.id);
				return { ok: true, removed: existing.id };
			}
		}
		if (verb === 'add' || verb === 'create') return this.createRecord(store, entity, request, meta);
		if (verb === 'update' || verb === 'patch') return this.updateRecord(store, entity, request, meta);
		if (verb === 'delete' || verb === 'remove') return this.deleteRecord(store, entity, request, meta);
		if (entity === 'deadline' && (verb === 'complete' || verb === 'reopen')) return this.setDeadlineStatus(store, request, meta, verb === 'complete' ? '已完成' : '待办');
		if (entity === 'task' && verb === 'setStatus') return this.setTaskStatus(store, request, meta);
		if (entity === 'doc' && verb === 'importDirectory') return this.importDirectory(store, request, meta);
		if (entity === 'event' && verb === 'list') {
			const records = store.all('event').filter((e) => !request.matterId || e.matterId === request.matterId);
			return { events: sortByDateDesc(records, 'date').slice(0, Math.min(Number(request.limit ?? 50), 200)) };
		}
		if (verb === 'list') {
			let records = store.all(entity);
			// 人员是团队级档案，不属于某个项目：按 matterId 过滤只对项目下的记录生效。
			if (entity !== 'member') {
				if (request.matterId) records = records.filter((r) => r.matterId === request.matterId);
				if (entity === 'assignment' && request.memberId) records = records.filter((r) => r.memberId === request.memberId);
				if (entity === 'assignment' && request.status) records = records.filter((r) => r.status === request.status);
			} else {
				if (request.role) records = records.filter((r) => r.role === request.role);
				if (request.status) records = records.filter((r) => r.status === request.status);
				if (request.area) records = records.filter((r) => (r.capabilities ?? []).some((c) => c.area === request.area));
			}
			const listMembers = entity === 'member' ? withWorkload(records, store.all('assignment'), store.all('matter')) : records;
			return { [entity === 'research' ? 'research' : `${entity}s`]: listMembers };
		}
		throw new ActionError('unknown-action', `未知操作：${entity}.${verb}`);
	}

	async createRecord(store, kind, payload, meta) {
		const input = { ...payload };
		delete input.createdBy;
		if (!input.id) input.id = this.newId(kind);
		const now = nowIso();
		input.createdAt = now;
		input.updatedAt = now;
		input.createdBy = meta.actor;
		input.sessionId = meta.sessionId;
		if (kind === 'event' || kind === 'note' || kind === 'time') {
			if (!str(input.date)) input.date = localDate();
		}
		if (kind === 'deadline') {
			if (!str(input.dueDate)) {
				if (str(input.baseDate) && Number.isFinite(Number(input.days)) && Number(input.days) >= 0) {
					const preview = await this.computeDeadline({ baseDate: input.baseDate, days: Number(input.days), rule: input.rule || '自然日' }, store.settings());
					input.dueDate = preview.deadline;
					input.computedBy = preview.computedBy;
					if (!str(input.note)) input.note = preview.caveat;
				} else {
					throw new ActionError('invalid', '期限需要 dueDate，或提供 baseDate + days 以计算。');
				}
			}
			if (!str(input.computedBy)) input.computedBy = '人工录入';
			if (meta.actor === 'agent') input.verified = false;
		}
		if (kind === 'research') {
			if (meta.actor === 'agent') {
				// Agent 新增研究条目时一律为待核验；法条原文块与引用核验报告只能由 lawbench_verify 写入，
				// 不接收 Agent 自带的 articles/report（即使标为 verified:false 也不保存，避免伪造的条文原文混入依据）。
				input.status = '待核验';
				input.articles = [];
				input.report = '';
			}
		}
		if (kind === 'doc') {
			if (meta.actor === 'agent') input.citations = { verified: false, verifiedAt: '', tool: '', count: 0 };
		}
		if (kind === 'member') {
			if (input.joinedAt === undefined || input.joinedAt === null) input.joinedAt = '';
			if (!Array.isArray(input.capabilities)) input.capabilities = [];
		}
		if (kind === 'assignment') {
			if (!str(input.assignedAt)) input.assignedAt = localDate();
			if (!str(input.status)) input.status = '在任';
		}
		const record = normalizeRecord(kind, input);
		if (record.matterId) await this.require(store, 'matter', record.matterId);
		if (kind === 'member') {
			if (record.supervisorId) await this.require(store, 'member', record.supervisorId);
		}
		if (kind === 'assignment') {
			const member = await this.require(store, 'member', record.memberId);
			if (record.status === '在任') {
				if (!ASSIGNABLE_MEMBER_STATUSES.includes(member.status)) throw new ActionError('member-unavailable', `「${member.name}」当前状态为「${member.status}」，不能新增在任分工。`);
				const clash = store.all('assignment').find((item) => item.matterId === record.matterId && item.memberId === record.memberId && item.status === '在任');
				if (clash !== undefined) throw new ActionError('already-assigned', `「${member.name}」已在本项目在任（${clash.role}，投入 ${clash.allocationPct}%）。如需调整请编辑现有分工。`);
			} else if (!str(record.endAt)) {
				record.endAt = localDate();
			}
		}
		await store.put(kind, record);
		if (kind === 'assignment') {
			const matter = store.get('matter', record.matterId);
			const member = store.get('member', record.memberId);
			if (matter !== undefined) {
				const w = workloadOf(member, store.all('assignment'), store.all('matter'));
				await this.addSystemEvent(store, record.matterId, meta, {
					title: `人员调配：${member?.name ?? record.memberId} 加入本项目（${record.role}，投入 ${record.allocationPct}%）`, type: '人员调配',
					detail: `${str(record.note)}${record.note ? ' · ' : ''}调配后负荷 ${w.loadPct}% / 产能 ${w.capacityPct}%（${w.label}）`,
					change: { field: 'assignment.add', memberId: record.memberId, role: record.role, allocationPct: record.allocationPct },
				});
				await this.touchMatter(store, record.matterId, meta);
			}
		}
		if (record.matterId && kind !== 'event' && kind !== 'proposal' && kind !== 'assignment') await this.touchMatter(store, record.matterId, meta);
		if (record.matterId && meta.sessionId) await this.bindSession(store, meta.sessionId, record.matterId, meta);
		return { ok: true, record: this.publicRecord(kind, record) };
	}

	async updateRecord(store, kind, request, meta) {
		const existing = await this.require(store, kind, request.id);
		const patch = { ...(isObject(request.patch) ? request.patch : {}) };
		for (const key of ['id', 'createdAt', 'createdBy', 'sessionId']) delete patch[key];
		const merged = { ...existing, ...patch };
		if (kind === 'deadline') {
			if (meta.actor === 'agent') {
				if (patch.verified === true) merged.verified = false;
				if (patch.status === '已完成' || patch.status === '已放弃') {
					return this.propose(store, 'deadline.update', { id: existing.id, patch: { status: patch.status }, reason: str(request.reason) }, meta, `Agent 请求将期限「${existing.title}」标记为「${patch.status}」，期限状态影响办案节点，需用户确认。`);
				}
			}
			if (!DEADLINE_STATUSES.includes(merged.status)) merged.status = existing.status;
			if (merged.status === '已完成' && existing.status !== '已完成') merged.completedAt = nowIso();
			if (merged.status !== '已完成') merged.completedAt = '';
		}
		if (kind === 'doc') {
			if (isObject(patch.evidence)) merged.evidence = { ...existing.evidence, ...patch.evidence };
			// 引用核验状态不可由 Agent 手工改写（包括经 JSON 导入）：只有核验流程可以标记。
			if (meta.actor === 'agent') {
				delete patch.citations;
				merged.citations = existing.citations;
			} else if (isObject(patch.citations)) merged.citations = { ...existing.citations, ...patch.citations };
			if (patch.admittedEvidence !== undefined) merged.evidence = { ...existing.evidence, admitted: patch.admittedEvidence };
		}
		if (kind === 'task' && patch.status === '已完成' && existing.status !== '已完成') merged.completedAt = nowIso();
		if (kind === 'task' && patch.status && patch.status !== '已完成') merged.completedAt = '';
		if (kind === 'research') {
			// 核验状态只覆盖“被核验时的内容”：命题、结论、方法、来源、把握程度或类案一旦被修改，条目退回“待核验”。
			// 已保存的法条原文、核验时间与报告仍作为历史记录保留，界面标注为当时由工具核验。
			const substantive = ['question', 'findings', 'sources', 'method', 'confidence', 'cases'];
			const changed = substantive.some((field) => JSON.stringify(merged[field] ?? null) !== JSON.stringify(existing[field] ?? null));
			if (changed) merged.status = '待核验';
			if (meta.actor === 'agent') {
				if (patch.status === '已核验') merged.status = (!changed && existing.status === '已核验') ? '已核验' : '待核验';
				// 法条核验条目与原始报告属于核验工具的产物：Agent 的普通更新/JSON 导入不得改写其 verified 标记或替换原文。
				delete patch.articles; delete patch.report;
				merged.articles = existing.articles; merged.report = existing.report;
			}
		}
		if (kind === 'matter' || kind === 'proposal') throw new ActionError('unknown-action', `请使用 ${kind} 专用操作。`);
		if (kind === 'member') {
			if (merged.supervisorId) await this.require(store, 'member', merged.supervisorId);
			if (merged.status === '已离职' && existing.status !== '已离职') {
				const active = store.all('assignment').filter((item) => item.memberId === existing.id && item.status === '在任');
				if (active.length > 0) throw new ActionError('member-has-active-assignments', `「${existing.name}」仍有 ${active.length} 项在任分工，请先结束或在面板中移交给其他成员，再改为「已离职」。`);
			}
		}
		if (kind === 'assignment') {
			// 分工的归属（项目/成员）不可通过 update 更改；需要换人时结束旧分工并新建。
			delete patch.memberId; delete patch.matterId;
			merged.memberId = existing.memberId; merged.matterId = existing.matterId;
			const member = await this.require(store, 'member', existing.memberId);
			if (merged.status === '在任') {
				merged.endAt = '';
				if (existing.status !== '在任') {
					if (!ASSIGNABLE_MEMBER_STATUSES.includes(member.status)) throw new ActionError('member-unavailable', `「${member.name}」当前状态为「${member.status}」，不能重新启用分工。`);
					const clash = store.all('assignment').find((item) => item.id !== existing.id && item.matterId === existing.matterId && item.memberId === existing.memberId && item.status === '在任');
					if (clash !== undefined) throw new ActionError('already-assigned', `「${member.name}」已在本项目有另一项在任分工。`);
				}
			} else if (merged.status === '已结束') {
				if (!str(merged.endAt)) merged.endAt = localDate();
			}
		}
		merged.updatedAt = nowIso();
		merged.updatedBy = meta.actor;
		const record = normalizeRecord(kind, merged);
		if (record.matterId) await this.require(store, 'matter', record.matterId);
		await store.put(kind, record);
		if (kind === 'assignment') {
			const member = store.get('member', record.memberId);
			const matter = store.get('matter', record.matterId);
			if (matter !== undefined) {
				const ended = existing.status !== '已结束' && record.status === '已结束';
				const resumed = existing.status === '已结束' && record.status === '在任';
				const verbText = ended ? '结束分工' : resumed ? '恢复分工' : '调整分工';
				const w = workloadOf(member, store.all('assignment'), store.all('matter'));
				await this.addSystemEvent(store, record.matterId, meta, {
					title: `人员调配：${member?.name ?? record.memberId} ${verbText}（${record.role}，投入 ${record.allocationPct}%${ended ? '，已结束' : ''}）`, type: '人员调配',
					detail: `调配后负荷 ${w.loadPct}% / 产能 ${w.capacityPct}%（${w.label}）`,
					change: { field: 'assignment.update', memberId: record.memberId, from: { role: existing.role, allocationPct: existing.allocationPct, status: existing.status }, to: { role: record.role, allocationPct: record.allocationPct, status: record.status } },
				});
				await this.touchMatter(store, record.matterId, meta);
			}
		} else if (record.matterId) await this.touchMatter(store, record.matterId, meta);
		return { ok: true, record: this.publicRecord(kind, record) };
	}

	async deleteRecord(store, kind, request, meta) {
		const existing = await this.require(store, kind, request.id);
		if (kind !== 'task' && kind !== 'note' && kind !== 'link' && kind !== 'binding' && meta.actor === 'agent') {
			const options = kind === 'member' ? { targetKind: 'member', targetId: existing.id, targetLabel: existing.name } : {};
			return this.propose(store, `${kind}.delete`, { id: existing.id }, meta, undefined, options);
		}
		if (kind === 'binding' && meta.actor !== 'user') throw new ActionError('forbidden', '只有用户可以解除会话绑定。');
		if (kind === 'member') {
			const active = store.all('assignment').filter((item) => item.memberId === existing.id && item.status === '在任');
			if (active.length > 0) throw new ActionError('member-has-active-assignments', `「${existing.name}」仍有 ${active.length} 项在任分工，不能删除。请先结束或移交这些分工；如员工已离职，可把状态改为「已离职」保留档案与历史。`);
			let endedRemoved = 0;
			for (const item of store.all('assignment').filter((a) => a.memberId === existing.id)) { if (await store.remove('assignment', item.id)) endedRemoved += 1; }
			await store.remove('member', existing.id);
			return { ok: true, removed: existing.id, kind, endedAssignmentsRemoved: endedRemoved };
		}
		if (kind === 'assignment') {
			const member = store.get('member', existing.memberId);
			await store.remove('assignment', existing.id);
			const matter = store.get('matter', existing.matterId);
			if (matter !== undefined) {
				const w = workloadOf(member, store.all('assignment'), store.all('matter'));
				await this.addSystemEvent(store, existing.matterId, meta, {
					title: `人员调配：${member?.name ?? existing.memberId} 移出本项目（原 ${existing.role}，投入 ${existing.allocationPct}%）`, type: '人员调配',
					detail: `移除后负荷 ${w.loadPct}% / 产能 ${w.capacityPct}%（${w.label}）`,
					change: { field: 'assignment.delete', memberId: existing.memberId, role: existing.role, allocationPct: existing.allocationPct },
				});
				await this.touchMatter(store, existing.matterId, meta);
			}
			return { ok: true, removed: existing.id, kind };
		}
		await store.remove(kind, existing.id);
		if (existing.matterId && kind !== 'note') await this.touchMatter(store, existing.matterId, meta);
		return { ok: true, removed: existing.id, kind };
	}

	async setTaskStatus(store, request, meta) {
		const existing = await this.require(store, 'task', request.id);
		const status = str(request.status);
		if (!['待办', '进行中', '待确认', '已完成', '已取消'].includes(status)) throw new ActionError('invalid', '任务状态不合法');
		return this.updateRecord(store, 'task', { id: existing.id, patch: { status } }, meta);
	}

	async setDeadlineStatus(store, request, meta, status) {
		const existing = await this.require(store, 'deadline', request.id);
		if (meta.actor === 'agent') return this.propose(store, 'deadline.update', { id: existing.id, patch: { status } }, meta, `Agent 请求将期限「${existing.title}」标记为「${status}」，需用户确认。`);
		const record = normalizeRecord('deadline', { ...existing, status, completedAt: status === '已完成' ? nowIso() : '', updatedAt: nowIso(), updatedBy: meta.actor });
		await store.put('deadline', record);
		if (record.matterId) {
			await this.touchMatter(store, record.matterId, meta);
			await this.addSystemEvent(store, record.matterId, meta, { title: `期限${status === '已完成' ? '完成' : '重新打开'}：${record.title}`, type: '期限', detail: `届满日 ${record.dueDate}`, change: { field: 'deadline.status', from: existing.status, to: status } });
		}
		return { ok: true, record };
	}

	/* ───────────────────── 待确认事项 ───────────────────── */

	async createProposal(store, request, meta) {
		const record = normalizeRecord('proposal', {
			id: this.newId('proposal'), matterId: str(request.matterId), kind: str(request.kind, '其他'), targetKind: str(request.targetKind), targetId: str(request.targetId),
			payload: request.payload ?? null, reason: str(request.reason), status: '待确认', createdAt: nowIso(), createdBy: meta.actor, sessionId: meta.sessionId,
		});
		await store.put('proposal', record);
		return { ok: true, record };
	}

	async decideProposal(store, request, meta) {
		const proposal = await this.require(store, 'proposal', request.id);
		if (proposal.status !== '待确认') throw new ActionError('already-decided', `该事项已处理：${proposal.status}`);
		const decision = request.decision === 'reject' ? 'reject' : 'approve';
		if (decision === 'reject') {
			const record = normalizeRecord('proposal', { ...proposal, status: '已驳回', decidedAt: nowIso(), decidedBy: 'user', result: str(request.note, '用户驳回') });
			await store.put('proposal', record);
			return { ok: true, record };
		}
		const pending = proposal.payload;
		let result;
		if (!isObject(pending) || typeof pending.action !== 'string') throw new ActionError('invalid-proposal', '待确认事项缺少可执行的动作。');
		const replayArgs = isObject(pending.args) ? { ...pending.args, policyBypass: proposal.id } : { policyBypass: proposal.id };
		if (pending.action === 'matter.delete') {
			// 不可恢复的删除：批准 Agent 提案也必须由用户逐字输入项目名称确认，不能一键放行。
			const target = store.get('matter', str(pending.args?.id));
			if (target === undefined) throw new ActionError('not-found', '待删除的项目已不存在。');
			if (typeof request.confirmName !== 'string' || request.confirmName !== target.name) {
				throw new ActionError('confirm-mismatch', `批准删除项目前，请输入项目名称「${target.name}」以确认。`);
			}
			replayArgs.confirmName = request.confirmName;
		}
		if (pending.action === 'member.delete') {
			// 删除人员档案同样不可恢复：批准的律师必须逐字输入成员姓名确认。
			const target = store.get('member', str(pending.args?.id));
			if (target === undefined) throw new ActionError('not-found', '待删除的人员档案已不存在。');
			if (typeof request.confirmName !== 'string' || request.confirmName !== target.name) {
				throw new ActionError('confirm-mismatch', `批准删除人员档案前，请输入成员姓名「${target.name}」以确认。`);
			}
			replayArgs.confirmName = request.confirmName;
		}
		try {
			result = await this.dispatch(pending.action, replayArgs, 'user', proposal.sessionId ?? '');
		} catch (error) {
			const failed = normalizeRecord('proposal', { ...proposal, status: '待确认', result: `执行失败：${error.message}` });
			await store.put('proposal', failed);
			throw error;
		}
		const record = normalizeRecord('proposal', { ...proposal, status: '已批准', decidedAt: nowIso(), decidedBy: 'user', result: `已执行 ${pending.action}` });
		await store.put('proposal', record);
		return { ok: true, record, result };
	}

	/* ───────────────────── 团队与分配（合伙人视角） ───────────────────── */

	/**
	 * 团队总览：成员能力画像 + 负荷 + 在手项目 + 待分配提示。
	 * @param {object} store - 工作台存储。
	 * @param {object} request - 可选 memberId/role/area/availableOnly。
	 * @returns {object} 团队总览。
	 */
	teamOverview(store, request = {}) {
		const members = store.all('member');
		const matters = store.all('matter');
		const assignments = store.all('assignment');
		const full = buildTeamOverview({ members, matters, assignments, tasks: store.all('task'), deadlines: store.all('deadline'), today: localDate() });
		const requestedId = str(request.memberId ?? request.id);
		if (requestedId) {
			const member = full.members.find((entry) => entry.id === requestedId);
			if (member === undefined) throw new ActionError('not-found', `找不到人员：${requestedId}`);
			return {
				today: full.today, member,
				activeMatters: full.activeMatters.filter((matter) => matter.assigned.some((item) => item.memberId === member.id)),
				disclaimer: '负荷按在任分工的投入比例之和计算；能力画像是工作台中的档案记录，不是对律师能力的定论。',
			};
		}
		let list = full.members;
		if (str(request.role)) list = list.filter((member) => member.role === request.role);
		if (str(request.area)) list = list.filter((member) => member.capabilities.some((cap) => cap.area === request.area));
		if (request.availableOnly === true) list = list.filter((member) => member.workload.state === 'light' || member.workload.state === 'normal');
		if (str(request.query)) { const q = str(request.query).toLowerCase(); list = list.filter((member) => [member.name, member.title, member.department, ...member.tags].join(' ').toLowerCase().includes(q)); }
		return { ...full, members: list, filtered: list.length !== full.members.length, disclaimer: '推荐与负荷仅为合伙人决策参考；分配、评优与晋升由合伙人结合观察决定，工作台不做自动绩效结论。' };
	}

	/**
	 * 为项目推荐人选（只读）。
	 * @param {object} store - 工作台存储。
	 * @param {object} request - matterId、assignmentRole、limit。
	 * @returns {Promise<object>} 推荐结果。
	 */
	async teamSuggest(store, request) {
		const matter = await this.require(store, 'matter', request.matterId ?? request.id);
		const assignmentRole = str(request.assignmentRole, '主办律师');
		if (!ASSIGNMENT_ROLES.includes(assignmentRole)) throw new ActionError('invalid', `分工角色应为：${ASSIGNMENT_ROLES.join(' / ')}`);
		const result = suggestStaffing({ matter, members: store.all('member'), assignments: store.all('assignment'), matters: store.all('matter'), assignmentRole, limit: request.limit ?? 5 });
		// 工具结果必须是严格的无损 JSON：不要放值为 undefined 的键（DSH 会拒绝整个结果）。
		return TERMINAL_STATUSES.includes(matter.status)
			? { ...result, matterStatus: matter.status, matterStatusWarning: `项目当前为「${matter.status}」，通常无需再分配新的人员。` }
			: { ...result, matterStatus: matter.status };
	}

	/* ───────────────────── JSON 数据接口（schema / export / import） ───────────────────── */

	/**
	 * 返回可导入实体的机器可读字段说明。
	 * @param {object} request - 可选 entity（实体名或表名）。
	 * @returns {object} schema。
	 */
	dataSchema(request = {}) {
		let kinds = DATA_IMPORT_ORDER;
		if (str(request.entity)) {
			const kind = resolveDataKind(str(request.entity));
			if (kind === undefined || !DATA_KINDS.includes(kind)) throw new ActionError('invalid', `不支持的数据实体：${request.entity}。可用：${DATA_IMPORT_ORDER.join(' / ')}`);
			kinds = [kind];
		}
		const entities = {};
		for (const kind of kinds) {
			const def = RECORDS[kind];
			entities[kind] = {
				label: def.label, table: def.table, idPrefix: def.prefix,
				fields: Object.fromEntries(Object.entries(def.fields).map(([name, spec]) => [name, describeField(spec)])),
			};
		}
		return {
			schemaVersion: 1, storageDomain: 'lawyer_workbench', domainVersion: 1,
			importOrder: DATA_IMPORT_ORDER, entities,
			rules: [
				'JSON 形状：{"data":{"members":[…],"matters":[…],"assignments":[…],…}}；键可用实体名或表名（members/matters/parties/events/tasks/deadlines/docs/notes/research/time_entries/links/assignments）。',
				'每条记录是 JSON 对象。带已有 id 的记录做字段级更新（只改与现有值不同的字段）；不带 id（或 id 不存在）的新增。',
				'createdAt/updatedAt/createdBy/updatedBy/sessionId/actor 等审计字段由服务写入，导入时忽略。',
				'default dryRun:true 只做字段校验不写入；确认后传 dryRun:false 才写入。返回 counts 与逐条 results/errors。',
				'调用者权限始终生效：Agent 的 assignment.add/update、member.delete、matter 结案/归档、删除关键记录等只生成待确认事项（outcome: pending-confirmation）；批准只能由律师在面板完成。',
				'Agent 不能通过导入改写核验标记：research.articles/report/doc.citations/deadline.verified 被忽略或重置；新研究条目为待核验。party.idNumber 对 Agent 导出脱敏，回写时忽略脱敏值。',
				'待确认事项(proposals)、会话绑定(bindings)与设置(settings)不属于业务数据导入范围：设置由用户在面板修改，待确认事项只能由用户批准/驳回。',
			],
		};
	}

	/**
	 * 导出业务数据为 JSON（不含待确认事项与会话绑定）。
	 * @param {object} store - 工作台存储。
	 * @param {object} request - 可选 entities（数组或字符串）、matterId。
	 * @param {object} meta - 调用者身份。
	 * @returns {object} JSON 文档。
	 */
	dataExport(store, request, meta) {
		let wanted = request.entities ?? request.entity;
		if (typeof wanted === 'string') wanted = [wanted];
		if (wanted !== undefined && !Array.isArray(wanted)) throw new ActionError('invalid', 'entities 应为实体名数组');
		const kinds = [];
		if (wanted === undefined) kinds.push(...DATA_IMPORT_ORDER);
		else for (const name of wanted) {
			const kind = resolveDataKind(str(name));
			if (kind === undefined || !DATA_KINDS.includes(kind)) throw new ActionError('invalid', `不支持导出的实体：${String(name)}。可用：${DATA_IMPORT_ORDER.join(' / ')}`);
			if (!kinds.includes(kind)) kinds.push(kind);
		}
		kinds.sort((a, b) => DATA_IMPORT_ORDER.indexOf(a) - DATA_IMPORT_ORDER.indexOf(b));
		const matterId = str(request.matterId);
		const data = {};
		const redacted = [];
		for (const kind of kinds) {
			let records = store.all(kind);
			if (matterId) {
				if (kind === 'member') {
					const ids = new Set(store.all('assignment').filter((item) => item.matterId === matterId).map((item) => item.memberId));
					records = records.filter((item) => ids.has(item.id));
				} else records = records.filter((item) => item.matterId === matterId);
			}
			if (kind === 'party' && meta.actor === 'agent') {
				records = records.map((item) => ({ ...item, idNumber: maskIdNumber(item.idNumber) }));
				redacted.push('parties.idNumber');
			}
			data[RECORDS[kind].table] = records;
		}
		return { schemaVersion: 1, workbenchVersion: 1, exportedAt: nowIso(), exportedBy: meta.actor, ...(matterId ? { matterId } : {}), redacted: [...new Set(redacted)], data };
	}

	/**
	 * 批量导入/更新 JSON 数据。默认仅预检；dryRun:false 时按调用者权限逐条经 dispatch 写入。
	 * @param {object} store - 工作台存储。
	 * @param {object} request - data、dryRun。
	 * @param {object} meta - 调用者身份。
	 * @returns {Promise<object>} 导入报告。
	 */
	async dataImport(store, request, meta) {
		if (!isObject(request.data)) throw new ActionError('invalid', 'data 应为 JSON 对象，形如 {"members":[…],"matters":[…]}');
		const dryRun = request.dryRun !== false;
		const counts = { created: 0, updated: 0, pending: 0, unchanged: 0, failed: 0, wouldCreate: 0, wouldUpdate: 0, wouldPending: 0 };
		const results = [];
		const errors = [];
		const fail = (ref, error) => {
			counts.failed += 1;
			const message = error?.message ?? String(error);
			errors.push({ ...ref, error: message });
			results.push({ ...ref, outcome: 'failed', error: message });
		};
		const unknownKeys = Object.keys(request.data).filter((key) => resolveDataKind(key) === undefined);
		for (const key of unknownKeys) fail({ entity: key, index: -1 }, '不支持的数据集合；可用键：' + DATA_IMPORT_ORDER.map((kind) => RECORDS[kind].table).join(' / '));
		for (const kind of DATA_IMPORT_ORDER) {
			for (const key of Object.keys(request.data)) {
				if (resolveDataKind(key) !== kind) continue;
				const list = request.data[key];
				if (!Array.isArray(list)) { fail({ entity: kind, key }, '该键的值应为记录数组'); continue; }
				for (let index = 0; index < list.length; index += 1) {
					const rec = list[index];
					const ref = { entity: kind, index, id: isObject(rec) && typeof rec.id === 'string' ? rec.id : null };
					try {
						if (!isObject(rec)) throw new ActionError('invalid-record', '每条记录应为 JSON 对象');
						if (rec.id !== undefined && (typeof rec.id !== 'string' || rec.id.trim() === '')) throw new ActionError('invalid-record', 'id 应为非空字符串');
						const existing = ref.id ? store.get(kind, ref.id) : undefined;
						if (existing === undefined) {
							const payload = prepareImportCreate(kind, rec);
							if (dryRun) {
								const candidate = normalizeRecord(kind, { ...payload, id: payload.id ?? this.newId(kind) });
								if (kind === 'assignment') {
									await this.require(store, 'matter', candidate.matterId);
									const member = await this.require(store, 'member', candidate.memberId);
									if (candidate.status === '在任') {
										if (!ASSIGNABLE_MEMBER_STATUSES.includes(member.status)) throw new ActionError('member-unavailable', `「${member.name}」当前状态为「${member.status}」，不能新增在任分工。`);
										if (store.all('assignment').some((item) => item.matterId === candidate.matterId && item.memberId === candidate.memberId && item.status === '在任')) throw new ActionError('already-assigned', `「${member.name}」已在本项目在任。`);
									}
								}
								if (kind === 'member' && candidate.supervisorId) await this.require(store, 'member', candidate.supervisorId);
								const pending = meta.actor === 'agent' && kind === 'assignment';
								if (pending) counts.wouldPending += 1; else counts.wouldCreate += 1;
								results.push({ ...ref, outcome: pending ? 'would-pending-confirmation' : 'would-create' });
								continue;
							}
							const result = await this.dispatch(`${kind}.add`, payload, meta.actor, meta.sessionId);
							if (result.pending) { counts.pending += 1; results.push({ ...ref, outcome: 'pending-confirmation', proposalId: result.proposal?.id ?? null }); }
							else { counts.created += 1; results.push({ ...ref, id: result.record?.id ?? ref.id, outcome: 'created' }); }
							continue;
						}
						const patch = importPatch(kind, existing, rec, meta.actor);
						if (Object.keys(patch).length === 0) { counts.unchanged += 1; results.push({ ...ref, outcome: 'unchanged' }); continue; }
						if (dryRun) {
							const merged = { ...existing, ...patch };
							if (kind === 'member' && merged.status === '已离职' && existing.status !== '已离职' && store.all('assignment').some((item) => item.memberId === existing.id && item.status === '在任')) throw new ActionError('member-has-active-assignments', `「${existing.name}」仍有在任分工，不能改为「已离职」。`);
							normalizeRecord(kind, merged);
							const pending = meta.actor === 'agent' && (kind === 'assignment' || (kind === 'matter' && TERMINAL_STATUSES.includes(patch.status) && patch.status !== existing.status) || (kind === 'deadline' && (patch.status === '已完成' || patch.status === '已放弃') && patch.status !== existing.status));
							if (pending) counts.wouldPending += 1; else counts.wouldUpdate += 1;
							results.push({ ...ref, outcome: pending ? 'would-pending-confirmation' : 'would-update' });
							continue;
						}
						const result = await this.dispatch(`${kind}.update`, { id: existing.id, patch }, meta.actor, meta.sessionId);
						if (result.pending) { counts.pending += 1; results.push({ ...ref, outcome: 'pending-confirmation', proposalId: result.proposal?.id ?? null }); }
						else { counts.updated += 1; results.push({ ...ref, outcome: 'updated' }); }
					} catch (error) { fail(ref, error); }
				}
			}
		}
		const ok = errors.length === 0;
		return {
			ok, dryRun, counts, results: results.slice(0, 500), errors: errors.slice(0, 100),
			...(results.length > 500 ? { resultsTruncated: true, resultsTotal: results.length } : {}),
			note: dryRun
				? '预检完成，未写入任何数据。确认后请以 dryRun:false 再次调用。预检覆盖字段校验与部分引用检查，最终以写入结果为准。'
				: '已按调用者权限逐条处理。outcome 为 pending-confirmation 的记录没有生效：Agent 的受保护操作需律师在侧边栏工作台批准。',
			...(dryRun ? {} : { revision: store.revision }),
		};
	}

	/* ───────────────────── 资料整理 ───────────────────── */

	async importDirectory(store, request, meta) {
		const matter = await this.require(store, 'matter', request.matterId);
		const dir = str(request.dir) || matter.dir;
		if (!dir) throw new ActionError('no-directory', '该项目尚未设置案卷目录；请先填写项目目录 path，或在导入时提供 dir。');
		if (!isAbsolute(dir)) throw new ActionError('invalid', '案卷目录应为绝对路径。');
		const root = resolve(dir);
		let rootStat;
		try {
			rootStat = await stat(root);
		} catch {
			throw new ActionError('not-found', `目录不存在或不可读：${root}`);
		}
		if (!rootStat.isDirectory()) throw new ActionError('invalid', `不是目录：${root}`);
		const maxFiles = Math.min(Math.max(Number(request.maxFiles ?? 2000), 1), 5000);
		const maxDepth = Math.min(Math.max(Number(request.maxDepth ?? 8), 0), 16);
		const recursive = request.recursive !== false;
		const skipDirs = new Set(['.git', 'node_modules', '$recycle.bin', 'system volume information', '.svn', '__pycache__']);
		const existingPaths = new Set(store.byMatter('doc', matter.id).map((d) => str(d.path).toLowerCase()).filter(Boolean));
		const files = [];
		let truncated = false;
		const walk = async (current, depth) => {
			if (files.length >= maxFiles) { truncated = true; return; }
			let entries;
			try {
				entries = await readdir(current, { withFileTypes: true });
			} catch {
				return;
			}
			for (const entry of entries) {
				if (files.length >= maxFiles) { truncated = true; return; }
				if (entry.name.startsWith('~$') || entry.name.startsWith('.~')) continue;
				const full = resolve(current, entry.name);
				if (entry.isDirectory()) {
					if (recursive && depth < maxDepth && !skipDirs.has(entry.name.toLowerCase())) await walk(full, depth + 1);
				} else if (entry.isFile()) {
					files.push(full);
				}
			}
		};
		await walk(root, 0);
		const added = [];
		let skipped = 0;
		for (const full of files) {
			if (existingPaths.has(full.toLowerCase())) { skipped += 1; continue; }
			let info;
			try {
				info = await stat(full);
			} catch {
				skipped += 1;
				continue;
			}
			const name = basename(full);
			const ext = extname(name).toLowerCase();
			const category = guessCategory(name, ext);
			const record = normalizeRecord('doc', {
				id: this.newId('doc'), matterId: matter.id, category, title: name, path: full,
				version: '', status: '草稿', confidentiality: matter.confidentiality === '绝密' ? '绝密' : '内部',
				summary: '', tags: ['已扫描'], pages: 0, size: info.size, mtime: new Date(info.mtimeMs).toISOString(),
				evidence: { no: '', purpose: '', source: '', form: '复印件', pages: '', objection: '', admitted: '未质证' },
				citations: { verified: false, verifiedAt: '', tool: '', count: 0 }, linkedTaskIds: [],
				createdAt: nowIso(), updatedAt: nowIso(), createdBy: meta.actor, sessionId: meta.sessionId, importedFrom: 'directory-scan',
			});
			await store.put('doc', record);
			added.push(record);
		}
		if (added.length > 0) await this.touchMatter(store, matter.id, meta);
		if (added.length > 0) await this.addSystemEvent(store, matter.id, meta, { title: `资料整理：从目录登记 ${added.length} 份文件`, type: '资料', detail: root, change: { field: 'docs.imported', count: added.length } });
		return { ok: true, dir: root, scanned: files.length, added: added.length, skipped, truncated, docs: added.map((d) => ({ id: d.id, title: d.title, category: d.category, path: d.path, size: d.size })) };
	}

	/* ───────────────────── 计算与核验（委托 cn-law 脚本） ───────────────────── */

	async computeDeadline(request, settings) {
		const baseDate = str(request.baseDate);
		const days = Number(request.days);
		const rule = str(request.rule, '自然日');
		if (!/^\d{4}-\d{2}-\d{2}$/.test(baseDate)) throw new ActionError('invalid', '起算日格式应为 YYYY-MM-DD');
		if (!Number.isInteger(days) || days < 0 || days > 36500) throw new ActionError('invalid', '期间天数应为 0–36500 的整数');
		const caveats = ['计算结果仅为期间算术辅助，不构成对起算日、期间性质、届满顺延或中止中断的认定；须承办律师核验。'];
		if (rule === '工作日') {
			const raw = await runPractice(settings, ['deadline', '--from', baseDate, '--days', String(days), '--skip-holidays']);
			const note = str(raw.note, '');
			return { deadline: str(raw.deadline), rule, computedBy: 'practice_tools.py deadline', days, baseDate, scriptNote: note, caveat: `${note}；本地脚本仅按工作日跳过周末，未接入法定节假日与调休数据，因此不等同于法定期间计算。${caveats[0]}`, warnings: caveats };
		}
		const deadline = addDays(baseDate, days);
		return { deadline, rule: '自然日', computedBy: 'workbench calendar arithmetic', days, baseDate, scriptNote: '', caveat: `按自然日直接相加（起算日 + ${days} 天；起算当日不计入）。末日遇周末或法定节假日的顺延未自动处理——届满日逢休假日时请按民法典第203条人工核验顺延。`, warnings: caveats };
	}

	async legalLookup(store, request, meta, save = false) {
		const settings = store.settings();
		const doc = str(request.doc ?? request.law).trim();
		const articleNo = str(request.article ?? request.artNo ?? request.articleNo).trim();
		const asOf = str(request.asOf, localDate());
		if (!doc || !articleNo) throw new ActionError('invalid', '需要法规名称 doc 与条号 article（如 585 或 第五百八十五条）。');
		const result = await lookupArticle(settings, doc, articleNo, asOf, request.signal);
		if (!result.found) return { ...result, doc, article: articleNo, asOf };
		return { ...result, asOf };
	}

	async legalVerifyText(store, request, meta) {
		const text = str(request.text);
		if (text.trim() === '') throw new ActionError('invalid', '待核验文本不能为空。');
		const asOf = str(request.asOf, localDate());
		const report = await verifyCitations(store.settings(), text, asOf, request.signal);
		return { asOf, report };
	}

	/**
	 * 查询法条，并（可选）把真实核验结果记入某项目的研究条目。
	 * 这是唯一能写入 `verified: true` 法条条目的 Agent 路径。
	 * @param {object} request - doc/article/asOf/matterId/question/save。
	 * @param {string} sessionId - Agent 会话。
	 * @returns {Promise<object>} 查询结果与保存记录。
	 */
	async lookupAndRecord(request, sessionId) {
		const store = await this.getStore();
		const meta = { actor: 'agent', sessionId };
		const result = await this.legalLookup(store, request, meta);
		let record;
		if (result.found && request.save !== false) {
			let matterId = str(request.matterId);
			if (!matterId && sessionId) matterId = store.get('binding', `b-${sessionId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80)}`)?.matterId ?? '';
			if (matterId) await this.require(store, 'matter', matterId);
			const article = { ...result.article, verified: true, verifiedAt: nowIso(), tool: `本地语料层（node:sqlite）@ ${result.asOf}` };
			record = normalizeRecord('research', {
				id: this.newId('research'), matterId, question: str(request.question, `核验法条：${article.law} ${article.article}`),
				method: `本地语料精确查询（node:sqlite，基准日 ${result.asOf}）`, sources: [result.article.sourceUrl].filter(Boolean),
				findings: `${article.law} ${article.article}：${article.validity?.status ?? '状态未判定'}${article.validity?.reason ? `（${article.validity.reason}）` : ''}`,
				articles: [article], cases: [], confidence: article.validity?.status === '现行有效' ? '中' : '低', status: '已核验',
				createdAt: nowIso(), updatedAt: nowIso(), createdBy: 'agent', sessionId,
			});
			await store.put('research', record);
			if (matterId) await this.touchMatter(store, matterId, meta);
			if (matterId && sessionId) await this.bindSession(store, sessionId, matterId, meta);
		}
		// 未保存（save:false 或未命中）时不带 `record: undefined`，保证工具结果是严格的无损 JSON。
		return record === undefined ? result : { ...result, record };
	}

	/**
	 * 核验引用文本，并按需把核验摘要记入研究条目。
	 * @param {object} request - text/asOf/matterId/question/save。
	 * @param {string} sessionId - Agent 会话。
	 * @returns {Promise<object>} 核验报告与可选记录。
	 */
	async verifyTextAndRecord(request, sessionId) {
		const store = await this.getStore();
		const meta = { actor: 'agent', sessionId };
		const result = await this.legalVerifyText(store, request, meta);
		let record;
		if (request.save === true) {
			let matterId = str(request.matterId);
			if (!matterId && sessionId) matterId = store.get('binding', `b-${sessionId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80)}`)?.matterId ?? '';
			if (matterId) await this.require(store, 'matter', matterId);
			const report = result.report;
			const defects = Number(report.defects ?? 0);
			record = normalizeRecord('research', {
				id: this.newId('research'), matterId, question: str(request.question, '引用核验'), method: `引用核验（cnlaw.py verify --as-of ${result.asOf}）`,
				sources: [], findings: `检出引用 ${report.citations_found ?? 0} 处；缺陷 ${defects} 处（P0 ${report.p0 ?? 0} / P1 ${report.p1 ?? 0}）。核验结果仅反映本地语料，不替代对现行官方文本的最终核对。`,
				articles: [], cases: [], confidence: defects === 0 ? '中' : '低', status: defects === 0 ? '已核验' : '有争议', report,
				createdAt: nowIso(), updatedAt: nowIso(), createdBy: 'agent', sessionId,
			});
			await store.put('research', record);
			if (matterId) await this.touchMatter(store, matterId, meta);
			if (matterId && sessionId) await this.bindSession(store, sessionId, matterId, meta);
		}
		return record === undefined ? result : { ...result, record };
	}
}

function guessCategory(name, ext) {
	const lower = name.toLowerCase();
	if (/起诉|答辩|上诉|再审|申请书|代理词|辩护词|判决|裁定|调解书|决定书|通知书|律师函|法律意见/.test(name)) return '文书';
	if (/合同|协议|补充协议|备忘录|条款/.test(name)) return '合同';
	if (/检索报告|类案|法规汇编|研究报告/.test(name)) return '检索报告';
	if (/庭审|笔录|质证意见|代理意见|开庭/.test(name)) return '庭审记录';
	if (/送达|回执|邮寄|ems|快递/.test(lower)) return '送达材料';
	if (/发票|付款|收款|回款|费用|账单|结算/.test(name)) return '财务';
	if (/证据|举证|质证|鉴定|勘验/.test(name)) return '证据';
	if (/^证\d+|^证据/.test(name)) return '证据';
	if (['.md', '.txt', '.csv', '.xlsx', '.xls', '.pdf', '.doc', '.docx', '.png', '.jpg', '.jpeg'].includes(ext)) return '其他';
	return '其他';
}

// Typert Gateway 的 SRC 回退直接读取原型上的远端方法标记。
Object.defineProperty(LawyerWorkbenchService.prototype, REMOTE_DESCRIPTOR, {
	configurable: true,
	value: Object.freeze({
		version: 1,
		methods: Object.freeze([
			Object.freeze({ method: 'snapshot', invocation: Object.freeze({ kind: 'direct' }) }),
			Object.freeze({ method: 'execute', invocation: Object.freeze({ kind: 'direct' }) }),
			Object.freeze({ method: 'readSkill', invocation: Object.freeze({ kind: 'direct' }) }),
		]),
	}),
});
