import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";

export function run(command, args, options = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, {
			cwd: options.cwd,
			env: { ...process.env, ...options.env },
			stdio: options.stdio ?? "inherit",
		});
		let stdout = "";
		let stderr = "";
		if (options.stdio === "pipe") {
			child.stdout.on("data", (chunk) => {
				stdout += chunk;
			});
			child.stderr.on("data", (chunk) => {
				stderr += chunk;
			});
		}
		child.on("error", reject);
		child.on("exit", (code) => {
			if (code === 0 || options.allowFailure) {
				resolve({ code, stdout: stdout.trim(), stderr: stderr.trim() });
			} else {
				reject(
					new Error(
						`${command} ${args.join(" ")} failed (${code})${stderr ? `: ${stderr}` : ""}`,
					),
				);
			}
		});
	});
}

export async function getFreePort() {
	return new Promise((resolve, reject) => {
		const server = net.createServer();
		server.unref();
		server.on("error", reject);
		server.listen(0, "127.0.0.1", () => {
			const address = server.address();
			const port = typeof address === "object" && address ? address.port : null;
			server.close(() =>
				port ? resolve(port) : reject(new Error("no free port")),
			);
		});
	});
}

export function startServer(cwd, port) {
	const nextExecutable = path.join(
		cwd,
		"node_modules",
		"next",
		"dist",
		"bin",
		"next",
	);
	return spawn(
		process.execPath,
		[nextExecutable, "start", "-p", String(port)],
		{
			cwd,
			env: { ...process.env, NODE_ENV: "production" },
			stdio: "inherit",
			detached: process.platform !== "win32",
		},
	);
}

export async function waitForServer(url, timeout = 30_000) {
	const deadline = Date.now() + timeout;
	let lastError;
	while (Date.now() < deadline) {
		try {
			const response = await fetch(url);
			if (response.ok) return;
			lastError = new Error(`server returned ${response.status}`);
		} catch (error) {
			lastError = error;
		}
		await new Promise((resolve) => setTimeout(resolve, 200));
	}
	throw new Error(
		`server did not become ready: ${lastError?.message ?? "timeout"}`,
	);
}

export async function stopServer(child) {
	if (!child || child.exitCode !== null) return;
	const exited = new Promise((resolve) => child.once("exit", resolve));
	try {
		if (process.platform === "win32") child.kill("SIGTERM");
		else process.kill(-child.pid, "SIGTERM");
	} catch {}
	await Promise.race([
		exited,
		new Promise((resolve) => setTimeout(resolve, 5_000)),
	]);
	if (child.exitCode === null) {
		try {
			if (process.platform === "win32") child.kill("SIGKILL");
			else process.kill(-child.pid, "SIGKILL");
		} catch {}
	}
}

export function argumentValue(args, name, fallback = null) {
	const index = args.indexOf(`--${name}`);
	return index >= 0 ? args[index + 1] : fallback;
}
