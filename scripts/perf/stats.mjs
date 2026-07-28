import { createHash } from "node:crypto";
import {
	ANCHOR_THRESHOLD,
	BENCHMARK_SCHEMA_VERSION,
	GATED_METRICS,
	GATED_PROFILES,
	PR_THRESHOLD,
} from "./config.mjs";

export function quantile(values, fraction) {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const position = (sorted.length - 1) * fraction;
	const lower = Math.floor(position);
	const upper = Math.ceil(position);
	if (lower === upper) return sorted[lower];
	return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

export function summarize(values) {
	const finite = values.filter(Number.isFinite);
	if (finite.length === 0) return null;
	const median = quantile(finite, 0.5);
	return {
		count: finite.length,
		min: Math.min(...finite),
		max: Math.max(...finite),
		median,
		p75: quantile(finite, 0.75),
		mad: quantile(
			finite.map((value) => Math.abs(value - median)),
			0.5,
		),
	};
}

function numericKeys(records) {
	return [
		...new Set(
			records.flatMap((record) =>
				Object.entries(record ?? {})
					.filter(([, value]) => Number.isFinite(value))
					.map(([key]) => key),
			),
		),
	].sort();
}

export function aggregateSamples(samples) {
	const metrics = {};
	for (const key of numericKeys(samples.map((sample) => sample.metrics))) {
		metrics[key] = summarize(samples.map((sample) => sample.metrics[key]));
	}

	const resourceGroups = {};
	const groupNames = [
		...new Set(
			samples.flatMap((sample) => Object.keys(sample.resources.groups)),
		),
	].sort();
	for (const groupName of groupNames) {
		resourceGroups[groupName] = {};
		const groupRecords = samples.map(
			(sample) => sample.resources.groups[groupName] ?? {},
		);
		for (const key of numericKeys(groupRecords)) {
			resourceGroups[groupName][key] = summarize(
				groupRecords.map((record) => record[key]),
			);
		}
	}

	return {
		metrics,
		resources: {
			groups: resourceGroups,
			totalRequests: summarize(
				samples.map((sample) => sample.resources.totalRequests),
			),
			totalTransferSize: summarize(
				samples.map((sample) => sample.resources.totalTransferSize),
			),
			totalDecodedBodySize: summarize(
				samples.map((sample) => sample.resources.totalDecodedBodySize),
			),
		},
	};
}

export function profileFingerprint({
	profileVersion,
	browserVersion,
	nodeVersion,
	profile,
}) {
	const stable = JSON.stringify({
		profileVersion,
		browserVersion,
		nodeVersion,
		profile,
	});
	return createHash("sha256").update(stable).digest("hex").slice(0, 16);
}

function metricMedian(result, profileName, metric) {
	return result?.profiles?.[profileName]?.summary?.metrics?.[metric]?.median;
}

export function evaluateThreshold(base, head, threshold) {
	if (!Number.isFinite(base) || !Number.isFinite(head)) {
		return {
			failed: true,
			deltaMilliseconds: null,
			deltaPercent: null,
			reason: "metric is missing",
		};
	}
	const deltaMilliseconds = head - base;
	const deltaPercent =
		base === 0
			? head > 0
				? Number.POSITIVE_INFINITY
				: 0
			: deltaMilliseconds / base;
	return {
		failed:
			deltaMilliseconds > threshold.milliseconds &&
			deltaPercent > threshold.percent,
		deltaMilliseconds,
		deltaPercent,
		reason: null,
	};
}

function validateProfile(result, profileName, failures) {
	const profile = result?.profiles?.[profileName];
	if (!profile) {
		failures.push(
			`${result?.commitSha ?? "result"}: missing ${profileName} profile`,
		);
		return;
	}
	if (profile.samples.length !== profile.config.runs) {
		failures.push(
			`${result.commitSha}: ${profileName} has ${profile.samples.length}/${profile.config.runs} successful samples`,
		);
	}
	for (const sample of profile.samples) {
		if (!sample.valid || sample.errors.length > 0) {
			failures.push(
				`${result.commitSha}: ${profileName} sample ${sample.sample} is invalid: ${sample.errors.join("; ")}`,
			);
		}
	}
}

export function compareResults({ base, head, anchor = null }) {
	const failures = [];
	const warnings = [];
	const checks = [];

	for (const profileName of GATED_PROFILES) {
		validateProfile(base, profileName, failures);
		validateProfile(head, profileName, failures);

		const baseFingerprint = base?.profiles?.[profileName]?.fingerprint;
		const headFingerprint = head?.profiles?.[profileName]?.fingerprint;
		const fingerprintsDiffer = Boolean(
			baseFingerprint && headFingerprint && baseFingerprint !== headFingerprint,
		);
		if (fingerprintsDiffer) {
			failures.push(`base and head ${profileName} profile fingerprints differ`);
		}

		if (!fingerprintsDiffer) {
			for (const metric of GATED_METRICS) {
				const baseValue = metricMedian(base, profileName, metric);
				const headValue = metricMedian(head, profileName, metric);
				const outcome = evaluateThreshold(baseValue, headValue, PR_THRESHOLD);
				checks.push({
					scope: "pull-request-base",
					profile: profileName,
					metric,
					base: baseValue,
					head: headValue,
					threshold: PR_THRESHOLD,
					...outcome,
				});
				if (outcome.failed) {
					failures.push(
						`${profileName} ${metric} exceeds the PR regression threshold`,
					);
				}
			}
		}

		if (!anchor) continue;
		const anchorFingerprint = anchor?.profiles?.[profileName]?.fingerprint;
		if (anchorFingerprint !== headFingerprint) {
			warnings.push(
				`${profileName} historical anchor profile is incompatible; anchor checks skipped`,
			);
			continue;
		}

		for (const metric of GATED_METRICS) {
			const anchorValue = metricMedian(anchor, profileName, metric);
			const headValue = metricMedian(head, profileName, metric);
			const outcome = evaluateThreshold(
				anchorValue,
				headValue,
				ANCHOR_THRESHOLD,
			);
			checks.push({
				scope: "historical-anchor",
				profile: profileName,
				metric,
				base: anchorValue,
				head: headValue,
				threshold: ANCHOR_THRESHOLD,
				...outcome,
			});
			if (outcome.failed) {
				failures.push(
					`${profileName} ${metric} exceeds the historical anchor threshold`,
				);
			}
		}
	}

	// non-gated profiles never fail the gate, but broken samples should still
	// surface as warnings instead of disappearing from the report entirely
	const profileNames = new Set(
		[base, head].flatMap((result) => Object.keys(result?.profiles ?? {})),
	);
	for (const profileName of profileNames) {
		if (GATED_PROFILES.includes(profileName)) continue;
		const problems = [];
		for (const result of [base, head]) {
			if (result?.profiles?.[profileName]) {
				validateProfile(result, profileName, problems);
			}
		}
		warnings.push(...problems.map((problem) => `non-gated ${problem}`));
	}

	if (!anchor) {
		warnings.push("no historical anchor is available; anchor checks skipped");
	}

	return {
		schemaVersion: BENCHMARK_SCHEMA_VERSION,
		passed: failures.length === 0,
		baseCommit: base?.commitSha ?? null,
		headCommit: head?.commitSha ?? null,
		anchorCommit: anchor?.commitSha ?? null,
		checks,
		failures,
		warnings,
	};
}

function displayMilliseconds(value) {
	return Number.isFinite(value) ? `${value.toFixed(1)} ms` : "—";
}

function displayPercent(value) {
	return Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : "—";
}

export function renderComparisonMarkdown(comparison) {
	const lines = [
		`# Initial-load performance: ${comparison.passed ? "PASS" : "FAIL"}`,
		"",
		"| Reference | Metric | Reference median | Head median | Delta | Result |",
		"| --- | --- | ---: | ---: | ---: | --- |",
	];
	for (const check of comparison.checks) {
		lines.push(
			`| ${check.scope} | ${check.metric} | ${displayMilliseconds(check.base)} | ${displayMilliseconds(check.head)} | ${displayMilliseconds(check.deltaMilliseconds)} (${displayPercent(check.deltaPercent)}) | ${check.failed ? "FAIL" : "pass"} |`,
		);
	}
	if (comparison.failures.length > 0) {
		lines.push(
			"",
			"## Failures",
			"",
			...comparison.failures.map((item) => `- ${item}`),
		);
	}
	if (comparison.warnings.length > 0) {
		lines.push(
			"",
			"## Warnings",
			"",
			...comparison.warnings.map((item) => `- ${item}`),
		);
	}
	return `${lines.join("\n")}\n`;
}

export function renderResultMarkdown(result) {
	const lines = [
		`# Initial-load measurements for ${result.commitSha}`,
		"",
		"| Profile | Metric | Median | p75 | MAD |",
		"| --- | --- | ---: | ---: | ---: |",
	];
	for (const [profileName, profile] of Object.entries(result.profiles)) {
		if (!profile.summary) continue;
		for (const metric of [
			"ttfb",
			"domContentLoaded",
			"load",
			"fcp",
			"rendererModuleEnd",
			"assetDecoded",
			"rendererInitEnd",
			"firstCompleteFrame",
			"fullyVisible",
			"blockingTime",
		]) {
			const summary = profile.summary.metrics[metric];
			if (!summary) continue;
			lines.push(
				`| ${profileName} | ${metric} | ${displayMilliseconds(summary.median)} | ${displayMilliseconds(summary.p75)} | ${displayMilliseconds(summary.mad)} |`,
			);
		}
	}
	return `${lines.join("\n")}\n`;
}
