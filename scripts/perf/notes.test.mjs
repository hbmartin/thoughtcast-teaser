import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { readAnchorResult, storePerformanceNote } from "./notes.mjs";

function git(repo, ...args) {
	return execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
}

test("the anchor note selects its matching structured result", async () => {
	const repo = await mkdtemp(path.join(os.tmpdir(), "thoughtcast-notes-test-"));
	try {
		git(repo, "init", "-b", "main");
		git(repo, "config", "user.name", "Perf Test");
		git(repo, "config", "user.email", "perf@example.com");
		await writeFile(path.join(repo, "fixture.txt"), "one\n");
		git(repo, "add", "fixture.txt");
		git(repo, "commit", "-m", "first");
		const first = git(repo, "rev-parse", "HEAD");
		const result = {
			commitSha: first,
			profiles: { mobile: { fingerprint: "one" } },
		};
		git(
			repo,
			"notes",
			"--ref=performance",
			"add",
			"-m",
			JSON.stringify(result),
			first,
		);
		git(
			repo,
			"notes",
			"--ref=performance-anchor",
			"add",
			"-m",
			JSON.stringify({ commitSha: first }),
			first,
		);

		assert.deepEqual(await readAnchorResult(repo, { fetch: false }), result);

		await writeFile(path.join(repo, "fixture.txt"), "two\n");
		git(repo, "add", "fixture.txt");
		git(repo, "commit", "-m", "second");
		const second = git(repo, "rev-parse", "HEAD");
		git(
			repo,
			"notes",
			"--ref=performance-anchor",
			"add",
			"-m",
			JSON.stringify({ commitSha: second }),
			second,
		);
		await assert.rejects(
			readAnchorResult(repo, { fetch: false }),
			/multiple performance anchors/,
		);
	} finally {
		await rm(repo, { recursive: true, force: true });
	}
});

test("result notes persist and anchors reset only with an explicit reason", async () => {
	const root = await mkdtemp(
		path.join(os.tmpdir(), "thoughtcast-notes-store-"),
	);
	const repo = path.join(root, "repo");
	const remote = path.join(root, "origin.git");
	try {
		git(root, "init", "--bare", remote);
		git(root, "init", "-b", "main", repo);
		git(repo, "config", "user.name", "Perf Test");
		git(repo, "config", "user.email", "perf@example.com");
		git(repo, "remote", "add", "origin", remote);
		await writeFile(path.join(repo, "fixture.txt"), "one\n");
		git(repo, "add", "fixture.txt");
		git(repo, "commit", "-m", "first");
		git(repo, "push", "-u", "origin", "main");
		const first = git(repo, "rev-parse", "HEAD");
		const resultPath = path.join(repo, "result.json");
		await writeFile(
			resultPath,
			JSON.stringify({
				commitSha: first,
				profiles: { mobile: { fingerprint: "profile" } },
			}),
		);
		assert.deepEqual(
			await storePerformanceNote({ repo, resultPath, sha: first }),
			{ anchorReset: true },
		);
		assert.equal(
			(await readAnchorResult(repo, { fetch: false })).commitSha,
			first,
		);

		await writeFile(path.join(repo, "fixture.txt"), "two\n");
		git(repo, "add", "fixture.txt");
		git(repo, "commit", "-m", "second");
		git(repo, "push", "origin", "main");
		const second = git(repo, "rev-parse", "HEAD");
		await writeFile(
			resultPath,
			JSON.stringify({
				commitSha: second,
				profiles: { mobile: { fingerprint: "profile" } },
			}),
		);
		assert.deepEqual(
			await storePerformanceNote({ repo, resultPath, sha: second }),
			{ anchorReset: false },
		);
		assert.equal(
			(await readAnchorResult(repo, { fetch: false })).commitSha,
			first,
		);
		await assert.rejects(
			storePerformanceNote({
				repo,
				resultPath,
				sha: second,
				resetAnchor: true,
			}),
			/requires a reason/,
		);
		assert.deepEqual(
			await storePerformanceNote({
				repo,
				resultPath,
				sha: second,
				resetAnchor: true,
				reason: "intentional redesign",
			}),
			{ anchorReset: true },
		);
		assert.equal(
			(await readAnchorResult(repo, { fetch: false })).commitSha,
			second,
		);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
