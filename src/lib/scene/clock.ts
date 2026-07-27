/** Pausable clock — visibility pauses must not cause time jumps. */
export interface Clock {
	now(): number;
	dt(): number;
	pause(): void;
	resume(): void;
}

export function createClock(): Clock {
	const t0 = performance.now();
	let offset = 0;
	let pausedAt: number | null = null;
	let last = 0;

	const raw = () => (performance.now() - t0) / 1000 - offset;

	return {
		now() {
			return pausedAt ?? raw();
		},
		dt() {
			const t = pausedAt ?? raw();
			const d = Math.min(t - last, 0.1);
			last = t;
			return Math.max(d, 0);
		},
		pause() {
			if (pausedAt === null) pausedAt = raw();
		},
		resume() {
			if (pausedAt !== null) {
				offset += raw() - pausedAt;
				pausedAt = null;
			}
		},
	};
}
