import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadConfigFromFile } from "vite";
import {
	getFreePort,
	startReadyServer,
	stopServer,
	stopServerBestEffort,
	waitForServer,
} from "./process.mjs";

test("waitForServer bounds a stalled readiness response", async (t) => {
	const server = http.createServer(() => {});
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	t.after(
		() =>
			new Promise((resolve) => {
				server.closeAllConnections();
				server.close(resolve);
			}),
	);
	const address = server.address();
	assert.equal(typeof address, "object");
	const started = Date.now();
	await assert.rejects(
		waitForServer(`http://127.0.0.1:${address.port}/`, 100),
		/server did not become ready/,
	);
	assert.ok(Date.now() - started < 1_000);
});

test("stopServer recognizes a process that already exited by signal", async () => {
	const child = {
		pid: 123_456,
		exitCode: null,
		signalCode: "SIGTERM",
		once() {
			assert.fail("an exited child should not register an exit listener");
		},
	};
	await stopServer(child, {
		killProcess() {
			const error = new Error("process group is gone");
			error.code = "ESRCH";
			throw error;
		},
	});
});

test("stopServer surfaces process-group signaling errors", {
	skip: process.platform === "win32",
}, async () => {
	const error = new Error("operation not permitted");
	error.code = "EPERM";
	await assert.rejects(
		stopServer(
			{ pid: 123_456, exitCode: null, signalCode: "SIGTERM" },
			{
				killProcess() {
					throw error;
				},
			},
		),
		(candidate) => candidate === error,
	);
});

test("stopServerBestEffort logs cleanup failures without rejecting", {
	skip: process.platform === "win32",
}, async () => {
	const messages = [];
	const originalConsoleError = console.error;
	console.error = (message) => messages.push(message);
	try {
		await stopServerBestEffort(
			{ pid: 123_456, exitCode: null, signalCode: "SIGTERM" },
			{
				killProcess() {
					throw new Error("operation not permitted");
				},
			},
		);
	} finally {
		console.error = originalConsoleError;
	}
	assert.deepEqual(messages, [
		"server cleanup failed: operation not permitted",
	]);
});

test("stopServer reports a process group that survives SIGKILL", {
	skip: process.platform === "win32",
}, async () => {
	const signals = [];
	await assert.rejects(
		stopServer(
			{ pid: 123_456, exitCode: null, signalCode: "SIGTERM" },
			{
				gracePeriodMs: 0,
				killProcess(_pid, signal) {
					signals.push(signal);
				},
			},
		),
		/survived SIGKILL/,
	);
	assert.ok(signals.includes("SIGKILL"));
});

test("stopServer escalates to SIGKILL when SIGTERM is ignored", {
	skip: process.platform === "win32",
}, async (t) => {
	const child = spawn(
		process.execPath,
		[
			"-e",
			"process.on('SIGTERM', () => {}); setInterval(() => {}, 1000); console.log('up');",
		],
		{ stdio: ["ignore", "pipe", "inherit"], detached: true },
	);
	t.after(() => {
		try {
			process.kill(-child.pid, "SIGKILL");
		} catch {
			// already gone
		}
	});
	await new Promise((resolve) => child.stdout.once("data", resolve));
	await stopServer(child, { gracePeriodMs: 250 });
	assert.equal(child.signalCode, "SIGKILL");
});

test("stopServer signals surviving group members after the wrapper exits", {
	skip: process.platform === "win32",
}, async (t) => {
	const child = spawn(
		process.execPath,
		[
			"-e",
			`const { spawn } = require("node:child_process");
const grandchild = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000);"], { stdio: "ignore" });
process.stdout.write(String(grandchild.pid) + "\\n", () => process.exit(0));`,
		],
		{ stdio: ["ignore", "pipe", "inherit"], detached: true },
	);
	t.after(() => {
		try {
			process.kill(-child.pid, "SIGKILL");
		} catch {
			// already gone
		}
	});
	const grandchildPid = Number(
		await new Promise((resolve) =>
			child.stdout.once("data", (chunk) => resolve(chunk.toString())),
		),
	);
	assert.ok(Number.isInteger(grandchildPid) && grandchildPid > 0);
	await new Promise((resolve) => child.once("exit", resolve));
	await stopServer(child, { gracePeriodMs: 2_000 });
	const deadline = Date.now() + 2_000;
	let grandchildGone = false;
	while (Date.now() < deadline) {
		try {
			process.kill(grandchildPid, 0);
		} catch {
			grandchildGone = true;
			break;
		}
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
	assert.ok(grandchildGone, "orphaned grandchild should be terminated");
});

test("vite preview config honors the HOST/PORT contract startServer sets", async () => {
	const originalHost = process.env.HOST;
	const originalPort = process.env.PORT;
	process.env.HOST = "127.0.0.42";
	process.env.PORT = "49152";
	try {
		const loaded = await loadConfigFromFile(
			{ command: "serve", mode: "test" },
			fileURLToPath(new URL("../../vite.config.ts", import.meta.url)),
		);
		assert.ok(loaded, "vite.config.ts must load successfully");
		assert.equal(loaded.config.preview?.host, "127.0.0.42");
		assert.equal(loaded.config.preview?.port, 49_152);
		assert.equal(loaded.config.preview?.strictPort, true);
	} finally {
		if (originalHost === undefined) delete process.env.HOST;
		else process.env.HOST = originalHost;
		if (originalPort === undefined) delete process.env.PORT;
		else process.env.PORT = originalPort;
	}
});

test("startReadyServer does not retry when an explicit port is requested", async (t) => {
	const directory = await mkdtemp(
		path.join(os.tmpdir(), "thoughtcast-explicit-port-"),
	);
	t.after(() => rm(directory, { recursive: true, force: true }));
	await writeFile(
		path.join(directory, "package.json"),
		JSON.stringify({ scripts: { start: "node server.mjs" } }),
	);
	await writeFile(
		path.join(directory, "server.mjs"),
		`import { appendFile } from "node:fs/promises";
await appendFile(new URL("./attempts", import.meta.url), "x");
process.exit(1);
`,
	);
	const port = await getFreePort();
	await assert.rejects(
		startReadyServer(directory, { port, attempts: 3, timeout: 5_000 }),
		/exited before becoming ready/,
	);
	assert.equal(await readFile(path.join(directory, "attempts"), "utf8"), "x");
});

test("startReadyServer retries when the first server exits before binding", async (t) => {
	const directory = await mkdtemp(
		path.join(os.tmpdir(), "thoughtcast-start-ready-"),
	);
	t.after(() => rm(directory, { recursive: true, force: true }));
	await writeFile(
		path.join(directory, "package.json"),
		JSON.stringify({ scripts: { start: "node server.mjs" } }),
	);
	await writeFile(
		path.join(directory, "server.mjs"),
		`import { access, writeFile } from "node:fs/promises";
import http from "node:http";
const marker = new URL("./attempted", import.meta.url);
try {
	await access(marker);
} catch {
	await writeFile(marker, "failed once");
	process.exit(1);
}
http.createServer((_request, response) => response.end("ready")).listen(
	Number(process.env.PORT),
	process.env.HOST,
);
`,
	);
	const server = await startReadyServer(directory, {
		attempts: 2,
		timeout: 2_000,
	});
	try {
		const response = await fetch(server.url);
		assert.equal(await response.text(), "ready");
	} finally {
		await stopServer(server.child);
	}
});
