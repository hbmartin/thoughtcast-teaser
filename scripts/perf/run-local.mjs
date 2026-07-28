import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensurePinnedChrome, runBenchmark } from "./benchmark.mjs";
import { PERFORMANCE_PROFILES } from "./config.mjs";
import {
	argumentValue,
	run,
	startReadyServer,
	stopServer,
} from "./process.mjs";
import {
	compareResults,
	renderComparisonMarkdown,
	renderResultMarkdown,
} from "./stats.mjs";

const repo = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../..",
);
const args = process.argv.slice(2);
const aa = args.includes("--aa");
const quick = args.includes("--quick");
const skipBuild = args.includes("--no-build");
const outDir = path.resolve(
	repo,
	argumentValue(args, "out-dir", ".perf/local"),
);
const profiles = {
	mobile: {
		...PERFORMANCE_PROFILES.mobile,
		runs: Number(
			argumentValue(
				args,
				"mobile-runs",
				quick ? "2" : String(PERFORMANCE_PROFILES.mobile.runs),
			),
		),
	},
	desktop: {
		...PERFORMANCE_PROFILES.desktop,
		runs: Number(
			argumentValue(
				args,
				"desktop-runs",
				quick ? "1" : String(PERFORMANCE_PROFILES.desktop.runs),
			),
		),
	},
};

if (!skipBuild) await run("pnpm", ["build"], { cwd: repo });
const commitSha = (
	await run("git", ["rev-parse", "HEAD"], { cwd: repo, stdio: "pipe" })
).stdout;
const workingTreeDirty = Boolean(
	(
		await run("git", ["status", "--porcelain"], {
			cwd: repo,
			stdio: "pipe",
		})
	).stdout,
);
const portArgument = argumentValue(args, "port");
const requestedPort = portArgument === null ? null : Number(portArgument);
if (
	requestedPort !== null &&
	(!Number.isInteger(requestedPort) || requestedPort <= 0)
) {
	throw new Error(`invalid --port value: ${portArgument}`);
}
const server = await startReadyServer(repo, {
	port: requestedPort,
	attempts: requestedPort ? 1 : 3,
});
const url = server.url;

let benchmarkError = null;

try {
	const executablePath = await ensurePinnedChrome();
	const targets = aa
		? [
				{ name: "base", url, commitSha, source: { workingTreeDirty } },
				{ name: "head", url, commitSha, source: { workingTreeDirty } },
			]
		: [{ name: "head", url, commitSha, source: { workingTreeDirty } }];
	const results = await runBenchmark({
		targets,
		profiles,
		executablePath,
		verifyContractTarget: "head",
	});
	const base = aa ? results.base : results.head;
	const comparison = compareResults({ base, head: results.head });
	await mkdir(outDir, { recursive: true });
	for (const [name, result] of Object.entries(results)) {
		await writeFile(
			path.join(outDir, `${name}.json`),
			`${JSON.stringify(result, null, 2)}\n`,
		);
	}
	await writeFile(
		path.join(outDir, "comparison.json"),
		`${JSON.stringify(comparison, null, 2)}\n`,
	);
	const summary = `${renderComparisonMarkdown(comparison)}\n${renderResultMarkdown(results.head)}`;
	await writeFile(path.join(outDir, "summary.md"), summary);
	process.stdout.write(summary);
	console.log(`results: ${outDir}`);
	if (!comparison.passed) process.exitCode = 1;
} catch (error) {
	benchmarkError = error;
}

let cleanupError = null;
try {
	await stopServer(server.child);
} catch (error) {
	cleanupError = error;
}

if (benchmarkError) {
	if (cleanupError) {
		console.error(`server cleanup failed: ${cleanupError.message}`);
	}
	throw benchmarkError;
}
if (cleanupError) throw cleanupError;
