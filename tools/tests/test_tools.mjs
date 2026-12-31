#!/usr/bin/env node
/**
 * lib/tools.js 的自检 —— 直接调用每个工具的 execute()，验证返回结构。
 *
 * 不依赖 DSH 运行时：用一个最小的 ctx 替身接住 tools.register()，
 * 再逐个调用 execute()。这样 CI 里也能跑。
 *
 * 用法：node tools/tests/test_tools.mjs
 * 退出码 0 = 通过。
 */

import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { registerTools } from "../../lib/tools.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(dirname(HERE));

const failures = [];

function check(name, cond, detail = "") {
	if (cond) {
		console.log(`  ✓ ${name}`);
	} else {
		console.log(`  ✗ ${name}  ${detail}`);
		failures.push(name);
	}
}

/** 接住注册的工具。 */
const registered = new Map();
const ctx = {
	get: (key) => (key === "tools"
		? {
			register: (def) => registered.set(def.name, def),
		}
		: undefined),
	logger: { warn: () => {}, info: () => {}, error: () => {} },
};

registerTools(ctx);

console.log("① 工具注册");
const expected = ["law_search", "law_outline", "law_lookup", "law_verify", "law_calc",
	"law_status", "law_option_check", "law_review", "law_evidence"];
for (const name of expected) {
	check(`已注册 ${name}`, registered.has(name));
}
check(`共注册 ${registered.size} 个工具`, registered.size === expected.length,
	String(registered.size));

for (const [name, def] of registered) {
	check(`${name} 有参数 schema`, def.parameters?.type === "object");
	check(`${name} 有描述`, typeof def.description === "string" && def.description.length > 20);
}

if (!existsSync(join(ROOT, "assets", "cn-law-corpus", "data", "corpus.db"))) {
	console.log("\n语料库未建立，跳过功能测试（先跑 cnlaw.py seed）");
	process.exit(failures.length > 0 ? 1 : 0);
}

const exec = { signal: undefined, agent: { id: "test" } };

console.log("\n② law_search");
{
	const r = await registered.get("law_search").execute(
		{ query: "违约金 过分高于", limit: 5 }, exec,
	);
	check("返回结果数组", Array.isArray(r.results));
	check("有命中", r.count > 0, String(r.count));
	check("每条含法规名与原文",
		r.results.every((x) => x.law && x.article && typeof x.text === "string"));
	check("含效力状态", r.results.every((x) => typeof x.status === "string"));
}

console.log("\n③ law_lookup");
{
	const r = await registered.get("law_lookup").execute(
		{ doc: "民法典", article: "585" }, exec,
	);
	check("找到了条文", r.found === true);
	check("含原文", typeof r.text === "string" && r.text.length > 20);
	check("含有效性判定", r.validity?.status === "现行有效", r.validity?.status);
	check("含来源链接", typeof r.sourceUrl === "string" && r.sourceUrl.length > 0);
}
{
	const r = await registered.get("law_lookup").execute(
		{ doc: "民诉法", article: "第六十六条" }, exec,
	);
	check("简称「民诉法」能查到", r.found === true, r.note ?? "");
}
{
	const r = await registered.get("law_lookup").execute(
		{ doc: "不存在的一部法", article: "1" }, exec,
	);
	check("查不到时 found=false 而非报错", r.found === false);
	check("查不到时给出警示", typeof r.caveat === "string" && r.caveat.length > 0);
}
{
	// 基准日要一路传到有效性判定：民法典 2021-01-01 才生效，2019 年应判「尚未生效」
	const r = await registered.get("law_lookup").execute(
		{ doc: "民法典", article: "585", asOf: "2019-01-01" }, exec,
	);
	check("asOf 透传到有效性判定", r.validity?.status === "尚未生效", r.validity?.status);
	check("结果带回请求的基准日", r.asOf === "2019-01-01", String(r.asOf));
}
{
	const r = await registered.get("law_lookup").execute(
		{ doc: "民法典", article: "585" }, exec,
	);
	const d = new Date();
	const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
	check("默认基准日是本地日期", r.asOf === today, `${r.asOf} vs ${today}`);
}

console.log("\n④ law_verify");
{
	const r = await registered.get("law_verify").execute({
		text: "根据《中华人民共和国民法典》第五百八十五条，约定违约金的，"
			+ "不得超过主合同标的额的百分之三十。另见《中华人民共和国民法典》第九百九十九条。",
		asOf: "2026-12-26",
	}, exec);
	check("识别出引用", r.citations_found > 0, String(r.citations_found));
	check("返回缺陷统计", typeof r.defects === "number");
}

console.log("\n⑤ law_calc");
{
	const r = await registered.get("law_calc").execute({
		action: "deadline", baseDate: "2026-01-01", days: 15, rule: "工作日",
	}, exec);
	check("算出届满日", typeof r.deadline === "string" && r.deadline.length === 10,
		r.deadline);
	check("带口径说明", typeof r.caveat === "string" && r.caveat.length > 0);
}
{
	const r = await registered.get("law_calc").execute({
		action: "interest", principal: 100000, rate: 0.04,
		from: "2026-01-01", to: "2026-12-31",
	}, exec);
	check("算出利息", typeof r.simple_interest === "number" && r.simple_interest > 0,
		String(r.simple_interest));
}
{
	let threw = false;
	try {
		await registered.get("law_calc").execute({ action: "interest", principal: -1, rate: 0.04, from: "2026-01-01", to: "2026-12-31" }, exec);
	} catch { threw = true; }
	check("负本金被拒绝", threw);
}
{
	// days 缺失时必须报错 —— 不能悄悄按某个默认天数算
	let threw = false;
	try {
		await registered.get("law_calc").execute({ action: "deadline", baseDate: "2026-01-01" }, exec);
	} catch { threw = true; }
	check("deadline 缺 days 被拒绝", threw);
}

console.log("\n⑥ law_status");
{
	const r = await registered.get("law_status").execute({ action: "stats" }, exec);
	check("统计出法规数", r.docs > 2000, String(r.docs));
	check("统计出条文数", r.articles > 70000, String(r.articles));
}
{
	const r = await registered.get("law_status").execute({ action: "resolve", doc: "民法典" }, exec);
	check("解析出确切法规名", r.count > 0 && r.matches[0].title.includes("民法典"),
		JSON.stringify(r.matches?.[0]));
}

console.log("\n⑦ law_review");
{
	const r = await registered.get("law_review").execute({
		text: "根据《中华人民共和国民法典》第五百八十五条，违约金不得超过百分之三十。"
			+ "\n\n结论：本案必然胜诉。\n\n（仅适用于中国大陆法）",
	}, exec);
	check("返回问题清单", Array.isArray(r.findings));
	check("分级计数", typeof r.p0 === "number" && typeof r.p1 === "number");
	check("识别出缺来源标注",
		r.findings.some((i) => i.type === "UNCITED_STATEMENT"),
		JSON.stringify(r.findings?.map((i) => i.type)));
	check("识别出缺免责声明",
		r.findings.some((i) => i.type === "MISSING_DISCLAIMER"));
}
{
	let threw = false;
	try {
		await registered.get("law_review").execute({}, exec);
	} catch { threw = true; }
	check("缺参数时明确报错", threw);
}

console.log("\n⑧ law_evidence（参数校验）");
{
	let threw = false;
	try {
		await registered.get("law_evidence").execute({ action: "inventory" }, exec);
	} catch { threw = true; }
	check("缺参数时明确报错", threw);
}

console.log();
if (failures.length > 0) {
	console.log(`FAIL：${failures.length} 项 —— ${failures.join("、")}`);
	process.exit(1);
}
console.log("PASS：工具层自检通过");
