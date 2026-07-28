import assert from "node:assert/strict";
import test from "node:test";
import {
	aggregateSamples,
	compareResults,
	evaluateThreshold,
	profileFingerprint,
	renderResultMarkdown,
	summarize,
} from "./stats.mjs";

function sample(number, firstCompleteFrame, fullyVisible) {
	return {
		sample: number,
		valid: true,
		errors: [],
		metrics: { firstCompleteFrame, fullyVisible },
		resources: {
			groups: {
				javascript: { requests: 2, transferSize: 100, decodedBodySize: 200 },
			},
			totalRequests: 2,
			totalTransferSize: 100,
			totalDecodedBodySize: 200,
		},
	};
}

function result(
	commitSha,
	firstCompleteFrame,
	fullyVisible,
	fingerprint = "profile-1",
) {
	const samples = [sample(1, firstCompleteFrame, fullyVisible)];
	const profile = {
		config: { runs: 1 },
		fingerprint,
		samples,
		attemptFailures: [],
		summary: aggregateSamples(samples),
	};
	return {
		commitSha,
		profiles: {
			mobile: structuredClone(profile),
			desktop: structuredClone(profile),
		},
	};
}

test("summaries report median, p75, and median absolute deviation", () => {
	assert.deepEqual(summarize([1, 2, 3, 100]), {
		count: 4,
		min: 1,
		max: 100,
		median: 2.5,
		p75: 27.25,
		mad: 1,
	});
});

test("aggregation keeps detailed timing and resource statistics", () => {
	const summary = aggregateSamples([
		sample(1, 100, 1_100),
		sample(2, 200, 1_200),
	]);
	assert.equal(summary.metrics.firstCompleteFrame.median, 150);
	assert.equal(summary.resources.totalTransferSize.median, 100);
	assert.equal(summary.resources.groups.javascript.decodedBodySize.count, 2);
});

test("PR threshold requires both limits to be exceeded", () => {
	const threshold = { percent: 0.15, milliseconds: 150 };
	assert.equal(evaluateThreshold(1_000, 1_150, threshold).failed, false);
	assert.equal(evaluateThreshold(1_000, 1_151, threshold).failed, true);
	assert.equal(evaluateThreshold(2_000, 2_151, threshold).failed, false);
	assert.equal(evaluateThreshold(500, 576, threshold).failed, false);
	const anchorThreshold = { percent: 0.25, milliseconds: 300 };
	assert.equal(evaluateThreshold(1_200, 1_500, anchorThreshold).failed, false);
	assert.equal(evaluateThreshold(1_200, 1_501, anchorThreshold).failed, true);
});

test("paired comparison fails a material first-frame regression", () => {
	const comparison = compareResults({
		base: result("base", 1_000, 2_000),
		head: result("head", 1_151, 2_151),
	});
	assert.equal(comparison.passed, false);
	assert.match(comparison.failures.join("\n"), /firstCompleteFrame/);
});

test("anchor comparison catches cumulative drift", () => {
	const comparison = compareResults({
		base: result("base", 1_250, 2_250),
		head: result("head", 1_301, 2_301),
		anchor: result("anchor", 1_000, 2_000),
	});
	assert.equal(comparison.passed, false);
	assert.match(comparison.failures.join("\n"), /historical anchor/);
});

test("an incompatible anchor is reported and skipped", () => {
	const comparison = compareResults({
		base: result("base", 1_000, 2_000),
		head: result("head", 1_000, 2_000),
		anchor: result("anchor", 100, 200, "old-profile"),
	});
	assert.equal(comparison.passed, true);
	assert.match(comparison.warnings.join("\n"), /incompatible/);
});

test("a base/head fingerprint mismatch skips only the incompatible checks", () => {
	const comparison = compareResults({
		base: result("base", 100, 200, "profile-2"),
		head: result("head", 1_501, 2_501),
		anchor: result("anchor", 1_501, 2_501),
	});
	assert.equal(comparison.passed, false);
	assert.match(comparison.failures.join("\n"), /fingerprints differ/);
	assert.doesNotMatch(
		comparison.failures.join("\n"),
		/PR regression threshold/,
	);
	assert.equal(
		comparison.checks.some((check) => check.scope === "pull-request-base"),
		false,
	);
	assert.equal(
		comparison.checks.some((check) => check.scope === "historical-anchor"),
		true,
	);
});

test("missing samples fail profile validation", () => {
	const head = result("head", 1_000, 2_000);
	head.profiles.mobile.config.runs = 3;
	const comparison = compareResults({
		base: result("base", 1_000, 2_000),
		head,
	});
	assert.equal(comparison.passed, false);
	assert.match(comparison.failures.join("\n"), /1\/3 successful samples/);
});

test("invalid samples fail profile validation", () => {
	const head = result("head", 1_000, 2_000);
	head.profiles.mobile.samples[0].valid = false;
	head.profiles.mobile.samples[0].errors.push("page failed");
	const comparison = compareResults({
		base: result("base", 1_000, 2_000),
		head,
	});
	assert.equal(comparison.passed, false);
	assert.match(comparison.failures.join("\n"), /page failed/);
});

test("non-gated profiles do not fail the comparison", () => {
	const base = result("base", 1_000, 2_000);
	const head = result("head", 1_000, 2_000);
	delete base.profiles.desktop;
	delete head.profiles.desktop;
	assert.equal(compareResults({ base, head }).passed, true);
});

test("invalid non-gated profiles warn without failing", () => {
	const head = result("head", 1_000, 2_000);
	head.profiles.desktop.samples[0].valid = false;
	head.profiles.desktop.samples[0].errors.push("desktop page failed");
	const comparison = compareResults({
		base: result("base", 1_000, 2_000),
		head,
	});
	assert.equal(comparison.passed, true);
	assert.match(comparison.warnings.join("\n"), /desktop page failed/);
});

test("missing required metrics are hard failures", () => {
	const head = result("head", 1_000, 2_000);
	delete head.profiles.mobile.summary.metrics.firstCompleteFrame;
	const comparison = compareResults({
		base: result("base", 1_000, 2_000),
		head,
	});
	assert.equal(comparison.passed, false);
	assert.match(comparison.failures.join("\n"), /firstCompleteFrame/);
});

test("profile fingerprints change with benchmark inputs", () => {
	const common = {
		profileVersion: 1,
		browserVersion: "Chrome/1",
		nodeVersion: "v22.13.0",
	};
	assert.notEqual(
		profileFingerprint({ ...common, profile: { width: 390 } }),
		profileFingerprint({ ...common, profile: { width: 400 } }),
	);
});

test("profile fingerprints remain stable for a fixed input", () => {
	assert.equal(
		profileFingerprint({
			profileVersion: 1,
			browserVersion: "Chrome/1",
			nodeVersion: "v22.13.0",
			profile: { width: 390 },
		}),
		"6a33bacb7aca2c04",
	);
});

test("result rendering tolerates an unfinished profile summary", () => {
	const benchmarkResult = result("head", 1_000, 2_000);
	benchmarkResult.profiles.mobile.summary = null;
	assert.doesNotThrow(() => renderResultMarkdown(benchmarkResult));
});
