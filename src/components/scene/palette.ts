export const COLORS = {
	background: "#0b0e11",
	// Chaotic input ribbons (electric blue / white / orange / magenta)
	ribbons: ["#4db8ff", "#ffffff", "#ff9a3c", "#ff4dd2", "#7ae0ff", "#ffc46b"],
	// Ordered output spectrum, top to bottom (violet -> orange)
	spectrum: [
		"#a855f7",
		"#6366f1",
		"#3b82f6",
		"#2dd4bf",
		"#4ade80",
		"#facc15",
		"#fb923c",
	],
	rippleGold: "#e8c37a",
	rippleCyan: "#6fe0d8",
	helixGold: "#ffd27a",
	helixCyan: "#7ae0ff",
	node: "#dfe8f2",
	star: "#cfe0ff",
} as const;

// Time the scene is frozen at when prefers-reduced-motion is set —
// picked so ribbons, beams and rings are mid-bloom.
export const FROZEN_T = 3.0;

const PERIOD = 2.4;

// Shared heartbeat: a double thump per period, 0..1.
// Every element samples this so the whole scene breathes in sync.
export function pulse(t: number): number {
	const p = ((t % PERIOD) + PERIOD) % PERIOD / PERIOD;
	const thump = (center: number, width: number) =>
		Math.exp(-((p - center) * (p - center)) / width);
	return Math.min(1, 0.12 + 0.88 * thump(0.1, 0.003) + 0.5 * thump(0.28, 0.004));
}
