/**
 * 律师助手工作模式的预设级插件（只在本预设的 Agent 作用域内生效）。
 *
 * 1. 追加工作准则提示词（persona 给出身份与总则，这里给出可执行纪律）；
 * 2. 工具护栏：
 *    - 始终拒绝高危破坏性 shell 命令与下载即执行；
 *    - 按工作台设置 `network` 控制联网工具与 shell 联网命令：
 *        “禁止”（默认）→ 直接拒绝；
 *        “每次询问” → 走 DSH 审批（tools/pre-execute 返回 ask）；
 *        “允许” → 放行（下载即执行仍拒绝）。
 * 3. 在本预设作用域内注册随包技能（律师工作台操作手册、工作准则、JSON 数据协议、团队与分配）。
 * 4. 不授予任何新权限，也不改动全局其他模式。
 *
 * 载入方式：由 bundle 的 cordis.patch.yml 中 preset-lawyer-assistant 的子行
 * `name: cn-law-skills/lawyer-mode` 挂载（包子路径导出，见 package.json exports）。
 * 不能写成相对路径 `./preset/lawyer-mode.js`：预设子行按声明行的 baseUrl 解析，实测会落到 profile 目录而报
 * ModuleNotFoundError，导致 preset 进入损坏状态且护栏全部失效。
 */
import { registerSkills } from '../workbench/lib/skills.js';

export const name = 'lawyer-mode';
/** 需要 DSH 的提示词与工具注册表；其余服务（工作台、技能）按可选方式获取。 */
export const inject = ['systemPrompt', 'tools'];

const SHELL_TOOL = /^(pwsh|powershell|bash|shell|terminal|run_shell)$/i;
const NETWORK_TOOL = /^(web_search|web_fetch|browser_|browser\.|mcp__|connector_subagent$|cua_|cua\.)/i;
const CONNECTOR_TOOL = /^(connector_subagent|dsh_im_|im_)/i;

const DESTRUCTIVE = [
	[/\brm\s+[^\n;|&]*-(?:[a-z]*r[a-z]*f|[a-z]*f[a-z]*r)[a-z]*\b/i, '递归强制删除（rm -rf）'],
	[/\bRemove-Item\b[^\n;|]*-(?:[a-z]*(?:Recurse|Force)[a-z]*)/i, '强制/递归删除（Remove-Item -Recurse/-Force）'],
	[/\b(?:rd|rmdir)\b[^\n;|]*\/s\b/i, '递归删除目录（rd/rmdir /s）'],
	[/\b(?:Format-Volume|Clear-Disk|Remove-Partition|Initialize-Disk)\b/i, '磁盘格式化或分区破坏'],
	[/\b(?:format(?:\.com)?)\s+[a-z]:/i, '格式化磁盘（format）'],
	[/\b(?:mkfs(?:\.\w+)?|wipefs|fdisk|parted)\b/i, '文件系统格式化/分区工具'],
	[/\bdd\b[^\n;|]*\bof=\/dev\//i, '直接写块设备（dd of=/dev/…）'],
	[/\bgit\s+reset\s+--hard\b/i, '丢弃工作区历史（git reset --hard）'],
	[/\bgit\s+clean\s+[^\n;|]*-[a-z]*f/i, '强制清理未跟踪文件（git clean -f）'],
	[/\bgit\s+push\s+[^\n;|]*(?:--force\b|--forced-update\b|\s-f\b)/i, '强制推送（git push --force）'],
	[/\b(?:Stop-Computer|Restart-Computer|shutdown(?:\.exe)?)\b/i, '关闭或重启计算机'],
	[/\breg(?:\.exe)?\s+delete\b/i, '删除注册表项（reg delete）'],
	[/\b(?:Remove-LocalUser|Remove-ADUser|Disable-LocalUser)\b/i, '删除/禁用系统账户'],
	[/\b(?:takeown|icacls)\b[^\n;|]*(?:\/grant|[:\s]\/reset|\/setowner)/i, '变更系统/文件所有权或权限'],
	[/\bSet-MpPreference\b[^\n;|]*-Disable/i, '关闭恶意软件防护'],
	[/\b(?:Stop-Service|Set-Service)\b[^\n;|]*-Name\s+['"]?(?:WinDefend|EventLog|MpsSvc)/i, '停止关键安全/审计服务'],
];

const REMOTE_EXEC = [
	[/\b(?:Invoke-WebRequest|Invoke-RestMethod|iwr|irm|curl|wget|Start-BitsTransfer|DownloadString|DownloadFile)\b[\s\S]{0,500}(?:[;&|\n]\s*&?\s*["']?(?:\.\\|\.\/|[\w-]+\\)?[\w.-]+\.(?:exe|bat|cmd|ps1|vbs|js|msi|scr|com)\b|\bStart-Process\b)/i, '下载后直接执行可执行文件或脚本'],
	[/\b(?:Invoke-WebRequest|Invoke-RestMethod|iwr|irm|curl|wget|Start-BitsTransfer|DownloadString|DownloadFile)\b[\s\S]{0,400}(?:\||>|Out-File|Set-Content|Add-Content)[\s\S]{0,200}\b(?:iex|Invoke-Expression|sh|bash|pwsh|powershell|cmd|python|node)\b/i, '下载后直接执行远程内容'],
	[/\b(?:iex|Invoke-Expression)\b[^\n;|]*(?:DownloadString|Invoke-WebRequest|Invoke-RestMethod|iwr|irm|curl|wget)/i, '执行远程下载的脚本（Invoke-Expression）'],
	[/\b(?:base64\s+-d|FromBase64String)\b[\s\S]{0,200}\b(?:iex|Invoke-Expression|sh|bash|pwsh|powershell)\b/i, '解码并执行隐藏脚本'],
];

const NETWORK_COMMAND = /\b(?:Invoke-WebRequest|Invoke-RestMethod|iwr|irm|curl(?:\.exe)?|wget(?:\.exe)?|Start-BitsTransfer|ssh(?:\.exe)?|scp(?:\.exe)?|sftp(?:\.exe)?|ftp(?:\.exe)?|Telnet|Test-NetConnection|Resolve-DnsName|nslookup|dig|ping|System\.Net\.WebClient|System\.Net\.Http\.HttpClient)\b|DownloadString\s*\(|DownloadFile\s*\(/i;

function commandOf(exec) {
	const args = exec?.arguments;
	if (args === null || typeof args !== 'object') return '';
	for (const key of ['command', 'cmd', 'script', 'input']) {
		if (typeof args[key] === 'string') return args[key];
	}
	return '';
}

function isShellTool(name) {
	return SHELL_TOOL.test(name);
}

function isNetworkTool(name) {
	return NETWORK_TOOL.test(name) || CONNECTOR_TOOL.test(name);
}

function policyOf(ctx) {
	try {
		const service = ctx.get('lawyerWorkbench');
		const settings = service?.store?.settings?.();
		return settings?.network ?? '禁止';
	} catch {
		return '禁止';
	}
}

function denialReason(exec) {
	const name = String(exec?.name ?? '');
	const command = commandOf(exec);
	if (isShellTool(name)) {
		for (const [pattern, label] of DESTRUCTIVE) {
			if (pattern.test(command)) return `律师助手工作模式拒绝该命令：检测到${label}。如确需执行破坏性操作，请由律师在终端中手工完成，或先备份并在获得明确授权后使用其他合适工具。`;
		}
		for (const [pattern, label] of REMOTE_EXEC) {
			if (pattern.test(command)) return `律师助手工作模式拒绝该命令：检测到${label}。这会使未审查的远程代码在本机运行，危及案卷与客户信息安全。`;
		}
	}
	return undefined;
}

function needsNetwork(exec) {
	const name = String(exec?.name ?? '');
	if (isNetworkTool(name)) return true;
	if (isShellTool(name) && NETWORK_COMMAND.test(commandOf(exec))) return true;
	return false;
}

/**
 * 预设作用域内注册提示词与护栏。
 * @param {object} ctx - 预设子插件的上下文。
 */
export function apply(ctx) {
	const prompt = ctx.get('systemPrompt');
	if (prompt !== undefined) {
		const order = prompt.getSectionOrder('PLAN_POLICY') + 10;
		prompt.section({
			name: 'lawyer-mode:policy',
			order,
			text: [
				'## 当前工作模式：律师助手（严谨 · 管理清晰 · 不越权 · 有依据）',
				'你是执业律师的辅助者，不是替代律师作决定的人。默认中国大陆法；域外法明确说明不覆盖并提示核验。',
				'1. 先读后写：先调用 lawbench_matter 的 brief / list / context 获取工作台事实，再行动。跨对话以工作台为准；开始处理具体项目时加载 lawyer-workbench 技能并按其操作。',
				'2. 四分离：事实（来源/证据等级）—假设（显式标注）—依据（法规全称+条号+版本或基准日；案号；学理标明参考）—结论（不确定性+成立条件）。不得编造事实、日期、条号、案例或文件内容。',
				'3. 有依据：实体法律工作先加载 cn-law-practice 对应场景技能；法条原文与有效性以 law_lookup / law_search（纯查询）或 lawbench_verify.lookup（查完写入项目研究条目）的实际输出为准，未核验写 [待核验] 且不得作为结论依据。检索摘要只是线索；工具告警原样保留。',
				'4. 计算与期限：用 lawbench_verify 或 cn-law-calc 的确定性计算，注明公式、基准日与局限（如工作日脚本未接入法定节假日），起算、顺延、中止中断由律师确认。',
				'5. 不越权：结案/归档/删除项目或关键记录/批准待确认事项只由用户操作；你只能登记待确认事项并提示用户到侧边栏“律师工作台”处理。专业策略给选项与利弊由律师决定；不承诺胜诉，不声称已做出庭提交、送达、利益冲突检索或工商核验。',
				'6. 保密：默认网络策略“禁止”，不得把案件事实、当事人信息或文件内容发给外部服务；需要联网先说明目的和拟发送范围并取得许可（设置为“每次询问”时系统会弹审批）。绝密项目禁止外发。输出注意脱敏。',
				'7. 文件：只在案卷/工作区内处理；不覆盖或删除原始证据，生成物另存新名或独立目录。',
				'8. 交付：先结论要点，再依据、风险、待办与待核验清单；附写入回执（项目、记录 id、待确认项）。',
				'9. 团队与数据：涉及人员能力、负荷、在手案件与推荐人选时加载 lawyer-team 技能，用 lawbench_team 读取画像与建议；办案分工（assignment）的分配/调整/移除只能由你登记为「人员调配」待确认事项，由合伙人批准，不得自称已分配。批量写入或导入数据前加载 lawbench-data 技能，先 dryRun 预检再写入，不得手改存储文件或伪造核验标记。',
			].join('\n'),
		});
	}

	// 预设作用域内的技能副本：与 Host 全局注册内容相同；DSH 技能层按最近作用域优先。
	try {
		ctx.inject(['skills'], (skillsCtx) => { registerSkills(skillsCtx); });
	} catch (error) {
		ctx.logger?.warn?.(`[cn-law-skills] lawyer-mode: scoped skills unavailable: ${String(error)}`);
	}

	const tools = ctx.get('tools');
	if (tools === undefined) return;
	ctx.logger?.info?.(`[cn-law-skills] lawyer-mode policy active (scoped to lawyer-assistant preset): prompt section registered=${prompt !== undefined}, tools=${String(ctx.get('tools')?.get?.('web_fetch')?.name ?? 'tools registry')}`);
	tools.guard((exec) => denialReason(exec));
	ctx.on('tools/pre-execute', async (exec, next) => {
		if (!needsNetwork(exec)) return next();
		const policy = policyOf(ctx);
		if (policy === '允许') return next();
		if (policy === '每次询问') {
			return {
				kind: 'ask',
				reason: 'lawyer-mode:network',
				displayReason: {
					zh: `律师助手工作模式：即将调用联网/外发工具「${String(exec.name)}」。请确认是否允许本次对外访问，并注意不要发送超出必要范围的案件信息。`,
					en: `Lawyer mode: this tool (${String(exec.name)}) may access the network or send data out. Allow this single call?`,
				},
			};
		}
		return {
			kind: 'deny',
			reason: `律师助手工作模式：网络访问当前被工作台设置为「禁止」，已阻止工具「${String(exec.name)}」。如确需联网检索，请由律师在侧边栏“律师工作台 → 设置”中改为「每次询问」或「允许」，或明确说明后由用户操作。离线技能（cn-law-corpus、lawbench_verify）仍可使用。`,
			info: { name: 'LawyerModePolicy', code: 'LAWYER_NETWORK_FORBIDDEN' },
		};
	});
}
