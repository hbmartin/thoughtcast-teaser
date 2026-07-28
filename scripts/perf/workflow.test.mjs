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
	assert.ok(
		recordHistoryJob.includes(`    if: >-
      always() &&
      github.ref == 'refs/heads/main' &&
      github.event_name != 'pull_request' &&
      (needs.benchmark.result == 'success' || needs.benchmark.result == 'failure')`),
		"history job must retain its complete main-branch result gate",
	);
});

test("the benchmark cancels superseded pull-request runs", () => {
	assert.match(
		benchmarkJob,
		/cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}/,
	);
});

test("the benchmark opts into runner-specific Chrome sandbox handling", () => {
	assert.match(benchmarkJob, /PERF_CHROME_NO_SANDBOX: "true"/);
});

test("the benchmark uploads its hidden result directory", () => {
	assert.match(benchmarkJob, /path: \.perf-ci\//);
	assert.match(benchmarkJob, /include-hidden-files: true/);
});
