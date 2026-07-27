import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const workflow = await readFile(
	new URL(
		"../../.github/workflows/initial-load-performance.yml",
		import.meta.url,
	),
	"utf8",
);
const benchmarkJob = workflow.slice(
	workflow.indexOf("  benchmark:"),
	workflow.indexOf("  record-history:"),
);

test("the PR benchmark does not persist checkout credentials", () => {
	assert.match(benchmarkJob, /persist-credentials: false/);
});

test("the benchmark cancels superseded pull-request runs", () => {
	assert.match(
		benchmarkJob,
		/cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}/,
	);
});
