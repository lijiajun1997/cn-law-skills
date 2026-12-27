#!/usr/bin/env node
/**
 * verify-bundle.mjs —— 发布前自检。
 *
 * 检查项：
 *   1. package.json 字段（name / version / exports / files / dsh.bundle.patch）
 *   2. cordis.patch.yml 指向的行 id 与包名一致
 *   3. locale/*.json 的 meta.title / meta.description 非空且各语言不同
 *   4. meta.detail 指向的文件存在且在 1 MiB 以内
 *   5. icon.svg 存在、是可解码的 SVG、≤ 256 KiB
 *   6. assets/registry.json 里的每个技能都存在、frontmatter 有 name 与 description
 *   7. assets/registry.json 里没有指向包外的路径
 *   8. files 字段覆盖了实际存在的运行时文件（lib / workbench / preset / 工作台技能）
 *   9. workbench/client.js 的模块加载器 id 等于包名（否则侧边栏面板不会出现）
 *  10. 工作台 4 个技能的 frontmatter 齐全
 *
 * 用法：node tools/verify-bundle.mjs
 * 退出码 0 = 通过。
 */

import { readFile, stat } from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("../", import.meta.url)));
const problems = [];
const notes = [];

function fail(message) {
	problems.push(message);
}

function ok(message) {
	notes.push(message);
}

async function exists(path) {
	try {
		await stat(path);
		return true;
	} catch {
		return false;
	}
}

async function readJson(path) {
	return JSON.parse(await readFile(path, "utf8"));
}

// ── 1. manifest ─────────────────────────────────────────────────────────

const manifest = await readJson(join(ROOT, "package.json"));

if (!manifest.name) fail("package.json: 缺少 name");
if (!/^\d+\.\d+\.\d+/.test(manifest.version ?? "")) {
	fail(`package.json: version 不是 semver（${manifest.version}）`);
}
if (!manifest.dsh?.bundle?.patch) fail("package.json: 缺少 dsh.bundle.patch");
if (!manifest.exports?.["./locale/*.json"]) {
	fail("package.json: 缺少 ./locale/*.json 导出");
}
if (!manifest.exports?.["./package.json"]) {
	fail("package.json: 缺少 ./package.json 导出");
}
if (!manifest.engines?.dsh) fail("package.json: 缺少 engines.dsh");
if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
	fail("package.json: files 为空");
}

// ── 2. patch ────────────────────────────────────────────────────────────

const patchPath = join(ROOT, manifest.dsh.bundle.patch);
if (!(await exists(patchPath))) {
	fail(`cordis.patch.yml 不存在：${manifest.dsh.bundle.patch}`);
} else {
	const patch = await readFile(patchPath, "utf8");
	const ids = [...patch.matchAll(/^\s*-\s*id:\s*(\S+)/gm)].map((m) => m[1]);
	if (ids.length === 0) fail("cordis.patch.yml: 没有 insert 行");
	if (!ids.includes(manifest.name)) {
		fail(`cordis.patch.yml: 行 id ${ids.join(", ")} 与包名 ${manifest.name} 不一致`);
	}
	// 合并后要注入 skills + tools + storageDomain（工作台要存储域）。
	for (const need of ["skills", "tools", "storageDomain"]) {
		const re = new RegExp(`inject:\\s*\\[[^\\]]*\\b${need}\\b[^\\]]*\\]`);
		if (!re.test(patch)) {
			fail(`cordis.patch.yml: inject 列表里没有 ${need}`);
		}
	}
	// 律师助手预设要在包里，且子路径导入要指向本包。
	if (!/cn-law-skills\/lawyer-mode/.test(patch)) {
		fail("cordis.patch.yml: 预设的子路径导入没有指向 cn-law-skills/lawyer-mode");
	}
	ok(`patch 插入 ${ids.length} 行`);
}

// ── 2b. 客户端模块 id 必须等于包名 ─────────────────────────────────────
// DSH 的模块加载器按包名索引 factory。id 写成别的（比如合并前的旧包名）时
// 浏览器端不会报错，只是面板永远不出现 —— 所以这里静态检查。
if (!manifest.dsh?.client) {
	fail("package.json: 缺少 dsh.client（侧边栏面板不会加载）");
} else if (manifest.dsh.client.platform !== "web") {
	fail(`package.json: dsh.client.platform 应为 web（${manifest.dsh.client.platform}）`);
}
if (!manifest.exports?.["./client"]) {
	fail("package.json: 缺少 ./client 导出");
} else {
	const clientPath = join(ROOT, manifest.exports["./client"]);
	if (!(await exists(clientPath))) {
		fail(`package.json: ./client 指向不存在的 ${manifest.exports["./client"]}`);
	} else {
		const client = await readFile(clientPath, "utf8");
		const idMatch = /__ModuleLoader__\.load\(\{\s*id:\s*['"`]([^'"`]+)['"`]/.exec(client);
		if (!idMatch) {
			fail(`${manifest.exports["./client"]}: 找不到 __ModuleLoader__.load({ id }) 注册`);
		} else if (idMatch[1] !== manifest.name) {
			fail(`${manifest.exports["./client"]}: 模块 id 是「${idMatch[1]}」，应等于包名「${manifest.name}」（否则面板不会加载）`);
		} else {
			ok(`客户端模块 id = ${manifest.name}`);
		}
	}
}
if (!manifest.exports?.["./lawyer-mode"]) {
	fail("package.json: 缺少 ./lawyer-mode 导出（律师助手预设挂载不到）");
} else if (!(await exists(join(ROOT, manifest.exports["./lawyer-mode"])))) {
	fail(`package.json: ./lawyer-mode 指向不存在的 ${manifest.exports["./lawyer-mode"]}`);
}

// ── 3/4. locale ─────────────────────────────────────────────────────────

const detailMax = 1024 * 1024;
const locales = ["en", "zh"];
const descriptions = new Map();

for (const locale of locales) {
	const path = join(ROOT, "locale", `${locale}.json`);
	if (!(await exists(path))) {
		fail(`locale/${locale}.json 缺失`);
		continue;
	}
	let data;
	try {
		data = await readJson(path);
	} catch (error) {
		fail(`locale/${locale}.json 不是合法 JSON：${error.message}`);
		continue;
	}
	const meta = data.meta ?? {};
	if (!meta.title) fail(`locale/${locale}.json: meta.title 为空`);
	if (!meta.description) fail(`locale/${locale}.json: meta.description 为空`);
	if (meta.description) descriptions.set(locale, meta.description);

	if (meta.detail) {
		const detail = join(ROOT, meta.detail);
		if (!(await exists(detail))) {
			fail(`locale/${locale}.json: meta.detail 指向不存在的 ${meta.detail}`);
		} else {
			const size = (await stat(detail)).size;
			if (size > detailMax) {
				fail(`detail 文档超过 ${detailMax} 字节：${size}`);
			}
		}
	}
}
if (descriptions.size === 2 && descriptions.get("en") === descriptions.get("zh")) {
	fail("locale/en.json 与 locale/zh.json 的 meta.description 相同（未本地化）");
}

// ── 5. icon ─────────────────────────────────────────────────────────────

const iconRel = manifest.icon ?? "./icon.svg";
const iconPath = join(ROOT, iconRel);
if (!(await exists(iconPath))) {
	fail(`图标缺失：${iconRel}`);
} else {
	const size = (await stat(iconPath)).size;
	if (size > 256 * 1024) fail(`图标超过 256 KiB：${size}`);
	const svg = await readFile(iconPath, "utf8");
	if (!svg.includes("<svg")) fail("图标不是 SVG");
	if (/<script|<foreignObject|<image[\s>]|<style/.test(svg)) {
		fail("图标含 script / foreignObject / image / style，插件图标必须是自包含几何");
	}
	if (/<text[\s>]/.test(svg)) {
		fail("图标使用 <text>，字体替换会改变字形 —— 请改用 path");
	}
	ok(`图标 ${iconRel}（${size} 字节）`);
}

// ── 6/7. 技能清单 ───────────────────────────────────────────────────────

const registryPath = join(ROOT, "assets", "registry.json");
if (!(await exists(registryPath))) {
	fail("assets/registry.json 缺失");
} else {
	const registry = await readJson(registryPath);
	const skills = registry.skills ?? [];
	if (skills.length === 0) fail("assets/registry.json: skills 为空");
	const names = new Set();
	for (const entry of skills) {
		if (!entry.name) {
			fail("assets/registry.json: 有条目缺少 name");
			continue;
		}
		if (names.has(entry.name)) fail(`assets/registry.json: 技能名重复 ${entry.name}`);
		names.add(entry.name);

		const locator = join(ROOT, "assets", entry.locator ?? "");
		if (isAbsolute(entry.locator ?? "") || (entry.locator ?? "").includes("..")) {
			fail(`assets/registry.json: ${entry.name} 的 locator 越界`);
			continue;
		}
		if (!(await exists(locator))) {
			fail(`assets/registry.json: ${entry.name} 的 locator 不存在 → ${entry.locator}`);
			continue;
		}
		const raw = await readFile(locator, "utf8");
		const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw);
		if (!fm) {
			fail(`${entry.locator}: 没有 YAML frontmatter`);
			continue;
		}
		const body = fm[1];
		if (!new RegExp(`^name:\\s*${entry.name}\\s*$`, "m").test(body)) {
			fail(`${entry.locator}: frontmatter 的 name 与清单不一致（应为 ${entry.name}）`);
		}
		if (!/^description:/m.test(body)) {
			fail(`${entry.locator}: frontmatter 缺 description`);
		}
		// 清单里的 description 必须与 frontmatter 一致（否则技能目录里显示的
		// 触发条件与实际文件内容会脱节）。此处只比较首段，足够抓住漂移。
		const fmDesc = body
			.split(/\r?\n/)
			.slice(1)
			.findIndex((line) => !/^\s/.test(line) && line.trim() !== "");
		if (fmDesc >= 0) {
			const lines = body.split(/\r?\n/);
			let collected = [];
			for (let i = fmDesc + 1; i < lines.length; i += 1) {
				const line = lines[i];
				if (line.trim() === "") break;
				if (!/^\s/.test(line)) break;
				collected.push(line.trim());
			}
			if (collected.length > 0) {
				const normalized = collected.join(" ");
				if (!entry.description.startsWith(normalized.slice(0, 40))) {
					fail(`${entry.locator}: registry 的 description 与 frontmatter 不一致`);
				}
			}
		}
		if (!entry.resourceBase) {
			fail(`assets/registry.json: ${entry.name} 缺 resourceBase`);
			continue;
		}
		const base = join(ROOT, "assets", entry.resourceBase);
		if (!(await exists(base))) {
			fail(`assets/registry.json: ${entry.name} 的 resourceBase 不存在 → ${entry.resourceBase}`);
		}
	}
	ok(`${skills.length} 个技能已登记`);
}

// ── 7b. 工作台技能 frontmatter ──────────────────────────────────────────

const workbenchSkills = ["lawyer-workbench", "lawyer-assistant-mode", "lawbench-data", "lawyer-team"];
for (const name of workbenchSkills) {
	const path = join(ROOT, "workbench", "skills", name, "SKILL.md");
	if (!(await exists(path))) {
		fail(`工作台技能缺失：workbench/skills/${name}/SKILL.md`);
		continue;
	}
	const raw = await readFile(path, "utf8");
	const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw);
	if (!fm) {
		fail(`workbench/skills/${name}/SKILL.md: 没有 YAML frontmatter`);
		continue;
	}
	for (const key of ["name", "description", "argument-hint", "whenToUse"]) {
		if (!new RegExp(`^${key}:\\s*\\S`, "m").test(fm[1])) {
			fail(`workbench/skills/${name}/SKILL.md: frontmatter 缺 ${key}`);
		}
	}
}

// ── 8. files 覆盖 ───────────────────────────────────────────────────────

const required = [
	"index.js",
	"lib/corpus.js",
	"lib/tools.js",
	"workbench/lib/workbench.js",
	"workbench/lib/tools.js",
	"workbench/lib/skills.js",
	"workbench/lib/external.js",
	"workbench/lib/model.js",
	"workbench/lib/store.js",
	"workbench/lib/team.js",
	"workbench/client.js",
	"preset/lawyer-mode.js",
	...workbenchSkills.map((name) => `workbench/skills/${name}/SKILL.md`),
	manifest.dsh?.bundle?.patch,
	manifest.exports?.["./client"],
	manifest.exports?.["./lawyer-mode"],
	manifest.icon,
	"locale/en.json",
	"locale/zh.json",
	"docs/DETAIL.md",
	"assets/registry.json",
].filter(Boolean);

/** package.json 的 files 模式 → 正则（支持 `*` 与 `**`）。 */
function filesPatternToRegExp(pattern) {
	const escaped = pattern
		.replace(/[.+^${}()|[\]\\]/g, "\\$&")
		.replace(/\*\*\//g, " ")
		.replace(/\*\*/g, "")
		.replace(/\*/g, "[^/]*")
		.replace(/ /g, "(?:.*/)?")
		.replace(//g, ".*");
	return new RegExp(`^${escaped}$`);
}

const fileMatchers = (manifest.files ?? []).map((pattern) => {
	// npm 的 files 允许写目录名，目录覆盖其下全部内容
	const isDir = !pattern.includes("*");
	return { rx: filesPatternToRegExp(pattern), isDir };
});

for (const rel of required) {
	const normalized = rel.replace(/^\.\//, "");
	const covered = fileMatchers.some(
		({ rx, isDir }) => rx.test(normalized) || (isDir && normalized.startsWith(`${normalized.split("/")[0]}/`)),
	);
	if (!covered) {
		fail(`package.json: files 未覆盖 ${normalized}`);
	}
}

// ── 报告 ────────────────────────────────────────────────────────────────

for (const note of notes) console.log(`  ✓ ${note}`);
if (problems.length > 0) {
	console.log("");
	for (const problem of problems) console.log(`  ✗ ${problem}`);
	console.log(`\nFAIL：${problems.length} 处`);
	process.exit(1);
}
console.log("\nPASS：bundle 自检通过");
