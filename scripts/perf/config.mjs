export const BENCHMARK_SCHEMA_VERSION = 1;
export const BENCHMARK_PROFILE_VERSION = 1;
export const CHROME_BUILD_ID = "151.0.7922.47";
export const DEFAULT_TIMEOUT_MS = 15_000;

export const PERFORMANCE_PROFILES = {
	mobile: {
		name: "mobile",
		gate: true,
		width: 390,
		height: 844,
		deviceScaleFactor: 3,
		isMobile: true,
		hasTouch: true,
		cpuThrottling: 4,
		network: "Fast 4G",
		runs: 7,
	},
	desktop: {
		name: "desktop",
		gate: false,
		width: 1440,
		height: 900,
		deviceScaleFactor: 2,
		isMobile: false,
		hasTouch: false,
		cpuThrottling: null,
		network: null,
		runs: 5,
	},
};

export const GATED_PROFILES = Object.entries(PERFORMANCE_PROFILES)
	.filter(([, profile]) => profile.gate)
	.map(([name]) => name);

// compareResults iterates only gated profiles, so an empty list would make
// the CI regression gate pass unconditionally without any signal
if (GATED_PROFILES.length === 0) {
	throw new Error("at least one performance profile must set gate: true");
}

export const REQUIRED_MARKS = [
	"thoughtcast:renderer-module:start",
	"thoughtcast:renderer-module:end",
	"thoughtcast:scene-init:start",
	"thoughtcast:fonts:start",
	"thoughtcast:fonts:gate-end",
	"thoughtcast:renderer-init:start",
	"thoughtcast:renderer-init:end",
	"thoughtcast:renderer-resize:end",
	"thoughtcast:asset:response:/scene/machine-pen.webp",
	"thoughtcast:asset:decoded:/scene/machine-pen.webp",
	"thoughtcast:scene:first-frame",
	"thoughtcast:scene:fade-start",
	"thoughtcast:scene:fully-visible",
];

export const MARK_ORDER = [
	"thoughtcast:renderer-module:start",
	"thoughtcast:renderer-module:end",
	"thoughtcast:scene-init:start",
	"thoughtcast:renderer-init:end",
	"thoughtcast:renderer-resize:end",
	"thoughtcast:scene:first-frame",
	"thoughtcast:scene:fade-start",
	"thoughtcast:scene:fully-visible",
];

export const GATED_METRICS = ["firstCompleteFrame", "fullyVisible"];

export const PR_THRESHOLD = {
	percent: 0.15,
	milliseconds: 150,
};

export const ANCHOR_THRESHOLD = {
	percent: 0.25,
	milliseconds: 300,
};
