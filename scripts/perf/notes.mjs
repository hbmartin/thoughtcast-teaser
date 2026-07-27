import { readFile } from "node:fs/promises";
import { run } from "./process.mjs";

const RESULT_REF = "performance";
const ANCHOR_REF = "performance-anchor";

async function fetchNoteRef(repo, ref) {
	await run(
		"git",
		["fetch", "origin", `+refs/notes/${ref}:refs/notes/${ref}`],
		{
			cwd: repo,
			stdio: "pipe",
			allowFailure: true,
		},
	);
}

export async function fetchPerformanceNotes(repo) {
	await fetchNoteRef(repo, RESULT_REF);
	await fetchNoteRef(repo, ANCHOR_REF);
}

async function noteObjects(repo, ref) {
	const listed = await run("git", ["notes", `--ref=${ref}`, "list"], {
		cwd: repo,
		stdio: "pipe",
		allowFailure: true,
	});
	if (listed.code !== 0 || !listed.stdout) return [];
	return listed.stdout.split("\n").map((line) => {
		const [noteObject, targetObject] = line.trim().split(/\s+/);
		return { noteObject, targetObject };
	});
}

async function readNote(repo, ref, sha) {
	const shown = await run("git", ["notes", `--ref=${ref}`, "show", sha], {
		cwd: repo,
		stdio: "pipe",
		allowFailure: true,
	});
	if (shown.code !== 0 || !shown.stdout) return null;
	return JSON.parse(shown.stdout);
}

export async function readAnchorResult(repo, { fetch = true } = {}) {
	if (fetch) await fetchPerformanceNotes(repo);
	const anchors = await noteObjects(repo, ANCHOR_REF);
	if (anchors.length === 0) return null;
	if (anchors.length > 1) {
		throw new Error("multiple performance anchors exist; reset the anchor");
	}
	return readNote(repo, RESULT_REF, anchors[0].targetObject);
}

export async function storePerformanceNote({
	repo,
	resultPath,
	sha,
	resetAnchor = false,
	reason = "",
}) {
	if (resetAnchor && !reason.trim()) {
		throw new Error("an anchor reset requires a reason");
	}
	await fetchPerformanceNotes(repo);
	const result = JSON.parse(await readFile(resultPath, "utf8"));
	if (result.commitSha !== sha) {
		throw new Error(`result commit ${result.commitSha} does not match ${sha}`);
	}
	await run(
		"git",
		["notes", `--ref=${RESULT_REF}`, "add", "-f", "-F", resultPath, sha],
		{
			cwd: repo,
			stdio: "pipe",
		},
	);

	const anchors = await noteObjects(repo, ANCHOR_REF);
	let anchorResult = null;
	if (anchors.length === 1) {
		anchorResult = await readNote(repo, RESULT_REF, anchors[0].targetObject);
	}
	const profileChanged =
		anchorResult?.profiles?.mobile?.fingerprint !==
		result?.profiles?.mobile?.fingerprint;
	const shouldReset = resetAnchor || anchors.length !== 1 || profileChanged;
	if (shouldReset) {
		for (const anchor of anchors) {
			await run(
				"git",
				["notes", `--ref=${ANCHOR_REF}`, "remove", anchor.targetObject],
				{ cwd: repo, stdio: "pipe", allowFailure: true },
			);
		}
		const metadata = JSON.stringify({
			schemaVersion: 1,
			commitSha: sha,
			createdAt: new Date().toISOString(),
			reason:
				reason.trim() ||
				(profileChanged && anchorResult
					? "profile-fingerprint-change"
					: "initial-anchor"),
		});
		await run(
			"git",
			["notes", `--ref=${ANCHOR_REF}`, "add", "-f", "-m", metadata, sha],
			{ cwd: repo, stdio: "pipe" },
		);
	}

	await run(
		"git",
		["push", "origin", `refs/notes/${RESULT_REF}`, `refs/notes/${ANCHOR_REF}`],
		{ cwd: repo, stdio: "inherit" },
	);
	return { anchorReset: shouldReset };
}

export async function listPerformanceHistory(repo, limit = 20) {
	await fetchPerformanceNotes(repo);
	const log = await run(
		"git",
		[
			"log",
			"--first-parent",
			`--max-count=${limit}`,
			"--format=%H",
			"origin/main",
		],
		{ cwd: repo, stdio: "pipe" },
	);
	const results = [];
	for (const sha of log.stdout.split("\n").filter(Boolean)) {
		const result = await readNote(repo, RESULT_REF, sha);
		if (result) results.push(result);
	}
	return results;
}
