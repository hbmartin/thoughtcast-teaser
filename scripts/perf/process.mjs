import { spawn } from "node:child_process";
import net from "node:net";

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
	// pnpm is a .cmd shim on Windows and only resolves through a shell; on
	// POSIX a detached group lets stopServer signal the whole pnpm→server tree
	return spawn("pnpm", ["start"], {
		cwd,
		env: {
			...process.env,
			NODE_ENV: "production",
			HOST: "127.0.0.1",
			PORT: String(port),
		},
		stdio: "inherit",
		shell: process.platform === "win32",
		detached: process.platform !== "win32",
	});
}

function hasExited(child) {
	return child.exitCode !== null || child.signalCode !== null;
}

function serverExitError(child) {
	const detail =
		child.exitCode !== null
			? `code ${child.exitCode}`
			: `signal ${child.signalCode ?? "unknown"}`;
	return new Error(`server exited before becoming ready (${detail})`);
}

async function fetchBeforeDeadline(url, timeout, child) {
	if (child && hasExited(child)) throw serverExitError(child);
	const controller = new AbortController();
	let childFailure = null;
	const onExit = () => {
		childFailure = serverExitError(child);
		controller.abort();
	};
	if (child) child.once("exit", onExit);
	const timer = setTimeout(() => controller.abort(), timeout);
	try {
		return await fetch(url, { signal: controller.signal });
	} catch (error) {
		if (childFailure) throw childFailure;
		throw error;
	} finally {
		clearTimeout(timer);
		if (child) child.removeListener("exit", onExit);
	}
}

export async function waitForServer(url, timeout = 30_000, child = null) {
	const deadline = Date.now() + timeout;
	let lastError;
	while (Date.now() < deadline) {
		try {
			const response = await fetchBeforeDeadline(
				url,
				Math.max(1, deadline - Date.now()),
				child,
			);
			// the body is never read; cancel to release the keep-alive socket
			await response.body?.cancel();
			if (response.ok) return;
			lastError = new Error(`server returned ${response.status}`);
		} catch (error) {
			if (child && hasExited(child)) throw serverExitError(child);
			lastError = error;
		}
		const remaining = deadline - Date.now();
		if (remaining > 0) {
			await new Promise((resolve) =>
				setTimeout(resolve, Math.min(200, remaining)),
			);
		}
	}
	throw new Error(
		`server did not become ready: ${lastError?.message ?? "timeout"}`,
	);
}

export async function startReadyServer(
	cwd,
	{ port = null, attempts = 3, timeout = 30_000 } = {},
) {
	if (port !== null && (!Number.isInteger(port) || port <= 0)) {
		throw new Error(`invalid server port: ${port}`);
	}
	if (!Number.isInteger(attempts) || attempts < 1) {
		throw new Error(`invalid server start attempts: ${attempts}`);
	}
	let lastError = null;
	for (let attempt = 1; attempt <= attempts; attempt++) {
		const candidatePort = port ?? (await getFreePort());
		const url = `http://127.0.0.1:${candidatePort}/`;
		const child = startServer(cwd, candidatePort);
		try {
			await waitForServer(url, timeout, child);
			return { child, port: candidatePort, url };
		} catch (error) {
			const exitedEarly = hasExited(child);
			await stopServerBestEffort(child);
			lastError = error;
			if (port !== null || !exitedEarly) throw error;
		}
	}
	throw new Error(
		`server failed to bind after ${attempts} attempts: ${lastError?.message ?? "unknown error"}`,
	);
}

function signalGroup(pid, signal, killProcess = process.kill) {
	try {
		killProcess(-pid, signal);
		return true;
	} catch (error) {
		if (error?.code === "ESRCH") {
			// Every process in the group is already gone.
			return false;
		}
		throw error;
	}
}

async function waitForGroupExit(pid, timeout, killProcess) {
	const deadline = Date.now() + timeout;
	while (signalGroup(pid, 0, killProcess)) {
		if (Date.now() >= deadline) return false;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	return true;
}

export async function stopServer(
	child,
	{ gracePeriodMs = 5_000, killProcess = process.kill } = {},
) {
	if (!child || !Number.isInteger(child.pid)) return;
	if (process.platform === "win32") {
		if (hasExited(child)) return;
		const exited = new Promise((resolve) => child.once("exit", resolve));
		// Windows has no process groups; taskkill /t fells the pnpm→server tree
		await run("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
			stdio: "ignore",
			allowFailure: true,
		});
		let fallbackTimer;
		await Promise.race([
			exited,
			new Promise((resolve) => {
				fallbackTimer = setTimeout(resolve, gracePeriodMs);
			}),
		]);
		clearTimeout(fallbackTimer);
		if (!hasExited(child)) {
			child.kill("SIGKILL");
			await exited;
		}
		return;
	}
	// Signal the whole detached group even when the pnpm wrapper has already
	// exited: the server grandchild shares the group and may still hold the port.
	const exited = hasExited(child)
		? null
		: new Promise((resolve) => child.once("exit", resolve));
	if (!signalGroup(child.pid, "SIGTERM", killProcess)) return;
	if (exited) {
		let gracefulTimeout;
		await Promise.race([
			exited,
			new Promise((resolve) => {
				gracefulTimeout = setTimeout(resolve, gracePeriodMs);
			}),
		]);
		clearTimeout(gracefulTimeout);
	} else {
		await waitForGroupExit(child.pid, gracePeriodMs, killProcess);
	}
	const groupSurvivedTerm = signalGroup(child.pid, 0, killProcess);
	if (groupSurvivedTerm) {
		signalGroup(child.pid, "SIGKILL", killProcess);
	}
	if (exited && !hasExited(child)) await exited;
	if (
		groupSurvivedTerm &&
		!(await waitForGroupExit(child.pid, gracePeriodMs, killProcess))
	) {
		throw new Error(
			`server process group ${child.pid} survived SIGKILL for ${gracePeriodMs}ms`,
		);
	}
}

export async function stopServerBestEffort(child, options) {
	try {
		await stopServer(child, options);
	} catch (error) {
		console.error(`server cleanup failed: ${error.message}`);
	}
}

export function argumentValue(args, name, fallback = null) {
	const index = args.indexOf(`--${name}`);
	return index >= 0 ? args[index + 1] : fallback;
}
