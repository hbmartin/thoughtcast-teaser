import { access } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Browser, computeExecutablePath, install } from "@puppeteer/browsers";
import puppeteer, { PredefinedNetworkConditions } from "puppeteer-core";
import {
	BENCHMARK_PROFILE_VERSION,
	BENCHMARK_SCHEMA_VERSION,
	CHROME_BUILD_ID,
	DEFAULT_TIMEOUT_MS,
	MARK_ORDER,
	REQUIRED_MARKS,
} from "./config.mjs";
import { aggregateSamples, profileFingerprint } from "./stats.mjs";

const PERF_PREFIX = "thoughtcast:";

export function chromeLaunchArgs({
	disableSandbox = process.env.PERF_CHROME_NO_SANDBOX === "true",
} = {}) {
	const args = ["--hide-scrollbars", "--disable-dev-shm-usage", "--enable-gpu"];
	if (disableSandbox) {
		args.push("--no-sandbox", "--disable-setuid-sandbox");
	}
	return args;
}

export async function ensurePinnedChrome() {
	if (process.env.PERF_CHROME_PATH) {
		await access(process.env.PERF_CHROME_PATH);
		return process.env.PERF_CHROME_PATH;
	}
	const cacheDir =
		process.env.PERF_BROWSER_CACHE_DIR ??
		path.join(os.homedir(), ".cache", "thoughtcast-performance");
	const options = {
		browser: Browser.CHROMEHEADLESSSHELL,
		buildId: CHROME_BUILD_ID,
		cacheDir,
	};
	const executablePath = computeExecutablePath(options);
	try {
		await access(executablePath);
		return executablePath;
	} catch {
		const installed = await install({
			...options,
			downloadProgressCallback: "default",
		});
		return installed.executablePath;
	}
}

async function configurePage(page, profile) {
	await page.setViewport({
		width: profile.width,
		height: profile.height,
		deviceScaleFactor: profile.deviceScaleFactor,
		isMobile: profile.isMobile,
		hasTouch: profile.hasTouch,
	});
	await page.emulateMediaFeatures([
		{ name: "prefers-reduced-motion", value: "no-preference" },
	]);
	const client = await page.createCDPSession();
	await client.send("Network.enable");
	await client.send("Network.setCacheDisabled", { cacheDisabled: true });
	if (profile.cpuThrottling) {
		await page.emulateCPUThrottling(profile.cpuThrottling);
	}
	if (profile.network) {
		await page.emulateNetworkConditions(
			PredefinedNetworkConditions[profile.network],
		);
	}
	await page.evaluateOnNewDocument(() => {
		globalThis.__thoughtcastPerformance = { longTasks: [], lcp: null };
		try {
			new PerformanceObserver((list) => {
				for (const entry of list.getEntries()) {
					globalThis.__thoughtcastPerformance.longTasks.push({
						startTime: entry.startTime,
						duration: entry.duration,
					});
				}
			}).observe({ type: "longtask", buffered: true });
		} catch {}
		try {
			new PerformanceObserver((list) => {
				const entries = list.getEntries();
				const last = entries.at(-1);
				if (last) {
					globalThis.__thoughtcastPerformance.lcp = {
						startTime: last.startTime,
						size: last.size,
					};
				}
			}).observe({ type: "largest-contentful-paint", buffered: true });
		} catch {}
	});
}

function attachErrorCollectors(page, errors) {
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(`console: ${message.text()}`);
	});
	page.on("pageerror", (error) => errors.push(`page: ${error.message}`));
	page.on("requestfailed", (request) => {
		errors.push(
			`request: ${request.url()} (${request.failure()?.errorText ?? "failed"})`,
		);
	});
}

function validateEntries(sample) {
	const errors = [...sample.errors];
	if (sample.legacyBaseline) {
		if (sample.canvasPixelChecksum <= 0) {
			errors.push("legacy canvas did not contain a complete rendered frame");
		}
		return errors;
	}
	const marks = new Map(
		sample.entries.marks.map((entry) => [entry.name, entry]),
	);
	for (const required of REQUIRED_MARKS) {
		const count = sample.entries.marks.filter(
			(entry) => entry.name === required,
		).length;
		if (count !== 1)
			errors.push(`${required} expected once, observed ${count}`);
	}
	for (let index = 1; index < MARK_ORDER.length; index++) {
		const previous = marks.get(MARK_ORDER[index - 1]);
		const current = marks.get(MARK_ORDER[index]);
		if (previous && current && current.startTime < previous.startTime) {
			errors.push(`${current.name} occurred before ${previous.name}`);
		}
	}
	if (sample.sceneState !== "visible") {
		errors.push(`scene ended in ${sample.sceneState ?? "unknown"} state`);
	}
	if (sample.canvasPixelChecksum <= 0) {
		errors.push("canvas did not contain a complete rendered frame");
	}
	return errors;
}

function resourceKind(entry) {
	const pathname = new URL(entry.name).pathname;
	if (entry.initiatorType === "navigation") return "document";
	if (entry.initiatorType === "script" || pathname.endsWith(".js"))
		return "javascript";
	if (
		entry.initiatorType === "css" ||
		(entry.initiatorType === "link" && pathname.endsWith(".css"))
	)
		return "css";
	if (pathname.match(/\.(woff2?|ttf|otf)$/)) return "font";
	if (
		entry.initiatorType === "img" ||
		pathname.match(/\.(png|jpe?g|webp|avif|svg)$/)
	)
		return "image";
	return "other";
}

function summarizeResources(entries) {
	const groups = {};
	for (const entry of entries) {
		const kind = resourceKind(entry);
		groups[kind] ??= { requests: 0, transferSize: 0, decodedBodySize: 0 };
		groups[kind].requests++;
		groups[kind].transferSize += entry.transferSize ?? 0;
		groups[kind].decodedBodySize += entry.decodedBodySize ?? 0;
	}
	return {
		entries,
		groups,
		totalRequests: entries.length,
		totalTransferSize: entries.reduce(
			(total, entry) => total + (entry.transferSize ?? 0),
			0,
		),
		totalDecodedBodySize: entries.reduce(
			(total, entry) => total + (entry.decodedBodySize ?? 0),
			0,
		),
	};
}

function findMark(marks, name) {
	return marks.find((entry) => entry.name === name)?.startTime ?? null;
}

export async function collectSample({
	browser,
	url,
	profile,
	sampleNumber,
	timeout = DEFAULT_TIMEOUT_MS,
	beforeNavigate,
	allowLegacy = false,
}) {
	const context = await browser.createBrowserContext();
	const errors = [];
	let raw = null;
	let legacyReadyObserved = null;
	let legacyFullyVisibleObserved = null;
	try {
		const page = await context.newPage();
		attachErrorCollectors(page, errors);
		await configurePage(page, profile);
		if (beforeNavigate) await beforeNavigate(page);
		await page.goto(url, { waitUntil: "domcontentloaded", timeout });
		await page.waitForFunction(
			() => {
				const canvas = document.querySelector("canvas");
				const state = canvas?.getAttribute("data-scene-state");
				if (state) return state === "visible" || state === "failed";
				return canvas?.classList.contains("opacity-100") ?? false;
			},
			{ timeout },
		);
		const readiness = await page.evaluate(() => {
			const canvas = document.querySelector("canvas");
			const state = canvas?.getAttribute("data-scene-state") ?? null;
			const parseTime = (value) => {
				const trimmed = value.trim();
				return trimmed.endsWith("ms")
					? Number.parseFloat(trimmed)
					: Number.parseFloat(trimmed) * 1_000;
			};
			const style = canvas ? getComputedStyle(canvas) : null;
			const durations = style?.transitionDuration.split(",").map(parseTime) ?? [
				0,
			];
			const delays = style?.transitionDelay.split(",").map(parseTime) ?? [0];
			return {
				legacy: !state && (canvas?.classList.contains("opacity-100") ?? false),
				observed: performance.now(),
				transitionMilliseconds: Math.max(
					...durations.map(
						(duration, index) => duration + (delays[index] ?? delays[0] ?? 0),
					),
				),
			};
		});
		if (readiness.legacy) {
			if (!allowLegacy) throw new Error("page has no scene timing contract");
			legacyReadyObserved = readiness.observed;
			legacyFullyVisibleObserved =
				readiness.observed + readiness.transitionMilliseconds;
			await new Promise((resolve) =>
				setTimeout(resolve, readiness.transitionMilliseconds + 100),
			);
		}
		raw = await page.evaluate((prefix) => {
			const navigation = performance.getEntriesByType("navigation")[0];
			const paints = Object.fromEntries(
				performance
					.getEntriesByType("paint")
					.map((entry) => [entry.name, entry.startTime]),
			);
			const marks = performance
				.getEntriesByType("mark")
				.filter((entry) => entry.name.startsWith(prefix))
				.map((entry) => ({
					name: entry.name,
					startTime: entry.startTime,
					detail: entry.detail ?? null,
				}));
			const measures = performance
				.getEntriesByType("measure")
				.filter((entry) => entry.name.startsWith(prefix))
				.map((entry) => ({
					name: entry.name,
					startTime: entry.startTime,
					duration: entry.duration,
				}));
			const resourceEntries = performance
				.getEntriesByType("resource")
				.map((entry) => ({
					name: entry.name,
					initiatorType: entry.initiatorType,
					startTime: entry.startTime,
					responseStart: entry.responseStart,
					responseEnd: entry.responseEnd,
					transferSize: entry.transferSize,
					decodedBodySize: entry.decodedBodySize,
				}));
			const resources = navigation
				? [
						{
							name: navigation.name,
							initiatorType: "navigation",
							startTime: navigation.startTime,
							responseStart: navigation.responseStart,
							responseEnd: navigation.responseEnd,
							transferSize: navigation.transferSize,
							decodedBodySize: navigation.decodedBodySize,
						},
						...resourceEntries,
					]
				: resourceEntries;
			const longTasks = globalThis.__thoughtcastPerformance?.longTasks ?? [];
			const canvas = document.querySelector("canvas");
			let canvasPixelChecksum = 0;
			try {
				const context = canvas?.getContext("2d");
				if (context && canvas) {
					for (let row = 0; row < 8; row++) {
						for (let column = 0; column < 8; column++) {
							const x = Math.floor(((column + 0.5) / 8) * canvas.width);
							const y = Math.floor(((row + 0.5) / 8) * canvas.height);
							const pixel = context.getImageData(x, y, 1, 1).data;
							canvasPixelChecksum += pixel[0] + pixel[1] + pixel[2] + pixel[3];
						}
					}
				}
			} catch {}
			return {
				navigation: navigation
					? {
							requestStart: navigation.requestStart,
							responseStart: navigation.responseStart,
							responseEnd: navigation.responseEnd,
							domContentLoaded: navigation.domContentLoadedEventEnd,
							load: navigation.loadEventEnd,
						}
					: null,
				paints,
				lcp: globalThis.__thoughtcastPerformance?.lcp ?? null,
				longTasks,
				marks,
				measures,
				resources,
				sceneState: canvas?.getAttribute("data-scene-state") ?? null,
				canvasPixelChecksum,
			};
		}, PERF_PREFIX);
		raw.legacyReadyObserved = legacyReadyObserved;
		raw.legacyFullyVisibleObserved = legacyFullyVisibleObserved;
	} catch (error) {
		errors.push(
			`benchmark: ${error instanceof Error ? error.message : String(error)}`,
		);
	} finally {
		await context.close();
	}

	if (!raw) {
		return {
			sample: sampleNumber,
			valid: false,
			errors,
			metrics: {},
			entries: { marks: [], measures: [] },
			resources: summarizeResources([]),
			sceneState: null,
			canvasPixelChecksum: 0,
			legacyBaseline: false,
		};
	}

	const longTaskTotal = raw.longTasks.reduce(
		(total, entry) => total + entry.duration,
		0,
	);
	const blockingTime = raw.longTasks.reduce(
		(total, entry) => total + Math.max(0, entry.duration - 50),
		0,
	);
	const metrics = {
		ttfb: raw.navigation
			? raw.navigation.responseStart - raw.navigation.requestStart
			: null,
		responseEnd: raw.navigation?.responseEnd ?? null,
		domContentLoaded: raw.navigation?.domContentLoaded ?? null,
		load: raw.navigation?.load ?? null,
		fcp: raw.paints["first-contentful-paint"] ?? null,
		lcp: raw.lcp?.startTime ?? null,
		rendererModuleEnd: findMark(raw.marks, "thoughtcast:renderer-module:end"),
		fontGateEnd: findMark(raw.marks, "thoughtcast:fonts:gate-end"),
		assetResponse: findMark(
			raw.marks,
			"thoughtcast:asset:response:/scene/machine-pen.webp",
		),
		assetDecoded: findMark(
			raw.marks,
			"thoughtcast:asset:decoded:/scene/machine-pen.webp",
		),
		rendererInitEnd: findMark(raw.marks, "thoughtcast:renderer-init:end"),
		rendererResizeEnd: findMark(raw.marks, "thoughtcast:renderer-resize:end"),
		firstCompleteFrame:
			findMark(raw.marks, "thoughtcast:scene:first-frame") ??
			raw.legacyReadyObserved,
		fadeStart: findMark(raw.marks, "thoughtcast:scene:fade-start"),
		fullyVisible:
			findMark(raw.marks, "thoughtcast:scene:fully-visible") ??
			raw.legacyFullyVisibleObserved,
		longTaskCount: raw.longTasks.length,
		longTaskTotal,
		blockingTime,
	};
	const sample = {
		sample: sampleNumber,
		valid: true,
		errors,
		metrics,
		entries: { marks: raw.marks, measures: raw.measures },
		resources: summarizeResources(raw.resources),
		sceneState: raw.sceneState,
		canvasPixelChecksum: raw.canvasPixelChecksum,
		legacyBaseline: raw.marks.length === 0 && raw.legacyReadyObserved !== null,
	};
	sample.errors = validateEntries(sample);
	sample.valid = sample.errors.length === 0;
	return sample;
}

async function collectWithRetry(options) {
	const attempts = [];
	for (let attempt = 1; attempt <= 2; attempt++) {
		const sample = await collectSample(options);
		if (sample.valid) return { sample, attempts };
		attempts.push({ attempt, errors: sample.errors });
	}
	return { sample: null, attempts };
}

export async function verifyFailureContract({ browser, url, profile }) {
	const sample = await collectSample({
		browser,
		url,
		profile: { ...profile, cpuThrottling: null, network: null },
		sampleNumber: "failure-contract",
		beforeNavigate: async (page) => {
			await page.setRequestInterception(true);
			page.on("request", (request) => {
				if (new URL(request.url()).pathname === "/scene/machine-pen.webp") {
					void request.abort("failed").catch(() => {});
				} else {
					void request.continue().catch(() => {});
				}
			});
		},
	});
	const failedMarkCount = sample.entries.marks.filter(
		(entry) => entry.name === "thoughtcast:scene:failed",
	).length;
	const firstFrameCount = sample.entries.marks.filter(
		(entry) => entry.name === "thoughtcast:scene:first-frame",
	).length;
	if (
		sample.sceneState !== "failed" ||
		failedMarkCount !== 1 ||
		firstFrameCount !== 0
	) {
		throw new Error(
			`failure contract did not produce failed/1/0 (got ${sample.sceneState}/${failedMarkCount}/${firstFrameCount})`,
		);
	}
}

export async function verifySlowFontContract({ browser, url, profile }) {
	const sample = await collectSample({
		browser,
		url,
		profile: { ...profile, cpuThrottling: null, network: null },
		sampleNumber: "slow-font-contract",
		beforeNavigate: async (page) => {
			await page.setRequestInterception(true);
			page.on("request", (request) => {
				if (new URL(request.url()).pathname.startsWith("/fonts/")) {
					setTimeout(() => {
						void request.continue().catch(() => {});
					}, 3_000);
				} else {
					void request.continue().catch(() => {});
				}
			});
		},
	});
	const mark = (name) =>
		sample.entries.marks.find((entry) => entry.name === name)?.startTime;
	const timeoutCount = sample.entries.marks.filter(
		(entry) => entry.name === "thoughtcast:fonts:timeout",
	).length;
	const lateReady = mark("thoughtcast:fonts:late-ready");
	const firstFrame = mark("thoughtcast:scene:first-frame");
	if (
		!sample.valid ||
		timeoutCount !== 1 ||
		!Number.isFinite(lateReady) ||
		!Number.isFinite(firstFrame) ||
		firstFrame >= lateReady
	) {
		throw new Error(
			`slow-font contract failed: ${JSON.stringify({ timeoutCount, firstFrame, lateReady, errors: sample.errors })}`,
		);
	}
}

export async function runBenchmark({
	targets,
	profiles,
	executablePath,
	verifyContractTarget = null,
	log = console.log,
}) {
	const warmupProfile = profiles.desktop ?? Object.values(profiles)[0];
	if (!warmupProfile)
		throw new Error("at least one performance profile is required");
	const contractProfile = profiles.mobile ?? warmupProfile;
	const browser = await puppeteer.launch({
		executablePath,
		headless: "shell",
		args: chromeLaunchArgs(),
	});
	try {
		const browserVersion = await browser.version();
		const toolchain = {
			chromeBuildId: process.env.PERF_CHROME_PATH
				? "PERF_CHROME_PATH override"
				: CHROME_BUILD_ID,
			browserVersion,
			nodeVersion: process.version,
			platform: `${process.platform}-${process.arch}`,
		};
		const results = Object.fromEntries(
			targets.map((target) => [
				target.name,
				{
					schemaVersion: BENCHMARK_SCHEMA_VERSION,
					profileVersion: BENCHMARK_PROFILE_VERSION,
					commitSha: target.commitSha,
					recordedAt: new Date().toISOString(),
					url: target.url,
					source: target.source ?? {},
					toolchain,
					available: true,
					profiles: {},
				},
			]),
		);

		for (const target of targets) {
			log(`warming ${target.name}`);
			const warm = await collectWithRetry({
				browser,
				url: target.url,
				profile: { ...warmupProfile, runs: 1 },
				sampleNumber: "warm-up",
				allowLegacy: target.allowLegacy ?? false,
			});
			if (!warm.sample) {
				if (target.optionalBaseline) {
					results[target.name].available = false;
					results[target.name].availabilityErrors = warm.attempts;
					log(`skipping unavailable optional baseline ${target.name}`);
					continue;
				}
				throw new Error(
					`warm-up failed for ${target.name}: ${JSON.stringify(warm.attempts)}`,
				);
			}
		}
		const activeTargets = targets.filter(
			(target) => results[target.name].available,
		);

		if (verifyContractTarget) {
			const target = targets.find((item) => item.name === verifyContractTarget);
			if (!target)
				throw new Error(`unknown contract target ${verifyContractTarget}`);
			log(`verifying failure contract for ${target.name}`);
			await verifyFailureContract({
				browser,
				url: target.url,
				profile: contractProfile,
			});
			log(`verifying slow-font contract for ${target.name}`);
			await verifySlowFontContract({
				browser,
				url: target.url,
				profile: contractProfile,
			});
		}

		for (const [profileName, profile] of Object.entries(profiles)) {
			const fingerprint = profileFingerprint({
				profileVersion: BENCHMARK_PROFILE_VERSION,
				browserVersion,
				nodeVersion: process.version,
				profile,
			});
			for (const target of activeTargets) {
				results[target.name].profiles[profileName] = {
					config: profile,
					fingerprint,
					samples: [],
					attemptFailures: [],
					summary: null,
				};
			}

			for (let sampleNumber = 1; sampleNumber <= profile.runs; sampleNumber++) {
				const orderedTargets =
					sampleNumber % 2 === 0 ? [...activeTargets].reverse() : activeTargets;
				for (const target of orderedTargets) {
					log(`${profileName} ${sampleNumber}/${profile.runs}: ${target.name}`);
					const collected = await collectWithRetry({
						browser,
						url: target.url,
						profile,
						sampleNumber,
						allowLegacy: target.allowLegacy ?? false,
					});
					const targetProfile = results[target.name].profiles[profileName];
					targetProfile.attemptFailures.push(...collected.attempts);
					if (collected.sample) targetProfile.samples.push(collected.sample);
				}
			}

			for (const target of activeTargets) {
				const targetProfile = results[target.name].profiles[profileName];
				targetProfile.summary = aggregateSamples(targetProfile.samples);
			}
		}
		return results;
	} finally {
		await browser.close();
	}
}
