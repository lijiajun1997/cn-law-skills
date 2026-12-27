#!/usr/bin/env node
/**
 * lib/corpus.js 的自检 —— 并核对 Node 实现与 Python 脚本的结果是否一致。
 *
 * 两边各跑一遍同样的查询，逐字段比对。目的是保证「工具走 Node」不会
 * 悄悄改变 Agent 拿到的答案 —— 法条原文差一个字都可能变成错误引用。
 *
 * 用法：node tools/tests/test_corpus.mjs
 * 退出码 0 = 通过。
 */

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
	articleHistory,
	corpusStats,
	getArticle,
	isValidAt,
	openCorpus,
	parseArticleFull,
	resolveDoc,
	searchArticles,
	sourceRegistry,
} from "../../lib/corpus.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(dirname(HERE));
const ASSETS = join(ROOT, "assets");
const CNLAW = join(ASSETS, "cn-law-corpus", "scripts", "cnlaw.py");
const DB = join(ASSETS, "cn-law-corpus", "data", "corpus.db");

const failures = [];

function check(name, cond, detail = "") {
	if (cond) {
		console.log(`  ✓ ${name}`);
	} else {
		console.log(`  ✗ ${name}  ${detail}`);
		failures.push(name);
	}
}

/** 找 Python 解释器。 */
function findPython() {
	if (process.env.CN_LAW_PYTHON) return process.env.CN_LAW_PYTHON;
	const runtimeRoot = join(homedir(), ".dsh", "dsh-runtimes");
	try {
		for (const d of readdirSync(runtimeRoot, { withFileTypes: true })) {
			if (!d.isDirectory()) continue;
			const exe = join(runtimeRoot, d.name, "dependencies", "python",
				process.platform === "win32" ? "python.exe" : "bin/python");
			if (existsSync(exe)) return exe;
		}
	} catch { /* 忽略 */ }
	return process.platform === "win32" ? "python" : "python3";
}

/** 跑 Python 脚本拿 JSON。 */
function py(args) {
	const out = execFileSync(findPython(), [CNLAW, "--json", "--db", DB, ...args], {
		encoding: "utf8",
		env: { ...process.env, PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" },
		maxBuffer: 32 * 1024 * 1024,
	});
	return JSON.parse(out);
}

console.log("① 条号解析");
for (const [input, expect] of [
	["585", 585], ["第585条", 585], ["第五百八十五条", 585],
	["第二十三条之一", 23], ["第23条之一", 23], ["一百二十三条", 123],
	["第三百四十五条", 345], ["第十条", 10], ["一千零一条", 1001],
]) {
	const got = parseArticleFull(input);
	const wantSub = input.includes("之一") ? 1 : null;
	check(`${input} → 第${expect}条${wantSub ? "之1" : ""}`,
		got.art_no === expect && got.art_no_sub === wantSub,
		`实得 ${got.art_no}/${got.art_no_sub}`);
}
check("无法解析时 art_no = -1", parseArticleFull("前言").art_no === -1);

if (!existsSync(DB)) {
	console.log("\n语料库未建立，跳过比对（先跑 cnlaw.py seed）");
	process.exit(failures.length > 0 ? 1 : 0);
}

const db = openCorpus(DB);

console.log("\n② 语料统计");
const stats = corpusStats(db);
check("文档数 > 2000", stats.docs > 2000, String(stats.docs));
check("条文数 > 70000", stats.articles > 70000, String(stats.articles));
check("按状态分组", Object.keys(stats.by_status).length > 0);
const pyStats = py(["stats"]);
check("与 Python stats 文档数一致", pyStats.docs === stats.docs,
	`${pyStats.docs} vs ${stats.docs}`);
check("与 Python stats 条文数一致", pyStats.articles === stats.articles,
	`${pyStats.articles} vs ${stats.articles}`);

console.log("\n③ 检索 —— 与 Python 结果逐条比对");
for (const q of ["违约金", "定金", "离婚冷静期", "个人信息保护"]) {
	const mine = searchArticles(db, q, { limit: 5 });
	const theirs = py(["search", q, "--limit", "5"]);
	check(`「${q}」命中数一致（${mine.length}）`,
		mine.length === theirs.length,
		`Node ${mine.length} vs Python ${theirs.length}`);
	if (mine.length > 0 && theirs.length > 0) {
		check(`「${q}」首条法规名一致`,
			mine[0].title === theirs[0].title,
			`${mine[0].title} vs ${theirs[0].title}`);
		check(`「${q}」首条条号一致`,
			mine[0].art_label === theirs[0].art_label,
			`${mine[0].art_label} vs ${theirs[0].art_label}`);
		check(`「${q}」首条原文一致`,
			(mine[0].text ?? "") === (theirs[0].text ?? ""),
			"原文不同");
	}
}

console.log("\n④ 宽松检索（3 字滑窗）");
const relaxed = searchArticles(db, "定金不得超过主合同标的额的百分之二十", { limit: 5 });
check("口语化查询有命中", relaxed.length > 0, String(relaxed.length));
check("标注了匹配度", relaxed.length > 0 && relaxed[0].match_ratio !== null);
check("匹配度在合理区间",
	relaxed.length === 0 || (relaxed[0].match_ratio > 0.19 && relaxed[0].match_ratio <= 1),
	String(relaxed[0]?.match_ratio));

console.log("\n⑤ 精确取条 —— 与 Python 结果比对");
for (const [doc, art] of [["民法典", "585"], ["劳动合同法", "第30条"],
	["民事诉讼法", "第六十六条"]]) {
	const mine = getArticle(db, doc, art);
	const theirs = py(["get", doc, art]);
	check(`${doc} ${art} 命中数一致（${mine.length}）`,
		mine.length === theirs.length,
		`Node ${mine.length} vs Python ${theirs.length}`);
	if (mine.length > 0 && theirs.length > 0) {
		check(`${doc} ${art} 原文一致`,
			(mine[0].text ?? "") === (theirs[0].text ?? ""), "原文不同");
		check(`${doc} ${art} 法规名一致`,
			mine[0].title === theirs[0].title,
			`${mine[0].title} vs ${theirs[0].title}`);
	}
}

console.log("\n⑥ 现行有效性");
for (const [doc, art, date] of [["民法典", "585", "2026-12-26"],
	["合同法", "第32条", "2026-12-26"]]) {
	const mine = isValidAt(db, doc, art, date);
	const theirs = py(["valid", doc, art, "--date", date]);
	check(`${doc} ${art} 状态一致（${mine.status}）`,
		mine.status === theirs.status,
		`Node ${mine.status} vs Python ${theirs.status}`);
}

console.log("\n⑦ 法规名解析");
for (const name of ["民法典", "中华人民共和国劳动合同法", "民诉法"]) {
	const mine = resolveDoc(db, name);
	check(`「${name}」解析到法规`, mine.length > 0, String(mine.length));
}
const resolved = resolveDoc(db, "民法典");
check("民法典解析到正确法规",
	resolved.length > 0 && resolved[0].title.includes("民法典"),
	resolved[0]?.title);

console.log("\n⑧ 版本链");
const hist = articleHistory(db, "民法典", "585");
check("版本链查询可用", Array.isArray(hist));

console.log("\n⑨ 数据源注册表");
const srcs = sourceRegistry(db);
check("数据源条目 > 0", srcs.length > 0, String(srcs.length));
check("含 robots 策略标注", srcs.some((s) => s.robots_policy));

console.log();
if (failures.length > 0) {
	console.log(`FAIL：${failures.length} 项 —— ${failures.join("、")}`);
	process.exit(1);
}
console.log("PASS：corpus 层自检通过（Node 与 Python 结果一致）");
