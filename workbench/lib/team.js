/**
 * 团队与分配（合伙人视角）的派生计算：纯函数，不读写存储。
 *
 * - 负荷：按「在任」分工的 allocationPct 之和，对比成员 capacityPct（可投入案件工作的产能）。
 * - 在手案件：状态为「在任」且所属项目处于进行中（立项/在办/暂停）的分工。
 * - 推荐人选：能力画像匹配 × 负荷余量 × 职级匹配的参考排序；不做自动分配，不下能力定论。
 */
import {
	ACTIVE_STATUSES, ASSIGNABLE_MEMBER_STATUSES, ASSIGNMENT_ROLES, CAPABILITY_LABELS, PRACTICE_AREAS,
	TASK_OPEN_STATUSES, WORKLOAD_LABELS, deadlineState, taskProgress,
} from './model.js';

/** 能力等级 → 匹配权重。 */
const LEVEL_WEIGHT = { 1: 0.2, 2: 0.4, 3: 0.65, 4: 0.85, 5: 1 };

/** 分工角色 ← 成员档案职级的匹配度（0–1）。 */
const ROLE_FIT = {
	牵头合伙人: { 合伙人: 1 },
	复核律师: { 合伙人: 1, 顾问: 0.9, 资深律师: 0.8 },
	主办律师: { 合伙人: 1, 资深律师: 1, 执业律师: 0.85, 顾问: 0.6 },
	协办律师: { 执业律师: 1, 资深律师: 0.85, 实习律师: 0.7, 合伙人: 0.6, 律师助理: 0.45 },
	律师助理: { 律师助理: 1, 实习律师: 0.95, 执业律师: 0.35 },
	专家顾问: { 顾问: 1, 合伙人: 0.7, 资深律师: 0.6 },
};

/** 案由/标签关键词 → 专业领域的推断表（仅用于未标注 requiredAreas 时的线索，不是定性）。 */
const AREA_KEYWORDS = [
	['劳动争议', ['劳动', '工资', '加班', '工伤', '竞业', '经济补偿', '辞退', '社保']],
	['婚姻家事', ['离婚', '继承', '抚养', '婚姻', '家事', '同居', '遗嘱']],
	['刑事辩护', ['刑事', '辩护', '取保', '缓刑', '量刑', '罪']],
	['行政争议', ['行政', '处罚', '复议', '征收', '拆迁', '许可']],
	['知识产权', ['专利', '商标', '著作权', '版权', '知识产权', '不正当竞争', '商业秘密']],
	['建设工程与房地产', ['建设工程', '施工', '房地产', '房屋', '物业', '工程款']],
	['金融与资本市场', ['金融', '证券', '上市', 'ipo', '融资', '基金', '期货', '银行', '债券']],
	['破产重整', ['破产', '重整', '清算']],
	['执行', ['执行', '查封', '冻结', '拍卖', '失信']],
	['税法', ['税法', '增值税', '所得税', '发票', '税务']],
	['数据合规与网络安全', ['数据合规', '个人信息', '隐私', '网络安全', '算法']],
	['涉外与跨境', ['涉外', '跨境', '国际贸易', '信用证', '海外', '域外', 'wto']],
	['公司商事与合同', ['公司', '股权', '并购', '投资', '章程', '股东', '董事', '买卖合同', '采购', '供货', '承揽', '租赁', '借款', '合同纠纷', '服务合同']],
	['仲裁', ['仲裁']],
	['民商事诉讼', ['诉讼', '侵权', '物权', '不当得利', '产品责任']],
];

/**
 * 判断成员是否有资格承接新分工。
 * @param {object} member - 成员记录。
 * @returns {boolean} 是否在册可分配。
 */
export function isAssignable(member) {
	return ASSIGNABLE_MEMBER_STATUSES.includes(member.status);
}

/**
 * 计算一名成员的负荷与在手案件。
 * @param {object} member - 成员记录。
 * @param {object[]} assignments - 全部分工。
 * @param {object[]} matters - 全部项目。
 * @returns {object} 负荷画像。
 */
export function workloadOf(member, assignments, matters) {
	const activeMatterIds = new Set(matters.filter((matter) => ACTIVE_STATUSES.includes(matter.status)).map((matter) => matter.id));
	const active = assignments.filter((item) => item.memberId === member.id && item.status === '在任' && activeMatterIds.has(item.matterId));
	const loadPct = active.reduce((sum, item) => sum + item.allocationPct, 0);
	const capacityPct = member.capacityPct;
	const assignable = isAssignable(member);
	const remainingPct = capacityPct - loadPct;
	let state;
	if (!assignable || capacityPct <= 0) state = 'unavailable';
	else if (loadPct > capacityPct) state = 'overloaded';
	else if (loadPct >= capacityPct * 0.85) state = 'tight';
	else if (loadPct < capacityPct * 0.4) state = 'light';
	else state = 'normal';
	const ratio = capacityPct > 0 ? loadPct / capacityPct : null;
	return {
		loadPct,
		capacityPct,
		remainingPct,
		ratio,
		state,
		label: WORKLOAD_LABELS[state],
		assignable,
		activeMatters: active.length,
	};
}

/**
 * 给成员记录附加负荷画像。
 * @param {object[]} members - 成员。
 * @param {object[]} assignments - 分工。
 * @param {object[]} matters - 项目。
 * @returns {object[]} 附有 workload 的成员副本。
 */
export function withWorkload(members, assignments, matters) {
	return members.map((member) => ({ ...member, workload: workloadOf(member, assignments, matters) }));
}

/**
 * 推断一个项目需要的专业领域。
 * @param {object} matter - 项目记录。
 * @returns {{ areas: string[], inferred: boolean, basis: string }} 领域与依据。
 */
export function inferRequiredAreas(matter) {
	const explicit = Array.isArray(matter.requiredAreas) ? matter.requiredAreas.filter((area) => PRACTICE_AREAS.includes(area)) : [];
	if (explicit.length > 0) return { areas: [...new Set(explicit)], inferred: false, basis: '项目档案标注的必需专业领域' };
	const areas = [];
	const add = (area) => { if (!areas.includes(area)) areas.push(area); };
	// 类型只能给出宽泛线索；具体领域优先由案由/标签关键词判断。
	if (matter.type === '仲裁') add('仲裁');
	else if (matter.type === '执行') add('执行');
	else if (matter.type === '常年法顾') add('常年法律顾问');
	const text = `${matter.cause ?? ''} ${(matter.tags ?? []).join(' ')} ${matter.name ?? ''}`.toLowerCase();
	for (const [area, keywords] of AREA_KEYWORDS) {
		if (keywords.some((word) => text.includes(word))) add(area);
	}
	if (areas.length === 0 && matter.type === '诉讼') add('民商事诉讼');
	return { areas, inferred: areas.length > 0, basis: areas.length > 0 ? '按案由、标签与项目类型关键词推断（非项目明确标注）' : '项目未标注专业领域，未能推断' };
}

/**
 * 能力画像与所需领域的匹配情况。
 * @param {object} member - 成员。
 * @param {string[]} areas - 所需领域。
 * @returns {{ fit: number, matched: object[], weak: object[], missing: string[] }} 匹配结果。
 */
export function capabilityMatch(member, areas) {
	const caps = new Map((member.capabilities ?? []).map((item) => [item.area, item]));
	const matched = [];
	const weak = [];
	const missing = [];
	for (const area of areas) {
		const cap = caps.get(area);
		if (cap === undefined) missing.push(area);
		else if (cap.level >= 3) matched.push({ area, level: cap.level, label: CAPABILITY_LABELS[cap.level] });
		else weak.push({ area, level: cap.level, label: CAPABILITY_LABELS[cap.level] });
	}
	let fit = 0.5;
	if (areas.length > 0) {
		fit = areas.reduce((sum, area) => sum + (caps.has(area) ? LEVEL_WEIGHT[caps.get(area).level] : 0), 0) / areas.length;
	}
	return { fit, matched, weak, missing };
}

/**
 * 分工角色与职级的匹配度。
 * @param {string} memberRole - 成员档案职级。
 * @param {string} assignmentRole - 分工角色。
 * @returns {number} 0–1。
 */
export function roleFit(memberRole, assignmentRole) {
	return ROLE_FIT[assignmentRole]?.[memberRole] ?? 0.2;
}

/**
 * 为项目推荐人选（只读建议；最终分配由合伙人决定）。
 * @param {object} input - 项目、成员、分工、项目集合与条件。
 * @returns {object} 推荐列表、被排除人员与说明。
 */
export function suggestStaffing({ matter, members, assignments, matters, assignmentRole = '主办律师', limit = 5 }) {
	if (!ASSIGNMENT_ROLES.includes(assignmentRole)) throw new Error(`未知分工角色：${assignmentRole}`);
	const need = inferRequiredAreas(matter);
	const candidates = [];
	const excluded = [];
	for (const member of members) {
		const load = workloadOf(member, assignments, matters);
		if (!load.assignable) { excluded.push({ memberId: member.id, name: member.name, reason: `当前状态：${member.status}` }); continue; }
		if (member.capacityPct <= 0) { excluded.push({ memberId: member.id, name: member.name, reason: '案件产能设为 0' }); continue; }
		if (assignments.some((item) => item.matterId === matter.id && item.memberId === member.id && item.status === '在任')) { excluded.push({ memberId: member.id, name: member.name, reason: '已在本项目在任' }); continue; }
		const cap = capabilityMatch(member, need.areas);
		const rfit = roleFit(member.role, assignmentRole);
		// 余量：剩余产能占本人产能的比例；超载为 0。
		const headroom = Math.max(0, Math.min(1, load.remainingPct / member.capacityPct));
		const total = need.areas.length > 0 ? 0.65 * cap.fit + 0.25 * headroom + 0.10 * rfit : 0.25 * headroom + 0.15 * rfit + 0.60 * 0.5;
		const score = Math.round(total * 100);
		const reasons = [];
		if (need.areas.length > 0) {
			if (cap.matched.length > 0) reasons.push(`能力匹配：${cap.matched.map((x) => `${x.area} ${x.label}（${x.level}/5）`).join('、')}`);
			if (cap.weak.length > 0) reasons.push(`经验较浅：${cap.weak.map((x) => `${x.area} ${x.label}（${x.level}/5）`).join('、')}`);
			if (cap.missing.length > 0) reasons.push(`画像未覆盖：${cap.missing.join('、')}`);
		} else {
			reasons.push('项目未标注或无法推断专业领域，能力匹配按中性计');
		}
		reasons.push(`当前负荷 ${load.loadPct}% / 产能 ${load.capacityPct}%（${load.label}，剩余 ${load.remainingPct}%）`);
		if (rfit >= 0.8) reasons.push(`职级匹配：${member.role} 适合 ${assignmentRole}`);
		const warnings = [];
		if (load.state === 'overloaded') warnings.push('已超载：再分配将超出其案件产能');
		else if (load.state === 'tight') warnings.push('负荷较满（≥85%），需确认能否承接');
		if (member.capabilities.length === 0) warnings.push('能力画像为空：评分未体现其真实专长，请先完善档案');
		if (cap.missing.length > 0) warnings.push(`缺少领域记录：${cap.missing.join('、')}`);
		if (rfit < 0.6) warnings.push(`职级与角色匹配度较低：档案职级为「${member.role}」，分工为「${assignmentRole}」`);
		if (need.inferred) warnings.push(`需求领域为推断结果：${need.basis}`);
		candidates.push({
			memberId: member.id, name: member.name, role: member.role, title: member.title, department: member.department,
			score, capabilityFit: Number(cap.fit.toFixed(3)), roleFit: rfit, headroom: Number(headroom.toFixed(3)), load,
			matched: cap.matched, weak: cap.weak, missing: cap.missing, reasons, warnings,
		});
	}
	candidates.sort((a, b) => b.score - a.score || b.load.remainingPct - a.load.remainingPct || a.name.localeCompare(b.name, 'zh-Hans-CN'));
	const top = candidates.slice(0, Math.min(Math.max(Number(limit) || 5, 1), 20));
	return {
		matterId: matter.id, matterName: matter.name, assignmentRole,
		requiredAreas: need.areas, areasInferred: need.inferred, areasBasis: need.basis,
		recommendations: top, excluded,
		disclaimer: '推荐仅基于工作台档案中的能力画像、职级与当前负荷做参考排序，不是对律师能力的定论，也不替代合伙人面试、带教观察与利益冲突核查；最终分配由合伙人决定。',
	};
}

/**
 * 团队总览（合伙人视角）。
 * @param {object} input - members/matters/assignments/tasks/deadlines/today。
 * @returns {object} 团队总览。
 */
export function buildTeamOverview({ members, matters, assignments, tasks = [], deadlines = [], today }) {
	const activeMatterIds = new Set(matters.filter((matter) => ACTIVE_STATUSES.includes(matter.status)).map((matter) => matter.id));
	const matterById = new Map(matters.map((matter) => [matter.id, matter]));
	const activeAssignments = assignments.filter((item) => item.status === '在任' && activeMatterIds.has(item.matterId));
	const enriched = members.map((member) => {
		const workload = workloadOf(member, assignments, matters);
		const own = activeAssignments.filter((item) => item.memberId === member.id);
		const activeWorks = own.map((item) => {
			const matter = matterById.get(item.matterId);
			return { assignmentId: item.id, matterId: item.matterId, matterName: matter?.name ?? item.matterId, matterCode: matter?.code ?? '', matterStatus: matter?.status ?? '', role: item.role, allocationPct: item.allocationPct, assignedAt: item.assignedAt, note: item.note };
		});
		const myMatterIds = new Set(own.map((item) => item.matterId));
		const openTasks = tasks.filter((task) => TASK_OPEN_STATUSES.includes(task.status) && (task.assignee === member.name || task.assigneeId === member.id));
		const due = deadlines.filter((item) => item.status === '待办' && myMatterIds.has(item.matterId)).map((item) => ({ id: item.id, matterId: item.matterId, title: item.title, dueDate: item.dueDate, ...deadlineState(item, today) })).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
		return {
			...member, workload, activeWorks,
			openTaskCount: openTasks.length,
			openTaskTitles: openTasks.slice(0, 5).map((task) => task.title),
			urgentDeadlineCount: due.filter((item) => item.urgency === 'overdue' || item.urgency === 'soon').length,
			nextDeadline: due[0] ?? null,
			capabilities: [...(member.capabilities ?? [])].map((cap) => ({ ...cap, label: CAPABILITY_LABELS[cap.level] ?? String(cap.level) })),
		};
	});
	const activeMatters = matters.filter((matter) => ACTIVE_STATUSES.includes(matter.status)).map((matter) => {
		const assigned = activeAssignments.filter((item) => item.matterId === matter.id).map((item) => {
			const member = members.find((entry) => entry.id === item.memberId);
			return { assignmentId: item.id, memberId: item.memberId, name: member?.name ?? item.memberId, memberRole: member?.role ?? '', role: item.role, allocationPct: item.allocationPct };
		});
		const need = inferRequiredAreas(matter);
		const progress = taskProgress(tasks.filter((task) => task.matterId === matter.id));
		return {
			matterId: matter.id, code: matter.code, name: matter.name, type: matter.type, status: matter.status, priority: matter.priority, stage: matter.stage,
			client: matter.client, requiredAreas: need.areas, areasInferred: need.inferred, assigned, progress,
			hasLead: assigned.some((item) => item.role === '牵头合伙人' || item.role === '主办律师'),
		};
	});
	const unassigned = activeMatters.filter((matter) => matter.assigned.length === 0);
	const withoutLead = activeMatters.filter((matter) => matter.assigned.length > 0 && !matter.hasLead);
	const onRoster = enriched.filter((member) => member.status !== '已离职');
	return {
		today,
		counts: {
			total: onRoster.length,
			assignable: enriched.filter((member) => member.workload.assignable).length,
			available: enriched.filter((member) => member.workload.state === 'light' || member.workload.state === 'normal').length,
			tight: enriched.filter((member) => member.workload.state === 'tight').length,
			overloaded: enriched.filter((member) => member.workload.state === 'overloaded').length,
			onLeave: enriched.filter((member) => member.workload.state === 'unavailable' && member.status !== '已离职').length,
			activeMatters: activeMatters.length,
			unassignedMatters: unassigned.length,
			withoutLead: withoutLead.length,
		},
		members: enriched,
		activeMatters,
		unassignedMatters: unassigned,
		withoutLeadMatters: withoutLead,
	};
}
