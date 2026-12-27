/**
 * Agent 工具：与工作台 UI 共用 `LawyerWorkbenchService.dispatch`，身份固定为 `agent`。
 *
 * 工具只做参数整形、身份确认与结果渲染；权限判断全部落在 Host 服务里。
 */
import { ASSIGNMENT_ROLES, DEADLINE_RULES, MATTER_STATUSES, MATTER_TYPES, PRACTICE_AREAS, TASK_STATUSES } from './model.js';
import { runPractice } from './external.js';
import { openCorpus, searchArticles } from '../../lib/corpus.js';
import { withWorkload } from './team.js';

const textRender = (args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }];

function fail(message) {
	throw new Error(message);
}

function sid(exec) {
	return exec?.agent?.id ?? '';
}

function omit(args, keys) {
	const out = {};
	for (const [k, v] of Object.entries(args ?? {})) if (!keys.includes(k) && v !== undefined) out[k] = v;
	return out;
}

/**
 * 向 Host 注册全部工作台工具。
 * @param {object} ctx - 插件上下文。
 * @param {object} service - LawyerWorkbenchService 实例。
 */
export function registerTools(ctx, service) {
	const tools = ctx.get('tools');
	if (tools === undefined) {
		ctx.logger?.warn?.('lawyerWorkbench: tools 服务不可用，跳过 Agent 工具注册');
		return;
	}

	tools.register({
		name: 'lawbench_matter',
		description: [
			'律师工作台 · 项目。读取和管理跨对话共享的案件/项目空间（项目信息、阶段、状态、当事人、进展、任务、期限、资料、笔记、检索依据、工时；人员与分工见 lawbench_team / lawbench_record）。项目字段 requiredAreas 可标注所需专业领域（用于团队推荐）。',
			'actions: brief（全局简报：临期/逾期期限、在办项目、待确认事项）；list（项目列表，可 query/status 过滤）；get（单个项目）；context（某项目的完整上下文，省略 matterId 时使用当前会话已绑定的项目；未绑定时返回可选项）；create（新建项目并自动绑定当前会话）；update（按 patch 修改字段）；setStatus（改状态；结案/归档仅登记待确认事项，由用户批准）；advanceStage（推进阶段）；delete（仅登记待确认事项）；bind（把当前会话绑定到项目）。',
			'开始涉及某项目的任务前先调用 context 获取事实；不要凭对话记忆猜测项目内容。',
		].join('\n'),
		parameters: {
			type: 'object', additionalProperties: false, required: ['action'],
			properties: {
				action: { type: 'string', enum: ['brief', 'list', 'get', 'context', 'create', 'update', 'setStatus', 'advanceStage', 'delete', 'bind'], description: '要执行的动作。' },
				id: { type: 'string', description: '项目 id（get/update/setStatus/advanceStage/delete 需要）。' },
				matterId: { type: 'string', description: 'context/bind 可显式指定；省略时使用当前会话绑定。' },
				query: { type: 'string', description: 'list 的搜索词（名称、编号、委托人、案号、案由、标签）。' },
				status: { type: 'string', enum: MATTER_STATUSES, description: 'list 过滤或 setStatus 的目标状态。' },
				stage: { type: 'string', description: 'advanceStage 的目标阶段；省略则进入下一阶段。' },
				reason: { type: 'string', description: '状态变更或待确认事项的说明。' },
				name: { type: 'string', description: 'create：项目名称（必填）。' },
				type: { type: 'string', enum: MATTER_TYPES, description: 'create：项目类型。' },
				cause: { type: 'string', description: '案由/事项。' },
				client: { type: 'string', description: '委托人。' },
				opposing: { type: 'string', description: '对方当事人。' },
				court: { type: 'string', description: '受理法院/仲裁机构。' },
				caseNumber: { type: 'string', description: '案号。' },
				amount: { type: 'number', description: '标的额（元）。' },
				fee: { type: 'number', description: '律师费（元）。' },
				priority: { type: 'string', enum: ['高', '中', '低'], description: '优先级。' },
				risk: { type: 'string', enum: ['高', '中', '低'], description: '风险评估。' },
				confidentiality: { type: 'string', enum: ['公开', '内部', '秘密', '绝密'], description: '密级；绝密项目不得把内容送往本机之外。' },
				summary: { type: 'string', description: '案情/事项摘要。' },
				nextAction: { type: 'string', description: '下一步动作。' },
				dir: { type: 'string', description: '案卷目录（绝对路径，仅用于资料整理）。' },
				tags: { type: 'array', items: { type: 'string' }, description: '标签。' },
				requiredAreas: { type: 'array', items: { type: 'string', enum: PRACTICE_AREAS }, description: '项目需要的专业领域（用于团队人选匹配推荐）；如 ["民商事诉讼","公司商事与合同"]。' },
				patch: { type: 'object', description: 'update：要修改的字段（name、cause、client、opposing、court、caseNumber、amount、fee、priority、risk、confidentiality、summary、nextAction、dir、tags、requiredAreas、stages、stage、conflict、custom 等）。不得修改已固定的 id/创建信息。' },
			},
		},
		output: { schema: { type: 'object' }, render: textRender },
		timeoutMs: 30_000,
		isConcurrencySafe: () => false,
		presentCall: (args) => ({ card: 'generic', title: `律师工作台 · 项目 ${String(args?.action ?? '')}`, kind: String(args?.action ?? '').startsWith('delete') ? 'delete' : 'other', rawInput: args }),
		presentResult: (_args, result) => ({ card: 'generic', title: result?.isError ? '项目操作未完成' : '项目操作完成' }),
		async execute(args, exec) {
			if (args === null || typeof args !== 'object') fail('参数必须是对象。');
			const action = String(args.action ?? '');
			const sessionId = sid(exec);
			const p = (payload, a = action) => service.dispatch(`matter.${a}`, payload, 'agent', sessionId);
			switch (action) {
				case 'brief': return service.dispatch('matter.brief', {}, 'agent', sessionId);
				case 'list': {
					const store = await service.getStore();
					const items = service.listMatters(store, { query: args.query, status: args.status });
					return { count: items.length, matters: items.map((m) => ({ id: m.id, code: m.code, name: m.name, type: m.type, status: m.status, stage: m.stage, client: m.client, opposing: m.opposing, caseNumber: m.caseNumber, priority: m.priority, risk: m.risk, confidentiality: m.confidentiality, nextAction: m.nextAction, updatedAt: m.updatedAt })) };
				}
				case 'get': return p({ id: args.id }, 'get');
				case 'bind': return p({ matterId: args.matterId ?? args.id }, 'bind');
				case 'context': return p({ matterId: args.matterId ?? args.id, recentLimit: args.limit }, 'context');
				case 'create': {
					const data = omit(args, ['action', 'reason', 'patch']);
					if (typeof data.name !== 'string' || data.name.trim() === '') fail('create 需要非空的 name。');
					return p(data, 'create');
				}
				case 'update': {
					if (typeof args.id !== 'string' || args.id === '') fail('update 需要 id。');
					const patch = args.patch && typeof args.patch === 'object' ? { ...args.patch } : omit(args, ['action', 'id', 'reason', 'patch']);
					if (Object.keys(patch).length === 0) fail('update 需要 patch 或至少一个可修改字段。');
					return p({ id: args.id, patch, reason: args.reason }, 'update');
				}
				case 'setStatus': {
					if (typeof args.id !== 'string' || typeof args.status !== 'string') fail('setStatus 需要 id 与 status。');
					return p({ id: args.id, status: args.status, reason: args.reason }, 'setStatus');
				}
				case 'advanceStage': return p({ id: args.id, stage: args.stage, reason: args.reason }, 'advanceStage');
				case 'delete': return p({ id: args.id }, 'delete');
				default: fail(`未知 action：${action}`);
			}
		},
	});

	tools.register({
		name: 'lawbench_record',
		description: [
			'律师工作台 · 记录。在项目下新增/修改/删除/列出办案过程记录，也用于维护团队成员档案与办案分工。entity 取值：event（进展时间线：date,type,title,detail）、task（任务：title,detail,assignee,due,priority）、deadline（期限：title,kind,dueDate 或 baseDate+days+rule,baseDate,days,rule,note）、doc（资料/证据元数据：title,category,path,version,status,summary,tags,evidence{purpose,source,form,no,pages}；不会读取或改写文件内容）、party（当事人：role,name,kind,contact,address,note）、note（笔记：kind,title,content,date）、research（检索/法律依据笔记：question,findings,sources,confidence；新增时或被修改实质内容后强制为待核验，Agent 不得自行标为已核验，法条请改用 lawbench_verify 核验并记录）、time（工时：date,minutes,activity,description,billable）、link（外部链接：kind,title,url,note）、member（团队成员档案：name 必填,role 职级（合伙人/资深律师/执业律师/实习律师/律师助理/顾问/行政/其他）,title,department,employeeNo,status（在职/试用/休假/已离职）,practiceYears,capacityPct 产能百分比 0-100,joinedAt,office,contact,email,supervisorId,languages[],certificates[],capabilities[{area 专业领域,level 1-5,years,note 依据}],strengths,development 待提升方面,preferences 工作偏好,tags[],notes）；assignment（办案分工，仅用户可直接分配，Agent 调用只生成待确认事项：matterId,memberId,role 分工角色（'+ASSIGNMENT_ROLES.join('/')+'）,allocationPct 投入百分比 1-100,assignedAt,status 在任/已结束,note）。专业领域 area 取值：'+PRACTICE_AREAS.join('、')+'；能力 level：1 了解/2 可协助/3 能独立/4 熟练/5 专家。member 更新可直接进行；删除 member 仅登记待确认事项。',
			'action: add（新增，字段直接放在参数顶层；项目从属记录省略 matterId 时使用当前会话绑定项目；member 不需要 matterId）；update（id + patch）；delete（id；关键记录、member 与 assignment 仅登记待确认事项）；list（可按 matterId 过滤；member 可按 role/status/area 过滤，assignment 可按 memberId/status/matterId 过滤）；complete/reopen（仅 deadline）；setStatus（仅 task：status 取值 '+TASK_STATUSES.join('/')+'）；importDirectory（仅 doc：matterId，可选 dir，扫描案卷目录并登记文件元数据，不移动不复制）。',
			'新建、修改关键记录都会进入项目时间线或刷新项目更新时间；人员调配仅在用户批准后生效并自动写入项目进展时间线。不要编造未发生的事实、日期、文件或人员能力评价。',
		].join('\n'),
		parameters: {
			type: 'object', additionalProperties: true, required: ['action', 'entity'],
			properties: {
				action: { type: 'string', enum: ['add', 'update', 'delete', 'list', 'complete', 'reopen', 'setStatus', 'importDirectory'], description: '动作。' },
				entity: { type: 'string', enum: ['event', 'task', 'deadline', 'doc', 'party', 'note', 'research', 'time', 'link', 'member', 'assignment'], description: '记录种类（member=团队成员档案，assignment=办案分工）。' },
				id: { type: 'string', description: 'update/delete/complete/reopen/setStatus 需要。' },
				matterId: { type: 'string', description: '所属项目；省略时自动使用当前会话绑定的项目。' },
				patch: { type: 'object', description: 'update 的字段补丁；也可把字段直接放在顶层。' },
				reason: { type: 'string', description: '变更说明（可选）。' },
				dir: { type: 'string', description: 'importDirectory：目录绝对路径，省略时使用项目 dir。' },
				recursive: { type: 'boolean', description: 'importDirectory：是否递归（默认 true）。' },
				limit: { type: 'integer', description: 'list：返回条数上限（1-300，默认 100）。' },
				area: { type: 'string', description: 'list member：按专业领域过滤（PRACTICE_ARERES 之一）。' },
				data: { type: 'object', additionalProperties: true, description: 'add 备用载体：把记录字段放在 data 对象内（与顶层字段等效；顶层字段优先）。宿主会过滤 schema 未声明的参数，实体字段已全部在下方声明，一般无需使用。' },
				// ── 实体字段（add/update 使用）：宿主按 schema 过滤参数，未声明字段会被丢弃，必须逐一声明 ──
				name: { type: 'string', description: 'party：当事人名称；member：成员姓名。' },
				role: { type: 'string', description: 'party：委托人/对方当事人/共同原告/共同被告/第三人/代理人/联系人/法院/仲裁机构/鉴定人/证人/其他。member：合伙人/资深律师/执业律师/实习律师/律师助理/顾问/行政/其他。assignment：牵头合伙人/主办律师/协办律师/律师助理/复核律师/专家顾问。' },
				kind: { type: 'string', description: 'party：自然人/法人/非法人组织/机构。note：会议纪要/庭审记录/沟通记录/办案思路/待办灵感/其他。link：法院公告/裁判文书/执行信息/工商信息/法规/其他。' },
				contact: { type: 'string', description: 'party/member：联系方式。' },
				address: { type: 'string', description: 'party：地址。' },
				idNumber: { type: 'string', description: 'party：证件号码（读取时脱敏）。' },
				note: { type: 'string', description: 'party/deadline/assignment：备注。' },
				notes: { type: 'string', description: 'member：备注。' },
				date: { type: 'string', description: 'event/time/note：日期 YYYY-MM-DD。' },
				type: { type: 'string', description: 'event：立案/送达/举证/开庭/裁判/上诉/执行/沟通/会议/文书/检索/费用/状态变更/阶段变更/人员调配/资料/其他。' },
				title: { type: 'string', description: 'event/task/deadline/doc/note/link：标题。' },
				detail: { type: 'string', description: 'event/task：详情。' },
				docIds: { type: 'array', items: { type: 'string' }, description: 'event：关联资料 id 列表。' },
				assignee: { type: 'string', description: 'task：负责人。' },
				due: { type: 'string', description: 'task：截止日期 YYYY-MM-DD。' },
				priority: { type: 'string', enum: ['高', '中', '低'], description: 'task：优先级，默认中。' },
				status: { type: 'string', description: 'task：待办/进行中/待确认/已完成/已取消。deadline：待办/已完成/已放弃。research：待核验/已核验/有争议。member：在职/试用/休假/已离职。assignment：在任/已结束。' },
				dueDate: { type: 'string', description: 'deadline：届满日 YYYY-MM-DD（与 baseDate+days 二选一）。' },
				baseDate: { type: 'string', description: 'deadline：起算日 YYYY-MM-DD。' },
				baseEvent: { type: 'string', description: 'deadline：起算事件说明。' },
				days: { type: 'integer', description: 'deadline：期间天数（配合 baseDate）。' },
				rule: { type: 'string', enum: ['自然日', '工作日', '其他'], description: 'deadline：计算口径，默认自然日。' },
				computedBy: { type: 'string', description: 'deadline：计算方式说明。' },
				verified: { type: 'boolean', description: 'deadline：是否已人工核验。' },
				remindDays: { type: 'array', items: { type: 'integer' }, description: 'deadline：提前提醒天数列表，默认 [7,3,1]。' },
				docId: { type: 'string', description: 'deadline：关联资料 id。' },
				category: { type: 'string', description: 'doc：资料分类。' },
				path: { type: 'string', description: 'doc：文件路径。' },
				version: { type: 'string', description: 'doc：版本号。' },
				summary: { type: 'string', description: 'doc：摘要。' },
				tags: { type: 'array', items: { type: 'string' }, description: 'doc/member：标签列表。' },
				pages: { type: 'integer', description: 'doc：页数。' },
				size: { type: 'integer', description: 'doc：文件大小（字节）。' },
				mtime: { type: 'string', description: 'doc：文件修改时间。' },
				evidence: { type: 'object', description: 'doc：证据元数据 {no, purpose, source, form, pages, objection, admitted}。' },
				citations: { type: 'object', description: 'doc：引用核验信息 {verified, verifiedAt, tool, count}。' },
				linkedTaskIds: { type: 'array', items: { type: 'string' }, description: 'doc：关联任务 id 列表。' },
				confidentiality: { type: 'string', enum: ['公开', '内部', '秘密', '绝密'], description: 'doc：密级，默认内部。' },
				content: { type: 'string', description: 'note：正文。' },
				question: { type: 'string', description: 'research：研究问题。' },
				method: { type: 'string', description: 'research：研究方法。' },
				findings: { type: 'string', description: 'research：研究发现。' },
				sources: { type: 'array', items: { type: 'string' }, description: 'research：来源列表。' },
				articles: { type: 'array', items: { type: 'object' }, description: 'research：法条依据列表。' },
				cases: { type: 'array', items: { type: 'object' }, description: 'research：类案列表。' },
				confidence: { type: 'string', enum: ['高', '中', '低'], description: 'research：把握程度，默认中。' },
				minutes: { type: 'integer', description: 'time：工时（分钟，>0）。' },
				activity: { type: 'string', description: 'time：检索/起草/审查/会议/庭审/沟通/调查/其他。' },
				description: { type: 'string', description: 'time：工作说明。' },
				billable: { type: 'boolean', description: 'time：是否计费，默认 true。' },
				url: { type: 'string', description: 'link：链接（http:// 或 https:// 开头）。' },
				department: { type: 'string', description: 'member：部门。' },
				employeeNo: { type: 'string', description: 'member：工号。' },
				practiceYears: { type: 'number', description: 'member：执业年限。' },
				capacityPct: { type: 'integer', description: 'member：产能百分比（0-100，默认 100）。' },
				joinedAt: { type: 'string', description: 'member：入所日期。' },
				office: { type: 'string', description: 'member：办公室。' },
				email: { type: 'string', description: 'member：邮箱。' },
				supervisorId: { type: 'string', description: 'member：指导律师 id。' },
				languages: { type: 'array', items: { type: 'string' }, description: 'member：语言列表。' },
				certificates: { type: 'array', items: { type: 'string' }, description: 'member：执业证书记录。' },
				capabilities: { type: 'array', items: { type: 'object' }, description: 'member：能力画像 [{area, level 1-5, years, note}]。' },
				strengths: { type: 'string', description: 'member：优势。' },
				development: { type: 'string', description: 'member：待提升方面。' },
				preferences: { type: 'string', description: 'member：工作偏好。' },
				memberId: { type: 'string', description: 'assignment：成员 id。' },
				allocationPct: { type: 'integer', description: 'assignment：投入百分比（1-100，默认 20）。' },
				assignedAt: { type: 'string', description: 'assignment：分派日期。' },
				endAt: { type: 'string', description: 'assignment：结束日期。' },
			},
		},
		output: { schema: { type: 'object' }, render: textRender },
		timeoutMs: 60_000,
		isConcurrencySafe: () => false,
		presentCall: (args) => ({ card: 'generic', title: `律师工作台 · ${String(args?.entity ?? '')} ${String(args?.action ?? '')}`, kind: args?.action === 'delete' ? 'delete' : args?.action === 'importDirectory' ? 'read' : 'edit', rawInput: args }),
		presentResult: (_args, result) => ({ card: 'generic', title: result?.isError ? '记录操作未完成' : '记录操作完成' }),
		async execute(args, exec) {
			if (args === null || typeof args !== 'object') fail('参数必须是对象。');
			const action = String(args.action ?? '');
			const entity = String(args.entity ?? '');
			const allowed = ['event', 'task', 'deadline', 'doc', 'party', 'note', 'research', 'time', 'link', 'member', 'assignment'];
			if (!allowed.includes(entity)) fail(`entity 应为：${allowed.join(' / ')}`);
			const sessionId = sid(exec);
			const store = await service.getStore();
			const boundMatter = () => sessionId ? store.get('binding', `b-${sessionId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80)}`)?.matterId ?? '' : '';
			const withMatter = (payload) => {
				const p = { ...payload };
				if (!p.matterId) p.matterId = boundMatter();
				return p;
			};
			if (action === 'add') {
				let data = omit(args, ['action', 'entity', 'reason', 'patch', 'data']);
				if (args.data && typeof args.data === 'object' && !Array.isArray(args.data)) {
					data = { ...args.data, ...data };
				}
				if (entity === 'member') data = { ...data };
				else data = withMatter(data);
				if (!['research', 'time', 'link', 'member'].includes(entity) && !data.matterId) fail('新增该记录需要 matterId，或先把当前会话绑定到一个项目。');
				if (entity === 'member' && (typeof data.name !== 'string' || data.name.trim() === '')) fail('新增 member 需要非空的 name。');
				if (entity === 'time' && !args.date) data.date = undefined;
				return service.dispatch(`${entity}.add`, data, 'agent', sessionId);
			}
			if (action === 'update') {
				if (typeof args.id !== 'string') fail('update 需要 id。');
				let patch = args.patch && typeof args.patch === 'object' ? { ...args.patch } : omit(args, ['action', 'entity', 'id', 'reason', 'patch', 'data']);
				if (args.data && typeof args.data === 'object' && !Array.isArray(args.data)) {
					for (const [k, v] of Object.entries(args.data)) if (patch[k] === undefined) patch[k] = v;
				}
				if (Object.keys(patch).length === 0) fail('update 需要 patch。');
				return service.dispatch(`${entity}.update`, { id: args.id, patch, reason: args.reason }, 'agent', sessionId);
			}
			if (action === 'delete') {
				if (typeof args.id !== 'string') fail('delete 需要 id。');
				return service.dispatch(`${entity}.delete`, { id: args.id }, 'agent', sessionId);
			}
			if (action === 'list') {
				const limit = Math.min(Math.max(Number(args.limit ?? 100), 1), 300);
				if (entity === 'member') {
					let records = store.all('member');
					if (args.role) records = records.filter((r) => r.role === args.role);
					if (args.status) records = records.filter((r) => r.status === args.status);
					if (args.area) records = records.filter((r) => (r.capabilities ?? []).some((c) => c.area === args.area));
					records = withWorkload(records, store.all('assignment'), store.all('matter'));
					return { entity, count: records.length, records: records.slice(0, limit) };
				}
				const matterId = args.matterId || boundMatter();
				let records = store.all(entity).filter((r) => !matterId || r.matterId === matterId);
				if (entity === 'assignment' && args.memberId) records = records.filter((r) => r.memberId === args.memberId);
				if (entity === 'assignment' && args.status) records = records.filter((r) => r.status === args.status);
				const publicRecords = entity === 'party' ? records.map((r) => service.publicRecord('party', r)) : records;
				return { entity, count: publicRecords.length, records: publicRecords.slice(0, limit) };
			}
			if (action === 'complete' || action === 'reopen') {
				if (entity !== 'deadline') fail('complete/reopen 仅适用于 deadline。');
				return service.dispatch(`deadline.${action}`, { id: args.id }, 'agent', sessionId);
			}
			if (action === 'setStatus') {
				if (entity !== 'task') fail('setStatus 仅适用于 task（期限用 complete/reopen）。');
				return service.dispatch('task.setStatus', { id: args.id, status: args.status }, 'agent', sessionId);
			}
			if (action === 'importDirectory') {
				if (entity !== 'doc') fail('importDirectory 仅适用于 doc。');
				return service.dispatch('doc.importDirectory', { matterId: args.matterId || boundMatter(), dir: args.dir, recursive: args.recursive }, 'agent', sessionId);
			}
			fail(`未知 action：${action}`);
		},
	});

	tools.register({
		name: 'lawbench_verify',
		description: [
			'律师工作台 · 法条核验与确定性计算（离线，不联网）。lookup / search 走本地语料层（node:sqlite），其余走本机脚本。',
			'action: lookup —— 精确查询法规条文原文并做现行有效性初筛（doc 法规名，article 条号如 585 或 第五百八十五条，asOf 基准日 YYYY-MM-DD）；默认把结果记入研究条目（save:false 可关闭，matterId 省略用当前绑定项目）。返回原文、来源、有效性状态与脚本告警；这些结果只代表本地语料，引用前仍须按 cn-law-corpus 技能规则核对。verify_text —— 检查一段文本中的法条引用缺陷，save:true 时把摘要记入研究条目。search —— 关键词检索本地法规语料，返回前 limit 条摘要。deadline —— 期间天数计算（baseDate, days, rule: 自然日/工作日）；工作日仅跳过周末、未接入法定节假日与调休，结果需律师核验。interest —— 单利计算（principal, rate 年利率小数如 0.04, from, to, kind）。',
			'不得把本工具未返回的法条原文或有效性写成已核验；未命中时如实标注待核验。',
		].join('\n'),
		parameters: {
			type: 'object', additionalProperties: false, required: ['action'],
			properties: {
				action: { type: 'string', enum: ['lookup', 'verify_text', 'search', 'deadline', 'interest'] },
				doc: { type: 'string', description: 'lookup：法规名称。' }, article: { type: 'string', description: 'lookup：条号。' },
				text: { type: 'string', description: 'verify_text：待核验文本（最多约 20000 字）。' },
				query: { type: 'string', description: 'search：关键词。' }, limit: { type: 'integer', description: 'search：返回条数（1-10，默认 5）。' },
				asOf: { type: 'string', description: 'lookup/verify_text：基准日 YYYY-MM-DD，默认今日。' },
				matterId: { type: 'string', description: '可选：写入的研究条目所属项目。' },
				question: { type: 'string', description: '可选：研究问题，写入研究条目。' },
				save: { type: 'boolean', description: 'lookup 默认 true；verify_text 默认 false。' },
				baseDate: { type: 'string', description: 'deadline：起算日 YYYY-MM-DD。' }, days: { type: 'integer', description: 'deadline：期间天数。' }, rule: { type: 'string', enum: DEADLINE_RULES, description: 'deadline：自然日或工作日。' },
				principal: { type: 'number', description: 'interest：本金（元）。' }, rate: { type: 'number', description: 'interest：年利率小数。' }, from: { type: 'string', description: 'interest：起算日。' }, to: { type: 'string', description: 'interest：截止日。' }, kind: { type: 'string', enum: ['generic', 'loan4x', 'delayed'], description: 'interest：计算口径，默认 generic。' },
			},
		},
		output: { schema: { type: 'object' }, render: textRender },
		timeoutMs: 90_000,
		isConcurrencySafe: () => true,
		presentCall: (args) => ({ card: 'generic', title: `律师工作台 · 核验/${String(args?.action ?? '')}`, kind: 'other', rawInput: args }),
		presentResult: (_args, result) => ({ card: 'generic', title: result?.isError ? '核验未完成' : '核验完成' }),
		async execute(args, exec) {
			if (args === null || typeof args !== 'object') fail('参数必须是对象。');
			const action = String(args.action ?? '');
			const sessionId = sid(exec);
			const store = await service.getStore();
			const settings = store.settings();
			if (action === 'lookup') {
				if (typeof args.doc !== 'string' || typeof args.article !== 'string') fail('lookup 需要 doc 与 article。');
				return service.lookupAndRecord({ ...args, signal: exec.signal }, sessionId);
			}
			if (action === 'verify_text') {
				if (typeof args.text !== 'string' || args.text.trim() === '') fail('verify_text 需要非空 text。');
				if (args.text.length > 60_000) fail('text 过长（上限 60000 字符）；请分段核验。');
				return service.verifyTextAndRecord({ ...args }, sessionId);
			}
			if (action === 'search') {
				const query = String(args.query ?? '').trim();
				if (!query) fail('search 需要 query。');
				const limit = Math.min(Math.max(Number(args.limit ?? 5), 1), 10);
				// 与 law_search 同一个语料层、同一套检索语义 —— 不另起 Python 进程。
				const rows = searchArticles(openCorpus(), query, { limit });
				return { query, count: rows.length, results: rows.map((r) => ({ law: r.title, article: r.art_label, status: r.status, docType: r.doc_type, effectiveDate: r.effective_date, excerpt: String(r.text ?? '').slice(0, 500), sourceUrl: r.source_url ?? '' })), caveat: '检索结果按相关度排序，可能包含已修改或历史文本；引用前请用 lookup 取得原文并核验有效性。' };
			}
			if (action === 'deadline') return service.computeDeadline({ baseDate: args.baseDate, days: args.days, rule: args.rule ?? '自然日' }, settings);
			if (action === 'interest') {
				const principal = Number(args.principal);
				const rate = Number(args.rate);
				if (!Number.isFinite(principal) || principal <= 0) fail('principal 应为正数。');
				if (!Number.isFinite(rate) || rate < 0) fail('rate 应为非负小数（如 0.04）。');
				if (typeof args.from !== 'string' || typeof args.to !== 'string') fail('interest 需要 from 与 to（YYYY-MM-DD）。');
				const raw = await runPractice(settings, ['interest', '--principal', String(principal), '--rate', String(rate), '--from', args.from, '--to', args.to, '--kind', args.kind ?? 'generic'], { signal: exec.signal });
				return { ...raw, caveat: '单利计算结果仅为算术辅助，不构成对基数、利率、起止时点或法律适用的认定；请结合合同约定与现行规则核验。' };
			}
			fail(`未知 action：${action}`);
		},
	});

	tools.register({
		name: 'lawbench_team',
		description: [
			'律师工作台 · 团队与分配（合伙人视角，只读决策支持）。读取团队成员档案与能力画像、当前负荷与在手项目，并为某项目推荐合适人选。',
			'action: overview —— 团队总览：每名成员的职级、状态、能力画像（专业领域×1–5级）、当前负荷（在任分工投入之和 / 产能%）、在手项目、未完成任务数、紧急期限；并列出未配备人员的进行中项目、缺少牵头/主办的项目、超载与较满人员。可用 role（档案职级）、area（专业领域）、availableOnly:true（仅空闲/正常可承接）、query 过滤。get —— 单名成员详情（memberId）：档案、能力画像、在研项目与负荷。suggest —— 为项目推荐人选（matterId，可选 assignmentRole 默认 主办律师，limit）：按项目 requiredAreas（未标注时按案由/标签推断并标注）匹配能力画像、负荷余量与职级，返回评分、理由与风险提示；只读，不分配。',
			'本工具不分配人员。需要实际分配/调整/移除时，调用 lawbench_record entity:"assignment" action:"add"/"update"/"delete"——作为 Agent 只会生成「人员调配」待确认事项，由合伙人在侧边栏工作台批准后才生效。能力画像应以用户提供或可核对的事实为依据，不得编造；推荐结果不是对律师能力的定论。',
		].join('\n'),
		parameters: {
			type: 'object', additionalProperties: false, required: ['action'],
			properties: {
				action: { type: 'string', enum: ['overview', 'get', 'suggest'], description: 'overview 团队总览；get 成员详情；suggest 推荐人选。' },
				memberId: { type: 'string', description: 'get：成员 id；overview 也可传以只看该成员。' },
				role: { type: 'string', description: 'overview：按档案职级过滤（如 合伙人、执业律师、律师助理）。' },
				area: { type: 'string', enum: PRACTICE_AREAS, description: 'overview：具备该专业领域画像的成员。' },
				availableOnly: { type: 'boolean', description: 'overview：仅返回负荷为空闲或正常的可承接成员。' },
				query: { type: 'string', description: 'overview：按姓名/头衔/部门/标签关键词过滤。' },
				matterId: { type: 'string', description: 'suggest：要推荐人选的项目 id。' },
				assignmentRole: { type: 'string', enum: ASSIGNMENT_ROLES, description: 'suggest：拟分配的分工角色，默认 主办律师。' },
				limit: { type: 'integer', minimum: 1, maximum: 20, description: 'suggest：返回人数，默认 5。' },
			},
		},
		output: { schema: { type: 'object' }, render: textRender },
		timeoutMs: 30_000,
		isConcurrencySafe: () => true,
		presentCall: (args) => ({ card: 'generic', title: `律师工作台 · 团队/${String(args?.action ?? '')}`, kind: 'other', rawInput: args }),
		presentResult: (_args, result) => ({ card: 'generic', title: result?.isError ? '团队查询未完成' : '团队查询完成' }),
		async execute(args, exec) {
			if (args === null || typeof args !== 'object') fail('参数必须是对象。');
			const action = String(args.action ?? '');
			const sessionId = sid(exec);
			if (action === 'overview') return service.dispatch('team.overview', { role: args.role, area: args.area, availableOnly: args.availableOnly === true, query: args.query }, 'agent', sessionId);
			if (action === 'get') {
				if (typeof args.memberId !== 'string' || args.memberId === '') fail('get 需要 memberId。');
				return service.dispatch('team.overview', { memberId: args.memberId }, 'agent', sessionId);
			}
			if (action === 'suggest') {
				if (typeof args.matterId !== 'string' || args.matterId === '') fail('suggest 需要 matterId。');
				return service.dispatch('team.suggest', { matterId: args.matterId, assignmentRole: args.assignmentRole, limit: args.limit }, 'agent', sessionId);
			}
			fail(`未知 action：${action}`);
		},
	});

	tools.register({
		name: 'lawbench_data',
		description: [
			'律师工作台 · JSON 数据接口。以 JSON 批量读取/更新工作台业务数据，供技能、脚本化流程或数据迁移使用；与 UI 共用同一校验与权限。',
			'action: schema —— 返回可导入实体的字段说明、枚举、默认值、导入顺序与规则（可传 entity 只看一种，如 "member"）。export —— 导出业务数据的原始 JSON：data 以表名为键（matters, parties, events, tasks, deadlines, docs, notes, research, time_entries, links, members, assignments）。可传 entities:[…] 只导出部分实体；matterId 只导出某项目相关记录。不含待确认事项/会话绑定/设置。对 Agent 导出时当事人证件号脱敏。import —— 接收同样形状的 data：带已有 id 的记录按字段差异更新，无 id 或不存在的 id 新增；先默认 dryRun:true 做字段校验（不写入，返回 wouldCreate/wouldUpdate/wouldPending 统计），确认无误后以 dryRun:false 真正写入，返回逐条 results 与 errors。新建成员/项目/记录可直接写入；但 assignment 的新增/调整、member 删除、项目结案/归档、关键记录删除等仍只会产生 pending-confirmation 待确认事项，须律师在面板批准；Agent 导入不能伪造核验标记（articles/report/verified/citations 被忽略或重置）；party.idNumber 脱敏值不会回写覆盖。',
			'所有写入都走服务层校验（字段路径会出现在错误信息中）；失败条目不影响其他条目，报告逐条给出 created/updated/pending-confirmation/unchanged/failed。不要直接编辑磁盘上的存储文件。',
		].join('\n'),
		parameters: {
			type: 'object', additionalProperties: false, required: ['action'],
			properties: {
				action: { type: 'string', enum: ['schema', 'export', 'import'], description: 'schema 字段说明；export 导出；import 导入/更新。' },
				entity: { type: 'string', description: 'schema：只看一种实体；export：等价于 entities:[entity]。可用：matter/member/assignment/party/event/task/deadline/doc/note/research/time/link 或对应表名。' },
				entities: { type: 'array', items: { type: 'string' }, description: 'export：只导出这些实体（可选）。' },
				matterId: { type: 'string', description: 'export：只导出某项目相关的记录（可选）。' },
				data: { type: 'object', additionalProperties: true, description: 'import：JSON 数据对象，键为表名或实体名，值为记录数组。例如 {"members":[{"id":"u-…","title":"高级合伙人"}],"matters":[{"id":"m-…","nextAction":"…"}]}。' },
				dryRun: { type: 'boolean', description: 'import：默认 true 只做字段预检不写入；确认后传 false 才真正写入。' },
			},
		},
		output: { schema: { type: 'object' }, render: textRender },
		timeoutMs: 120_000,
		isConcurrencySafe: () => false,
		presentCall: (args) => ({ card: 'generic', title: `律师工作台 · 数据/${String(args?.action ?? '')}`, kind: args?.action === 'import' ? 'edit' : 'read', rawInput: args?.action === 'import' ? { dataKeys: Object.keys(args?.data ?? {}), dryRun: args?.dryRun !== false } : args }),
		presentResult: (_args, result) => ({ card: 'generic', title: result?.isError ? '数据操作未完成' : '数据操作完成' }),
		async execute(args, exec) {
			if (args === null || typeof args !== 'object') fail('参数必须是对象。');
			const action = String(args.action ?? '');
			const sessionId = sid(exec);
			if (action === 'schema') return service.dispatch('data.schema', { entity: args.entity }, 'agent', sessionId);
			if (action === 'export') return service.dispatch('data.export', { entities: args.entities ?? args.entity, matterId: args.matterId }, 'agent', sessionId);
			if (action === 'import') {
				if (args.data === null || typeof args.data !== 'object' || Array.isArray(args.data)) fail('import 需要 data 对象：{"members":[…],"matters":[…]}');
				return service.dispatch('data.import', { data: args.data, dryRun: args.dryRun !== false }, 'agent', sessionId);
			}
			fail(`未知 action：${action}`);
		},
	});
}
