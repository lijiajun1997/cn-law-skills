/**
 * 律师工作台数据模型 —— 实体、枚举、字段校验与派生计算。
 *
 * 纯函数模块：不依赖 DSH 运行时，Host 服务、工具与测试共用同一套规则。
 *
 * 设计约束：
 * - 记录是普通 JSON 对象，键名固定；未知字段原样保留（旧读者忽略、新读者可用）。
 * - 枚举值用中文短语，律师与 Agent 看到的是同一套词表，不做二次映射。
 * - 校验在写入边界执行（存储域的 valueSchema），失败带字段路径，便于定位。
 */

/** 实体种类 → 存储表名 / id 前缀 / 字段规格。 */
export const RECORDS = {};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

/** 校验失败。`path` 指向出错字段，例如 `deadline.dueDate`。 */
export class ModelError extends Error {
	/**
	 * @param {string} path - 出错字段路径。
	 * @param {string} message - 面向用户的说明。
	 */
	constructor(path, message) {
		super(`${path}：${message}`);
		this.name = 'ModelError';
		this.path = path;
		this.reason = message;
	}
}

/* ───────────────────────── 枚举词表 ───────────────────────── */

export const MATTER_TYPES = ['诉讼', '仲裁', '非诉专项', '常年法顾', '刑事', '行政', '执行', '其他'];
export const MATTER_STATUSES = ['立项', '在办', '暂停', '结案', '归档'];
/** 进入这些状态意味着对外结论已经落地，Agent 只能提议、由用户确认。 */
export const TERMINAL_STATUSES = ['结案', '归档'];
export const ACTIVE_STATUSES = ['立项', '在办', '暂停'];
export const PRIORITIES = ['高', '中', '低'];
export const CONFIDENTIALITY = ['公开', '内部', '秘密', '绝密'];
/** 绝密项目：任何情况下都不允许把内容送出本机。 */
export const NO_EGRESS_CONFIDENTIALITY = ['绝密'];
export const CONFLICT_STATUSES = ['未检索', '无冲突', '有冲突', '待复核'];

export const STAGE_TEMPLATES = {
	诉讼: ['诉前', '立案', '一审', '二审', '再审', '执行'],
	仲裁: ['申请', '受理', '审理', '裁决', '执行'],
	非诉专项: ['立项', '尽调', '起草', '谈判', '交付'],
	常年法顾: ['日常', '专项'],
	刑事: ['侦查', '审查起诉', '一审', '二审', '执行'],
	行政: ['复议', '一审', '二审', '执行'],
	执行: ['申请执行', '财产查控', '处置', '分配'],
	其他: ['进行中'],
};

export const PARTY_ROLES = [
	'委托人', '对方当事人', '共同原告', '共同被告', '第三人', '代理人', '联系人',
	'法院', '仲裁机构', '鉴定人', '证人', '其他',
];
export const PARTY_KINDS = ['自然人', '法人', '非法人组织', '机构'];

export const EVENT_TYPES = [
	'立案', '送达', '举证', '开庭', '裁判', '上诉', '执行', '沟通', '会议',
	'文书', '检索', '费用', '状态变更', '阶段变更', '人员调配', '资料', '其他',
];

/** 能力画像使用的专业领域词表（与项目 requiredAreas、成员 capabilities.area 共用）。 */
export const PRACTICE_AREAS = [
	'民商事诉讼', '仲裁', '劳动争议', '婚姻家事', '刑事辩护', '行政争议', '知识产权',
	'公司商事与合同', '建设工程与房地产', '金融与资本市场', '破产重整', '执行',
	'税法', '数据合规与网络安全', '涉外与跨境', '常年法律顾问', '其他',
];
/** 团队成员身份/职级。 */
export const MEMBER_ROLES = ['合伙人', '资深律师', '执业律师', '实习律师', '律师助理', '顾问', '行政/其他'];
export const MEMBER_STATUSES = ['在职', '试用', '休假', '已离职'];
/** 可被分配案件的在册状态（休假暂不计入可分配）。 */
export const ASSIGNABLE_MEMBER_STATUSES = ['在职', '试用'];
/** 能力等级 1–5 的标签。 */
export const CAPABILITY_LABELS = { 1: '了解', 2: '可协助', 3: '能独立', 4: '熟练', 5: '专家' };
/** 一个项目内的分工角色。 */
export const ASSIGNMENT_ROLES = ['牵头合伙人', '主办律师', '协办律师', '律师助理', '复核律师', '专家顾问'];
export const ASSIGNMENT_STATUSES = ['在任', '已结束'];
/** 负荷状态标签。 */
export const WORKLOAD_LABELS = { light: '空闲', normal: '正常', tight: '较满', overloaded: '超载', unavailable: '不可分配' };

export const TASK_STATUSES = ['待办', '进行中', '待确认', '已完成', '已取消'];
export const TASK_OPEN_STATUSES = ['待办', '进行中', '待确认'];

export const DEADLINE_KINDS = ['法定', '约定', '内部'];
export const DEADLINE_RULES = ['自然日', '工作日', '其他'];
export const DEADLINE_STATUSES = ['待办', '已完成', '已放弃'];

export const DOC_CATEGORIES = [
	'证据', '文书', '合同', '客户材料', '检索报告', '庭审记录', '送达材料', '财务', '其他',
];
export const DOC_STATUSES = ['草稿', '待审', '定稿', '已提交', '已归档', '作废'];
export const EVIDENCE_FORMS = ['原件', '复印件', '扫描件', '电子数据', '视听资料', '证人证言', '鉴定意见', '勘验笔录', '其他'];
export const EVIDENCE_ADMITTED = ['未质证', '认可', '部分认可', '不认可'];

export const NOTE_KINDS = ['会议纪要', '庭审记录', '沟通记录', '办案思路', '待办灵感', '其他'];
export const RESEARCH_SOURCES = ['法规', '案例', '学理', '其他'];
export const RESEARCH_STATUSES = ['待核验', '已核验', '有争议'];
export const CONFIDENCE = ['高', '中', '低'];
export const TIME_ACTIVITIES = ['检索', '起草', '审查', '会议', '庭审', '沟通', '调查', '其他'];

export const PROPOSAL_KINDS = ['状态变更', '删除', '当事人变更', '权限', '人员调配', '其他'];
export const PROPOSAL_STATUSES = ['待确认', '已批准', '已驳回'];

export const LINK_KINDS = ['法院公告', '裁判文书', '执行信息', '工商信息', '法规', '其他'];

export const NETWORK_POLICY = ['禁止', '每次询问', '允许'];
export const WRITE_SCOPE = ['案卷目录', '不限'];
export const ACTORS = ['user', 'agent'];

/* ───────────────────────── 字段规格 ───────────────────────── */

const f = {
	str: (d = '') => ({ type: 'str', d }),
	req: () => ({ type: 'str', d: '', required: true }),
	enum: (values, d) => ({ type: 'enum', values, d: d ?? values[0] }),
	num: (d = 0, opts = {}) => ({ type: 'num', d, ...opts }),
	int: (d = 0, opts = {}) => ({ type: 'int', d, ...opts }),
	bool: (d = false) => ({ type: 'bool', d }),
	date: () => ({ type: 'date', d: '' }),
	iso: () => ({ type: 'iso', d: '' }),
	strarr: () => ({ type: 'strarr', d: [] }),
	numarr: (d = []) => ({ type: 'numarr', d }),
	obj: (shape, d = {}) => ({ type: 'obj', shape, d }),
	arr: (shape) => ({ type: 'arr', shape, d: [] }),
	json: (d = null) => ({ type: 'json', d }),
};

const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

function isPlainObject(value) {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 校验并归一化一个字段。
 * @param {object} spec - 字段规格。
 * @param {unknown} value - 输入值；`undefined`/`null` 取默认值。
 * @param {string} path - 错误路径。
 * @returns {unknown} 归一化后的值。
 */
function normalizeField(spec, value, path) {
	if (value === undefined || value === null) {
		if (spec.required) throw new ModelError(path, '必填');
		// 嵌套对象的默认值也要逐字段补全默认（否则子字段为 undefined，无法无损序列化）。
		if (spec.type === 'obj') return normalizeShape(spec.shape, spec.d ?? {}, path);
		return clone(spec.d);
	}
	switch (spec.type) {
		case 'str': {
			if (typeof value !== 'string') throw new ModelError(path, '应为文本');
			if (spec.required && value.trim() === '') throw new ModelError(path, '必填');
			return value;
		}
		case 'enum': {
			if (typeof value !== 'string' || !spec.values.includes(value)) {
				throw new ModelError(path, `取值应为：${spec.values.join(' / ')}`);
			}
			return value;
		}
		case 'num': {
			if (typeof value !== 'number' || !Number.isFinite(value)) throw new ModelError(path, '应为数字');
			if (spec.min !== undefined && value < spec.min) throw new ModelError(path, `不能小于 ${spec.min}`);
			if (spec.max !== undefined && value > spec.max) throw new ModelError(path, `不能大于 ${spec.max}`);
			return value;
		}
		case 'int': {
			if (!Number.isSafeInteger(value)) throw new ModelError(path, '应为整数');
			if (spec.min !== undefined && value < spec.min) throw new ModelError(path, `不能小于 ${spec.min}`);
			if (spec.max !== undefined && value > spec.max) throw new ModelError(path, `不能大于 ${spec.max}`);
			return value;
		}
		case 'bool': {
			if (typeof value !== 'boolean') throw new ModelError(path, '应为是/否');
			return value;
		}
		case 'date': {
			// 非必填日期允许空串：它既是“未设置”的默认值，也是落盘后重新读取时的合法状态。
			if (value === '' && !spec.required) return '';
			if (typeof value !== 'string' || !DATE_RE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
				throw new ModelError(path, '日期格式应为 YYYY-MM-DD');
			}
			return value;
		}
		case 'iso': {
			// 同上：可选时间字段为空串表示尚未发生（如 completedAt / decidedAt / verifiedAt）。
			if (value === '' && !spec.required) return '';
			if (typeof value !== 'string' || !ISO_RE.test(value) || Number.isNaN(Date.parse(value))) {
				throw new ModelError(path, '时间格式应为 ISO 8601');
			}
			return value;
		}
		case 'strarr': {
			if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
				throw new ModelError(path, '应为文本列表');
			}
			return [...value];
		}
		case 'numarr': {
			if (!Array.isArray(value) || value.some((item) => typeof item !== 'number' || !Number.isFinite(item))) {
				throw new ModelError(path, '应为数字列表');
			}
			return [...value];
		}
		case 'obj': {
			if (!isPlainObject(value)) throw new ModelError(path, '应为对象');
			return normalizeShape(spec.shape, value, path);
		}
		case 'arr': {
			if (!Array.isArray(value)) throw new ModelError(path, '应为列表');
			return value.map((item, index) => {
				if (!isPlainObject(item)) throw new ModelError(`${path}[${index}]`, '应为对象');
				return normalizeShape(spec.shape, item, `${path}[${index}]`);
			});
		}
		case 'json': {
			try {
				JSON.stringify(value);
			} catch {
				throw new ModelError(path, '应为可序列化的 JSON 值');
			}
			return value;
		}
		default:
			throw new ModelError(path, '未知字段类型');
	}
}

/**
 * 按形状归一化一个对象：已知字段校验并补默认值，未知字段原样保留。
 * @param {Record<string, object>} shape - 字段规格表。
 * @param {object} input - 输入对象。
 * @param {string} path - 错误路径前缀。
 * @returns {object} 归一化后的新对象。
 */
function normalizeShape(shape, input, path) {
	const out = { ...input };
	for (const [key, spec] of Object.entries(shape)) {
		out[key] = normalizeField(spec, input[key], path === '' ? key : `${path}.${key}`);
	}
	return out;
}

/**
 * 登记一种实体。
 * @param {string} kind - 实体种类（单数），工具与界面使用这个词。
 * @param {object} definition - 表名、id 前缀、字段规格与跨字段检查。
 */
function define(kind, definition) {
	RECORDS[kind] = { kind, ...definition };
}

const audit = {
	actor: f.enum(ACTORS, 'user'),
	sessionId: f.str(),
};

const article = {
	law: f.req(),
	article: f.str(),
	text: f.str(),
	version: f.str(),
	verified: f.bool(),
	verifiedAt: f.iso(),
	tool: f.str(),
};

const caseRef = {
	caseNumber: f.str(),
	court: f.str(),
	date: f.date(),
	gist: f.str(),
	verified: f.bool(),
};

define('matter', {
	table: 'matters',
	prefix: 'm',
	label: '项目',
	fields: {
		id: f.req(),
		code: f.str(),
		name: f.req(),
		type: f.enum(MATTER_TYPES, '诉讼'),
		cause: f.str(),
		stages: f.strarr(),
		stage: f.str(),
		status: f.enum(MATTER_STATUSES, '立项'),
		client: f.str(),
		opposing: f.str(),
		court: f.str(),
		caseNumber: f.str(),
		amount: f.num(),
		fee: f.num(),
		feeNote: f.str(),
		team: f.strarr(),
		priority: f.enum(PRIORITIES, '中'),
		risk: f.enum(PRIORITIES, '中'),
		confidentiality: f.enum(CONFIDENTIALITY, '内部'),
		conflict: f.obj({ status: f.enum(CONFLICT_STATUSES, '未检索'), date: f.date(), note: f.str() }),
		dir: f.str(),
		tags: f.strarr(),
		/** 项目需要的专业领域（用于人员匹配推荐）；留空时可从案由/标签推断，但推断结果需标注。 */
		requiredAreas: f.strarr(),
		summary: f.str(),
		nextAction: f.str(),
		openedAt: f.date(),
		closedAt: f.date(),
		custom: f.json({}),
		createdAt: f.iso(),
		updatedAt: f.iso(),
		...audit,
	},
	check(record) {
		if (record.stages.length === 0) record.stages = [...(STAGE_TEMPLATES[record.type] ?? STAGE_TEMPLATES['其他'])];
		if (record.stage === '') record.stage = record.stages[0];
		else if (!record.stages.includes(record.stage)) record.stages = [...record.stages, record.stage];
		if (record.requiredAreas.length > 0) {
			const invalid = record.requiredAreas.filter((area) => !PRACTICE_AREAS.includes(area));
			if (invalid.length > 0) throw new ModelError('matter.requiredAreas', `包含未知专业领域：${invalid.join('、')}；可选：${PRACTICE_AREAS.join(' / ')}`);
			record.requiredAreas = [...new Set(record.requiredAreas)];
		}
	},
});

define('party', {
	table: 'parties',
	prefix: 'p',
	label: '当事人',
	fields: {
		id: f.req(),
		matterId: f.req(),
		role: f.enum(PARTY_ROLES, '其他'),
		name: f.req(),
		kind: f.enum(PARTY_KINDS, '自然人'),
		idNumber: f.str(),
		contact: f.str(),
		address: f.str(),
		note: f.str(),
		createdAt: f.iso(),
		updatedAt: f.iso(),
		...audit,
	},
});

define('event', {
	table: 'events',
	prefix: 'e',
	label: '进展',
	fields: {
		id: f.req(),
		matterId: f.req(),
		date: f.date(),
		type: f.enum(EVENT_TYPES, '其他'),
		title: f.req(),
		detail: f.str(),
		docIds: f.strarr(),
		change: f.json(null),
		createdAt: f.iso(),
		...audit,
	},
});

define('task', {
	table: 'tasks',
	prefix: 't',
	label: '任务',
	fields: {
		id: f.req(),
		matterId: f.str(),
		title: f.req(),
		detail: f.str(),
		assignee: f.str(),
		due: f.date(),
		priority: f.enum(PRIORITIES, '中'),
		status: f.enum(TASK_STATUSES, '待办'),
		completedAt: f.iso(),
		createdAt: f.iso(),
		updatedAt: f.iso(),
		...audit,
	},
});

define('deadline', {
	table: 'deadlines',
	prefix: 'd',
	label: '期限',
	fields: {
		id: f.req(),
		matterId: f.str(),
		title: f.req(),
		kind: f.enum(DEADLINE_KINDS, '法定'),
		dueDate: f.date(),
		baseDate: f.date(),
		baseEvent: f.str(),
		days: f.int(),
		rule: f.enum(DEADLINE_RULES, '自然日'),
		computedBy: f.str(),
		verified: f.bool(),
		status: f.enum(DEADLINE_STATUSES, '待办'),
		completedAt: f.iso(),
		remindDays: f.numarr([7, 3, 1]),
		note: f.str(),
		docId: f.str(),
		createdAt: f.iso(),
		updatedAt: f.iso(),
		...audit,
	},
	check(record) {
		if (record.dueDate === '') throw new ModelError('deadline.dueDate', '期限必须有届满日');
	},
});

define('doc', {
	table: 'docs',
	prefix: 'f',
	label: '资料',
	fields: {
		id: f.req(),
		matterId: f.str(),
		category: f.enum(DOC_CATEGORIES, '其他'),
		title: f.req(),
		path: f.str(),
		version: f.str(),
		status: f.enum(DOC_STATUSES, '草稿'),
		confidentiality: f.enum(CONFIDENTIALITY, '内部'),
		summary: f.str(),
		tags: f.strarr(),
		pages: f.int(),
		size: f.int(),
		mtime: f.iso(),
		evidence: f.obj({
			no: f.str(),
			purpose: f.str(),
			source: f.str(),
			form: f.enum(EVIDENCE_FORMS, '复印件'),
			pages: f.str(),
			objection: f.str(),
			admitted: f.enum(EVIDENCE_ADMITTED, '未质证'),
		}),
		citations: f.obj({ verified: f.bool(), verifiedAt: f.iso(), tool: f.str(), count: f.int() }),
		linkedTaskIds: f.strarr(),
		createdAt: f.iso(),
		updatedAt: f.iso(),
		...audit,
	},
});

define('note', {
	table: 'notes',
	prefix: 'n',
	label: '笔记',
	fields: {
		id: f.req(),
		matterId: f.str(),
		kind: f.enum(NOTE_KINDS, '其他'),
		title: f.req(),
		content: f.str(),
		date: f.date(),
		createdAt: f.iso(),
		updatedAt: f.iso(),
		...audit,
	},
});

define('research', {
	table: 'research',
	prefix: 'r',
	label: '依据',
	fields: {
		id: f.req(),
		matterId: f.str(),
		question: f.req(),
		method: f.str(),
		sources: f.strarr(),
		findings: f.str(),
		articles: f.arr(article),
		cases: f.arr(caseRef),
		confidence: f.enum(CONFIDENCE, '中'),
		status: f.enum(RESEARCH_STATUSES, '待核验'),
		createdAt: f.iso(),
		updatedAt: f.iso(),
		...audit,
	},
});

define('time', {
	table: 'time_entries',
	prefix: 'h',
	label: '工时',
	fields: {
		id: f.req(),
		matterId: f.str(),
		date: f.date(),
		minutes: f.int(),
		activity: f.enum(TIME_ACTIVITIES, '其他'),
		description: f.str(),
		billable: f.bool(true),
		createdAt: f.iso(),
		...audit,
	},
	check(record) {
		if (record.minutes <= 0) throw new ModelError('time.minutes', '工时（分钟）必须大于 0');
	},
});

define('proposal', {
	table: 'proposals',
	prefix: 'q',
	label: '待确认事项',
	fields: {
		id: f.req(),
		matterId: f.str(),
		kind: f.enum(PROPOSAL_KINDS, '其他'),
		targetKind: f.str(),
		targetId: f.str(),
		/** 目标记录的人读名称（如待删除项目/成员名称），用于不可逆操作的输入确认。 */
		targetLabel: f.str(),
		payload: f.json(null),
		reason: f.str(),
		status: f.enum(PROPOSAL_STATUSES, '待确认'),
		decidedAt: f.iso(),
		decidedBy: f.str(),
		result: f.str(),
		createdAt: f.iso(),
		...audit,
	},
});

define('link', {
	table: 'links',
	prefix: 'l',
	label: '外部链接',
	fields: {
		id: f.req(),
		matterId: f.str(),
		kind: f.enum(LINK_KINDS, '其他'),
		title: f.req(),
		url: f.req(),
		note: f.str(),
		createdAt: f.iso(),
		...audit,
	},
	check(record) {
		if (!/^https?:\/\//i.test(record.url)) throw new ModelError('link.url', '链接应以 http:// 或 https:// 开头');
	},
});

const capability = {
	area: f.enum(PRACTICE_AREAS, '其他'),
	level: f.int(3, { min: 1, max: 5 }),
	years: f.num(0, { min: 0, max: 80 }),
	note: f.str(),
};

define('member', {
	table: 'members',
	prefix: 'u',
	label: '人员',
	fields: {
		id: f.req(),
		name: f.req(),
		role: f.enum(MEMBER_ROLES, '执业律师'),
		title: f.str(),
		department: f.str(),
		employeeNo: f.str(),
		status: f.enum(MEMBER_STATUSES, '在职'),
		practiceYears: f.num(0, { min: 0, max: 80 }),
		/** 可投入案件工作的时间占全职的百分比（0–100）。合伙人因管理/开拓可设低于 100。 */
		capacityPct: f.int(100, { min: 0, max: 100 }),
		joinedAt: f.date(),
		office: f.str(),
		contact: f.str(),
		email: f.str(),
		/** 指导律师 / 汇报对象（member.id）。 */
		supervisorId: f.str(),
		languages: f.strarr(),
		certificates: f.strarr(),
		/** 能力画像：专业领域 × 熟练度（1–5）× 本年数 × 依据说明。 */
		capabilities: f.arr(capability),
		strengths: f.str(),
		development: f.str(),
		preferences: f.str(),
		tags: f.strarr(),
		notes: f.str(),
		createdAt: f.iso(),
		updatedAt: f.iso(),
		...audit,
	},
	check(record) {
		record.name = record.name.trim();
		if (record.supervisorId !== '' && record.supervisorId === record.id) throw new ModelError('member.supervisorId', '不能把自己设为指导律师/汇报对象');
		// 同一领域只保留一条：重复时取较高等级；按等级降序排列，便于画像与匹配。
		const best = new Map();
		for (const item of record.capabilities) {
			const prev = best.get(item.area);
			if (prev === undefined || item.level > prev.level) best.set(item.area, item);
		}
		record.capabilities = [...best.values()].sort((a, b) => b.level - a.level || a.area.localeCompare(b.area));
	},
});

define('assignment', {
	table: 'assignments',
	prefix: 'a',
	label: '办案分工',
	fields: {
		id: f.req(),
		matterId: f.req(),
		memberId: f.req(),
		role: f.enum(ASSIGNMENT_ROLES, '协办律师'),
		/** 投入该项目的时间/精力占本人可投入案件工作的比例（1–100）。 */
		allocationPct: f.int(20, { min: 1, max: 100 }),
		status: f.enum(ASSIGNMENT_STATUSES, '在任'),
		assignedAt: f.date(),
		endAt: f.date(),
		note: f.str(),
		createdAt: f.iso(),
		updatedAt: f.iso(),
		...audit,
	},
	check(record) {
		if (record.status === '已结束') record.allocationPct = Math.min(record.allocationPct, 100);
	},
});

define('binding', {
	table: 'bindings',
	prefix: 'b',
	label: '会话绑定',
	fields: {
		id: f.req(),
		matterId: f.req(),
		boundAt: f.iso(),
		note: f.str(),
		...audit,
	},
});

/** 实体种类列表（稳定顺序）。 */
export const KINDS = Object.keys(RECORDS);

/** 引用某项目的实体种类（删除项目时级联清理）。 */
export const MATTER_CHILD_KINDS = ['party', 'event', 'task', 'deadline', 'doc', 'note', 'research', 'time', 'proposal', 'link', 'assignment'];

/** 可以通过 JSON 批量读写接口导入/导出的业务实体（不含系统生成的待确认事项与会话绑定）。 */
export const DATA_KINDS = ['matter', 'party', 'event', 'task', 'deadline', 'doc', 'note', 'research', 'time', 'link', 'member', 'assignment'];

/** 默认设置。 */
export const DEFAULT_SETTINGS = Object.freeze({
	network: '禁止',
	networkNote: '',
	writeScope: '案卷目录',
	remindDays: [7, 3, 1],
	defaultDir: '',
	pythonPath: '',
	cnLawSkillsDir: '',
	evidencePrefix: '证',
	matterCodePrefix: '',
	lastBackupAt: '',
});

const SETTINGS_FIELDS = {
	network: f.enum(NETWORK_POLICY, '禁止'),
	networkNote: f.str(),
	writeScope: f.enum(WRITE_SCOPE, '案卷目录'),
	remindDays: f.numarr([7, 3, 1]),
	defaultDir: f.str(),
	pythonPath: f.str(),
	cnLawSkillsDir: f.str(),
	evidencePrefix: f.str('证'),
	matterCodePrefix: f.str(),
	lastBackupAt: f.iso(),
};

/**
 * 校验一条实体记录。
 * @param {string} kind - 实体种类。
 * @param {unknown} input - 待校验对象。
 * @returns {object} 归一化后的记录（深拷贝，不修改入参）。
 * @throws {ModelError} 字段不合法。
 */
export function normalizeRecord(kind, input) {
	const definition = RECORDS[kind];
	if (definition === undefined) throw new ModelError('kind', `未知实体种类「${kind}」`);
	if (!isPlainObject(input)) throw new ModelError(kind, '应为对象');
	const record = normalizeShape(definition.fields, input, kind);
	definition.check?.(record);
	return record;
}

/**
 * 校验设置对象（允许只含部分字段的补丁）。
 * @param {unknown} input - 待校验对象。
 * @param {boolean} [partial] - 为真时只校验出现的字段。
 * @returns {object} 归一化后的设置。
 */
export function normalizeSettings(input, partial = false) {
	if (!isPlainObject(input)) throw new ModelError('settings', '应为对象');
	const out = partial ? {} : clone(DEFAULT_SETTINGS);
	for (const [key, spec] of Object.entries(SETTINGS_FIELDS)) {
		if (partial && !(key in input)) continue;
		out[key] = normalizeField(spec, input[key], `settings.${key}`);
	}
	return out;
}

/** 设置对象的存储域 schema（zod 兼容：`parse` / `safeParse`）。 */
export const settingsSchema = {
	parse: (value) => normalizeSettings(value),
	safeParse(value) {
		try {
			return { success: true, data: normalizeSettings(value) };
		} catch (error) {
			return { success: false, error };
		}
	},
};

/**
 * 生成一种实体的存储域 schema。
 * @param {string} kind - 实体种类。
 * @returns {{ parse: (value: unknown) => object, safeParse: (value: unknown) => object }} zod 兼容 schema。
 */
export function recordSchema(kind) {
	return {
		parse: (value) => normalizeRecord(kind, value),
		safeParse(value) {
			try {
				return { success: true, data: normalizeRecord(kind, value) };
			} catch (error) {
				return { success: false, error };
			}
		},
	};
}

/* ───────────────────────── 派生计算 ───────────────────────── */

/**
 * 本地日期（YYYY-MM-DD）。
 * @param {Date} [date] - 默认当前时间。
 * @returns {string} 本地日历日。
 */
export function localDate(date = new Date()) {
	const y = date.getFullYear();
	const m = String(date.getMonth() + 1).padStart(2, '0');
	const d = String(date.getDate()).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

/**
 * 两个日历日之间的整天数（`to - from`，按 UTC 日差计算，不受夏令时影响）。
 * @param {string} from - 起始日 YYYY-MM-DD。
 * @param {string} to - 结束日 YYYY-MM-DD。
 * @returns {number} 天数；`to` 早于 `from` 时为负。
 */
export function daysBetween(from, to) {
	return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/**
 * 期限的剩余天数与紧急度。
 * @param {object} deadline - 期限记录。
 * @param {string} [today] - 今天的日期。
 * @returns {{ daysLeft: number, urgency: 'overdue' | 'soon' | 'upcoming' | 'done' }} 剩余天数与紧急度。
 */
export function deadlineState(deadline, today = localDate()) {
	if (deadline.status !== '待办') return { daysLeft: daysBetween(today, deadline.dueDate), urgency: 'done' };
	const daysLeft = daysBetween(today, deadline.dueDate);
	return { daysLeft, urgency: daysLeft < 0 ? 'overdue' : daysLeft <= 3 ? 'soon' : 'upcoming' };
}

/**
 * 项目的任务进度。
 * @param {object[]} tasks - 该项目的任务。
 * @returns {{ total: number, done: number, open: number, ratio: number }} 进度。
 */
export function taskProgress(tasks) {
	const total = tasks.filter((task) => task.status !== '已取消').length;
	const done = tasks.filter((task) => task.status === '已完成').length;
	return { total, done, open: total - done, ratio: total === 0 ? 0 : done / total };
}

/**
 * 项目当前阶段在阶段序列中的位置。
 * @param {object} matter - 项目记录。
 * @returns {{ index: number, total: number }} 从 0 开始的序号与阶段总数。
 */
export function stagePosition(matter) {
	const index = matter.stages.indexOf(matter.stage);
	return { index: index < 0 ? 0 : index, total: matter.stages.length };
}

/**
 * 证件号脱敏：保留首尾各 2 位。
 * @param {string} value - 原始证件号。
 * @returns {string} 脱敏后的文本。
 */
export function maskIdNumber(value) {
	if (typeof value !== 'string' || value.length <= 6) return value;
	return `${value.slice(0, 2)}${'*'.repeat(Math.min(8, value.length - 4))}${value.slice(-2)}`;
}

/**
 * 判断一个项目是否处于在办生命周期。
 * @param {object} matter - 项目记录。
 * @returns {boolean} 是否在办。
 */
export function isActiveMatter(matter) {
	return ACTIVE_STATUSES.includes(matter.status);
}
