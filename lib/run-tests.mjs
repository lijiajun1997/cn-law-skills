// The test runner. It ships with the package; the tests themselves do not.
//
// The problem it solves: the source tree has tools/tests/*.mjs and
// tools/verify-bundle.mjs, but package.json's "files" list does not include
// tools/, so npm drops the whole directory when it publishes. The package's
// own scripts ("test" and "check") still pointed at those files, so on an
// installed copy they died with
//
//     Error: Cannot find module '.../tools/tests/test_tools.mjs'
//
// This runner lives in lib/ (which does ship), runs each suite when it is
// there, and says so plainly when it is not. One entry point, no dead
// scripts: `npm test` works in the source tree and does not lie in the
// published package.
//
// Run: node lib/run-tests.mjs
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TOOLS = join(ROOT, "tools");

const SUITES = [
	["the corpus layer", join(TOOLS, "tests", "test_corpus.mjs")],
	["the tools layer", join(TOOLS, "tests", "test_tools.mjs")],
	["the workbench layer", join(TOOLS, "tests", "test_workbench.mjs")],
	["the bundle", join(TOOLS, "verify-bundle.mjs")],
];

// a filter: "node lib/run-tests.mjs bundle" runs only the bundle check
const filter = process.argv[2];
const wanted = filter ? SUITES.filter(([name]) => name.includes(filter)) : SUITES;
const present = wanted.filter(([, path]) => existsSync(path));
const missing = wanted.filter(([, path]) => !existsSync(path));

if (!present.length) {
	console.log("this build carries no test suite (the published package drops tools/); nothing to run");
	process.exit(0);
}

let failed = 0;
for (const [name, path] of present) {
	console.log(`\n=== ${name} (${path.slice(ROOT.length + 1)}) ===`);
	const r = spawnSync(process.execPath, [path], { cwd: ROOT, stdio: "inherit" });
	if (r.status !== 0) {
		failed++;
		console.log(`  the suite failed: ${name}`);
	}
}

if (missing.length) {
	console.log("\nthe suites this build does not carry:");
	for (const [name] of missing) console.log(`  - ${name}`);
}

console.log("");
if (failed) {
	console.log(`${failed} of ${present.length} suites failed`);
	process.exit(1);
}
console.log(`${present.length} suites passed`);
