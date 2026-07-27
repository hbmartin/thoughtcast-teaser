import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { argumentValue } from "./process.mjs";
import { compareResults, renderComparisonMarkdown } from "./stats.mjs";

const args = process.argv.slice(2);
const basePath = argumentValue(args, "base");
const headPath = argumentValue(args, "head");
const anchorPath = argumentValue(args, "anchor");
const outputPath = argumentValue(args, "out");
if (!basePath || !headPath) {
	console.error(
		"usage: pnpm perf:compare -- --base base.json --head head.json [--anchor anchor.json] [--out comparison.json]",
	);
	process.exit(2);
}
const [base, head, anchor] = await Promise.all([
	readFile(basePath, "utf8").then(JSON.parse),
	readFile(headPath, "utf8").then(JSON.parse),
	anchorPath ? readFile(anchorPath, "utf8").then(JSON.parse) : null,
]);
const comparison = compareResults({ base, head, anchor });
if (outputPath) {
	await mkdir(path.dirname(outputPath), { recursive: true });
	await writeFile(outputPath, `${JSON.stringify(comparison, null, 2)}\n`);
}
process.stdout.write(renderComparisonMarkdown(comparison));
if (!comparison.passed) process.exitCode = 1;
