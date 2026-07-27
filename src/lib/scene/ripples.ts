import { hash1 } from "./prng";
import type { Crest } from "./types";

/** Traveling luminance crests over the static ring plate. Geometry never
 * spawns — crests brighten existing engraved rings as they pass.
 *
 * Three deterministic sources keep the water alive: drop impacts (via
 * spawn), a delayed echo ring per impact, and low-strength ambient crests
 * on their own hash-varied schedule between drops. */

const MAX_CRESTS = 4;
/** per-crest travel time range, seconds (all expire within a 4 s replay) */
const TRAVEL_MIN = 3.0;
const TRAVEL_VAR = 0.8;
const ECHO_DELAY = 0.55;
const ECHO_STRENGTH = 0.45;
const AMBIENT_START = 1.1;

const ambientPeriod = (j: number) => 2.4 + 1.4 * hash1(j * 1.91 + 4.7);
const ambientStrength = (j: number) => 0.35 + 0.25 * hash1(j * 3.31 + 1.3);

export function createRipples(): {
	crests: Crest[];
	spawn(strength: number): void;
	update(dt: number, t: number): void;
} {
	const crests: Crest[] = [];
	const echoes: { in: number; strength: number }[] = [];
	let spawnIndex = 0;
	let ambientJ = 0;
	let ambientAt = AMBIENT_START;
	let lastT = Number.NEGATIVE_INFINITY;

	const push = (strength: number) => {
		if (crests.length >= MAX_CRESTS) crests.shift();
		const travel = TRAVEL_MIN + TRAVEL_VAR * hash1(spawnIndex * 2.17 + 0.7);
		crests.push({
			r: 0,
			strength,
			life: 1,
			speed: 1 / travel,
			tint: (spawnIndex % 2) as 0 | 1,
		});
		spawnIndex++;
	};

	return {
		crests,
		spawn(strength) {
			push(strength);
			echoes.push({ in: ECHO_DELAY, strength: strength * ECHO_STRENGTH });
		},
		update(dt, t) {
			// time ran backwards: a reduced-motion replay restarted — reset so
			// every replay of the same window produces identical frames
			if (t < lastT) {
				crests.length = 0;
				echoes.length = 0;
				spawnIndex = 0;
				ambientJ = 0;
				ambientAt = AMBIENT_START;
			}
			lastT = t;

			while (t >= ambientAt) {
				push(ambientStrength(ambientJ));
				ambientAt += ambientPeriod(ambientJ);
				ambientJ++;
			}

			for (let i = echoes.length - 1; i >= 0; i--) {
				echoes[i].in -= dt;
				if (echoes[i].in <= 0) {
					push(echoes[i].strength);
					echoes.splice(i, 1);
				}
			}

			for (let i = crests.length - 1; i >= 0; i--) {
				const c = crests[i];
				c.r += dt * c.speed;
				c.life = 1 - c.r;
				if (c.r >= 1) crests.splice(i, 1);
			}
		},
	};
}
