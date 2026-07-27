import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensurePinnedChrome, runBenchmark } from "./benchmark.mjs";
import { PERFORMANCE_PROFILES } from "./config.mjs";
import { readAnchorResult } from "./notes.mjs";
import {
	argumentValue,
	getFreePort,
	run,
	startServer,
	stopServer,
	waitForServer,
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
const headSha = argumentValue(args, "head-sha", process.env.PERF_HEAD_SHA);
const baseSha = argumentValue(args, "base-sha", process.env.PERF_BASE_SHA);
const outDir = path.resolve(
	repo,
	argumentValue(args, "out-dir", process.env.PERF_OUT_DIR ?? ".perf-ci"),
);
const resetAnchor = process.env.PERF_RESET_ANCHOR === "true";
if (!headSha) throw new Error("--head-sha or PERF_HEAD_SHA is required");

await mkdir(outDir, { recursive: true });
const temporaryRoot = await mkdtemp(
	path.join(os.tmpdir(), "thoughtcast-perf-"),
);
const worktrees = [];
const servers = [];
let terminalError = null;

async function createWorktree(name, sha) {
	const directory = path.join(temporaryRoot, name);
	await run("git", ["worktree", "add", "--detach", directory, sha], {
		cwd: repo,
	});
	worktrees.push(directory);
	return directory;
}

async function prepare(directory) {
	await run("pnpm", ["install", "--frozen-lockfile"], { cwd: directory });
	await run("pnpm", ["build"], { cwd: directory });
}

try {
	const headDirectory = await createWorktree("head", headSha);
	const baseDirectory = baseSha ? await createWorktree("base", baseSha) : null;
	await prepare(headDirectory);
	if (baseDirectory) await prepare(baseDirectory);

	const headPort = await getFreePort();
	const basePort = baseDirectory ? await getFreePort() : null;
	const headUrl = `http://127.0.0.1:${headPort}/`;
	const baseUrl = basePort ? `http://127.0.0.1:${basePort}/` : null;
	const headServer = startServer(headDirectory, headPort);
	servers.push(headServer);
	if (baseDirectory) servers.push(startServer(baseDirectory, basePort));
	await waitForServer(headUrl);
	if (baseUrl) await waitForServer(baseUrl);

	const targets = baseUrl
		? [
				{
					name: "base",
					url: baseUrl,
					commitSha: baseSha,
					allowLegacy: true,
					optionalBaseline: true,
				},
				{ name: "head", url: headUrl, commitSha: headSha },
			]
		: [{ name: "head", url: headUrl, commitSha: headSha }];
	const results = await runBenchmark({
		targets,
		profiles: PERFORMANCE_PROFILES,
		executablePath: await ensurePinnedChrome(),
		verifyContractTarget: "head",
	});
	for (const [name, result] of Object.entries(results)) {
		await writeFile(
			path.join(outDir, `${name}.json`),
			`${JSON.stringify(result, null, 2)}\n`,
		);
	}

	const anchor = resetAnchor ? null : await readAnchorResult(repo);
	const baselineUnavailable = results.base?.available === false;
	const comparison = compareResults({
		base: baselineUnavailable ? results.head : (results.base ?? results.head),
		head: results.head,
		anchor,
	});
	if (baselineUnavailable) {
		comparison.baseCommit = baseSha;
		comparison.baseUnavailable = true;
		comparison.warnings.push(
			"PR base predates a usable scene benchmark; paired base checks were bootstrapped from head",
		);
	}
	await writeFile(
		path.join(outDir, "comparison.json"),
		`${JSON.stringify(comparison, null, 2)}\n`,
	);
	const summary = `${renderComparisonMarkdown(comparison)}\n${renderResultMarkdown(results.head)}`;
	await writeFile(path.join(outDir, "summary.md"), summary);
	process.stdout.write(summary);
	if (!comparison.passed) process.exitCode = 1;
} catch (error) {
	terminalError = error;
	await writeFile(
		path.join(outDir, "error.json"),
		`${JSON.stringify(
			{
				message: error instanceof Error ? error.message : String(error),
				stack: error instanceof Error ? error.stack : null,
			},
			null,
			2,
		)}\n`,
	);
	throw error;
} finally {
	for (const server of servers.reverse()) await stopServer(server);
	for (const directory of worktrees.reverse()) {
		await run("git", ["worktree", "remove", "--force", directory], {
			cwd: repo,
			stdio: "pipe",
			allowFailure: true,
		});
	}
	await rm(temporaryRoot, { recursive: true, force: true });
	if (terminalError) process.exitCode = 1;
}
