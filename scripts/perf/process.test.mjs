import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { startReadyServer, stopServer, waitForServer } from "./process.mjs";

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
	await stopServer({ exitCode: null, signalCode: "SIGTERM" });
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
