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
const benchmarkStart = workflow.indexOf("  benchmark:");
const recordHistoryStart = workflow.indexOf("  record-history:");
assert.ok(
	benchmarkStart >= 0 && recordHistoryStart > benchmarkStart,
	"workflow must define the benchmark and record-history jobs in order",
);
const benchmarkJob = workflow.slice(benchmarkStart, recordHistoryStart);
const recordHistoryJob = workflow.slice(recordHistoryStart);

test("the PR benchmark does not persist checkout credentials", () => {
	assert.match(benchmarkJob, /persist-credentials: false/);
});

test("the history job does not persist checkout credentials", () => {
	assert.match(recordHistoryJob, /persist-credentials: false/);
});

test("the history job records results even when the gate fails", () => {
	assert.match(recordHistoryJob, /always\(\)/);
	assert.match(recordHistoryJob, /needs\.benchmark\.result == 'failure'/);
});

test("the benchmark cancels superseded pull-request runs", () => {
	assert.match(
		benchmarkJob,
		/cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}/,
	);
});
