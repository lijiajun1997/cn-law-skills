#!/usr/bin/env node
/**
 * 合并后的集成自检 —— 工作台和技能/法条层现在在同一个包里，
 * 这里验证它们真的接上了：
 *
 *   ① 工作台 4 个技能的文案来自各自的 SKILL.md（不在 JS 里另抄一份）
 *   ② lookupArticle 走 Node 语料层：不依赖 Python 也能查
 *   ③ verifyCitations / runPractice 走共享 runner：能调起 Python 脚本
 *   ④ lawbench_verify 的 search 走 Node 语料层（与 law_search 同源）
 *
 * 不依赖 DSH 运行时：用最小的 ctx / service 替身。
 * 用法：node tools/tests/test_workbench.mjs
 */

import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { registerSkills, SKILLS_DIR } from "../../workbench/lib/skills.js";
import {
	detectAssetsDir,
	lookupArticle,
	runPractice,
	verifyCitations,
} from "../../workbench/lib/external.js";
import { registerTools as registerWorkbenchTools } from "../../workbench/lib/tools.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(dirname(HERE));

const failures = [];
function check(name, cond, detail = "") {
	if (cond) console.log(`  ✓ ${name}`);
	else {
		console.log(`  ✗ ${name}  ${detail}`);
		failures.push(name);
	}
}

const corpusReady = existsSync(join(ROOT, "assets", "cn-law-corpus", "data", "corpus.db"));

/* ── ① 工作台技能的元数据来自 SKILL.md ── */

console.log("① 工作台技能 provider 从 SKILL.md 读元数据");
let provider;
registerSkills({
	get: (key) => (key === "skills"
		? { registerProvider: (factory) => { provider = factory({ invalidate() {} }); } }
		: undefined),
});
check("已注册 provider", provider !== undefined && typeof provider.list === "function");
const listed = await provider.list({});
check("列出 4 个工作台技能", listed.length === 4, String(listed.length));
for (const skill of listed) {
	const raw = await readFile(join(SKILLS_DIR, skill.locator), "utf8");
	const fmDesc = /^description:\s*(.+)$/m.exec(raw)?.[1]?.trim();
	check(`${skill.name} 的 description 与 SKILL.md 一致`, skill.description === fmDesc, `${skill.description} ≠ ${fmDesc}`);
	check(`${skill.name} 带 whenToUse`, typeof skill.whenToUse === "string" && skill.whenToUse.length > 4);
}
{
	const got = await provider.get(listed[0], {});
	check("get() 返回正文且不含 frontmatter", typeof got?.content === "string" && !got.content.startsWith("---"));
}

/* ── ② lookupArticle 不依赖 Python ── */

console.log("\n② lookupArticle 走 Node 语料层");
{
	const dir = await detectAssetsDir({});
	check("包内 assets 可定位（无需设置）", typeof dir === "string" && dir.length > 0, String(dir));
}
if (corpusReady) {
	const r = await lookupArticle({}, "民法典", "585", "2026-12-27");
	check("查到 民法典 585", r.found === true, JSON.stringify(r.warnings));
	check("含有效性判定", r.validity?.status === "现行有效", r.validity?.status);
	check("tool 字段不再写 cnlaw.py", r.article?.tool?.includes("本地语料层"), String(r.article?.tool));
	check("简称也能查（民诉法）", (await lookupArticle({}, "民诉法", "第六十六条", "2026-12-27")).found === true);

	/* ── ④ lawbench_verify.search 走 Node ── */
	console.log("\n④ lawbench_verify.search（Node 语料层）");
	const tools = new Map();
	const fakeService = { getStore: async () => ({ settings: () => ({}) }) };
	registerWorkbenchTools({
		get: (key) => (key === "tools" ? { register: (def) => tools.set(def.name, def) } : undefined),
		logger: { warn() {}, info() {} },
	}, fakeService);
	const search = tools.get("lawbench_verify");
	check("lawbench_verify 已注册", search !== undefined);
	const res = await search.execute({ action: "search", query: "违约金 过分高于", limit: 3 }, { signal: undefined, agent: { id: "t" } });
	check("search 有命中", res.count > 0, String(res.count));
	check("结果形状一致", res.results.every((x) => x.law && x.article && typeof x.excerpt === "string"));
} else {
	console.log("  （语料库未建立，跳过 Node 查询相关测试）");
}

/* ── ③ 共享 runner 仍能调起 Python 脚本 ── */

console.log("\n③ 共享 runner（verifyCitations / runPractice）");
{
	const r = await verifyCitations({}, "根据《中华人民共和国民法典》第五百八十五条，约定的违约金过分高于造成的损失的，人民法院可以根据当事人的请求予以适当减少。", "2026-12-26");
	check("quote 核验返回结果", typeof r === "object" && r !== null && r.citations_found >= 1, JSON.stringify(r).slice(0, 120));
}
{
	const r = await runPractice({}, ["interest", "--principal", "100000", "--rate", "0.04", "--from", "2026-01-01", "--to", "2026-12-31"]);
	check("利息计算返回结果", typeof r === "object" && r !== null, JSON.stringify(r).slice(0, 120));
}

console.log();
if (failures.length > 0) {
	console.log(`FAIL：${failures.length} 项 —— ${failures.join("、")}`);
	process.exit(1);
}
console.log("PASS：工作台与技能/法条层集成自检通过");
