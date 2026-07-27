import path from "node:path";
import { fileURLToPath } from "node:url";
import { storePerformanceNote } from "./notes.mjs";
import { argumentValue } from "./process.mjs";

const repo = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../..",
);
const args = process.argv.slice(2);
const command = args[0];
if (command !== "store") {
	console.error(
		"usage: node scripts/perf/notes-cli.mjs store --result result.json --sha SHA [--reset-anchor --reason TEXT]",
	);
	process.exit(2);
}
const resultPath = argumentValue(args, "result");
const sha = argumentValue(args, "sha");
if (!resultPath || !sha) throw new Error("--result and --sha are required");
const outcome = await storePerformanceNote({
	repo,
	resultPath: path.resolve(repo, resultPath),
	sha,
	resetAnchor: args.includes("--reset-anchor"),
	reason: argumentValue(args, "reason", ""),
});
console.log(
	outcome.anchorReset
		? `stored result and reset anchor at ${sha}`
		: `stored result at ${sha}`,
);
