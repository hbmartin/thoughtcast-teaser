import { hash1 } from "./prng";
import type { DropState } from "./types";

/** Ink-drop state machine. The nib tip nearly touches the ripple center in
 * the reference (7 source px apart), so the "fall" is a brief slip rather
 * than a long descent: bead swells at the tip, necks, slips into the surface,
 * impact flash -> crest. Deterministic: cycle i has period 6.5 + 1.5*hash(i). */

const GROW = 2.2;
const NECK = 0.25;
const FALL = 0.15;
const IMPACT = 0.15;
const FALL_DIST = 9; // source px
const MAX_RADIUS = 5; // source px

const easeOutCubic = (x: number) => 1 - (1 - x) ** 3;

export function createInk(onImpact: (strength: number) => void): {
	state: DropState;
	update(t: number): void;
} {
	const state: DropState = {
		phase: "rest",
		y: 0,
		radius: 0,
		scaleX: 1,
		scaleY: 1,
		alpha: 0,
		flash: 0,
	};

	let cycleIndex = 0;
	let cycleStart = 0;
	let impactFired = false;
	let flashAt = Number.NEGATIVE_INFINITY;
	let lastT = Number.NEGATIVE_INFINITY;

	const period = (i: number) => 6.5 + 1.5 * hash1(i + 7.13);

	return {
		state,
		update(t) {
			// time ran backwards (reduced-motion replay restart): reset so every
			// replay of the same window fires the same impacts
			if (t < lastT) {
				cycleIndex = 0;
				cycleStart = 0;
				impactFired = false;
				flashAt = Number.NEGATIVE_INFINITY;
			}
			lastT = t;
			while (t - cycleStart >= period(cycleIndex)) {
				cycleStart += period(cycleIndex);
				cycleIndex++;
				impactFired = false;
			}
			const tau = t - cycleStart;

			if (tau < GROW) {
				state.phase = "grow";
				state.radius = MAX_RADIUS * easeOutCubic(tau / GROW);
				state.y = 0;
				state.scaleX = 1;
				state.scaleY = 1;
				state.alpha = Math.min(tau / 0.4, 1);
			} else if (tau < GROW + NECK) {
				const k = (tau - GROW) / NECK;
				state.phase = "neck";
				state.radius = MAX_RADIUS;
				state.y = 2 * k;
				state.scaleX = 1 - 0.2 * k * k;
				state.scaleY = 1 + 0.35 * k * k;
				state.alpha = 1;
			} else if (tau < GROW + NECK + FALL) {
				const k = (tau - GROW - NECK) / FALL;
				state.phase = "fall";
				state.radius = MAX_RADIUS;
				state.y = 2 + (FALL_DIST - 2) * k * k;
				state.scaleX = 0.85;
				state.scaleY = 1.15;
				state.alpha = 1;
			} else if (tau < GROW + NECK + FALL + IMPACT) {
				const k = (tau - GROW - NECK - FALL) / IMPACT;
				if (!impactFired) {
					impactFired = true;
					flashAt = t;
					onImpact(1.6);
				}
				state.phase = "impact";
				state.radius = MAX_RADIUS;
				state.y = FALL_DIST;
				state.scaleX = 1 + 0.5 * k;
				state.scaleY = 0.45 + 0.55 * (1 - k);
				state.alpha = 1 - k;
			} else {
				state.phase = "rest";
				state.radius = 0;
				state.alpha = 0;
			}

			state.flash = Math.exp(-(t - flashAt) / 0.3);
		},
	};
}
