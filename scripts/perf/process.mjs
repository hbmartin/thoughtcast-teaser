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
	return spawn("pnpm", ["start"], {
		cwd,
		env: {
			...process.env,
			NODE_ENV: "production",
			HOST: "127.0.0.1",
			PORT: String(port),
		},
		stdio: "inherit",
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
			await stopServer(child);
			lastError = error;
			if (port !== null || !exitedEarly) throw error;
		}
	}
	throw new Error(
		`server failed to bind after ${attempts} attempts: ${lastError?.message ?? "unknown error"}`,
	);
}

export async function stopServer(child) {
	if (!child || hasExited(child)) return;
	const exited = new Promise((resolve) => child.once("exit", resolve));
	try {
		if (process.platform === "win32") child.kill("SIGTERM");
		else process.kill(-child.pid, "SIGTERM");
	} catch (error) {
		if (!hasExited(child)) throw error;
	}
	let gracefulTimeout;
	await Promise.race([
		exited,
		new Promise((resolve) => {
			gracefulTimeout = setTimeout(resolve, 5_000);
		}),
	]);
	clearTimeout(gracefulTimeout);
	if (!hasExited(child)) {
		try {
			if (process.platform === "win32") child.kill("SIGKILL");
			else process.kill(-child.pid, "SIGKILL");
		} catch (error) {
			if (!hasExited(child)) throw error;
		}
		await exited;
	}
}

export function argumentValue(args, name, fallback = null) {
	const index = args.indexOf(`--${name}`);
	return index >= 0 ? args[index + 1] : fallback;
}
