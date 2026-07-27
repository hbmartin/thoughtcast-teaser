import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listPerformanceHistory } from "./notes.mjs";
import { argumentValue } from "./process.mjs";

const repo = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../..",
);
const args = process.argv.slice(2);
const limit = Number(argumentValue(args, "limit", "20"));
const jsonPath = argumentValue(args, "json");
const results = await listPerformanceHistory(repo, limit);
if (jsonPath)
	await writeFile(jsonPath, `${JSON.stringify(results, null, 2)}\n`);

console.log(
	"| Commit | Recorded | Mobile first frame | Mobile fully visible | Desktop first frame |",
);
console.log("| --- | --- | ---: | ---: | ---: |");
for (const result of results) {
	const value = (profile, metric) => {
		const median =
			result.profiles?.[profile]?.summary?.metrics?.[metric]?.median;
		return Number.isFinite(median) ? `${median.toFixed(1)} ms` : "—";
	};
	console.log(
		`| ${result.commitSha.slice(0, 12)} | ${result.recordedAt} | ${value("mobile", "firstCompleteFrame")} | ${value("mobile", "fullyVisible")} | ${value("desktop", "firstCompleteFrame")} |`,
	);
}
