import type { Crest } from "./types";

/** Traveling luminance crests over the static ring plate. Geometry never
 * spawns — crests brighten existing engraved rings as they pass. */
const TRAVEL_SECONDS = 3.5;
const MAX_CRESTS = 2;

export function createRipples(): {
	crests: Crest[];
	spawn(strength: number): void;
	update(dt: number): void;
} {
	const crests: Crest[] = [];
	return {
		crests,
		spawn(strength) {
			if (crests.length >= MAX_CRESTS) crests.shift();
			crests.push({ r: 0, strength, life: 1 });
		},
		update(dt) {
			for (let i = crests.length - 1; i >= 0; i--) {
				const c = crests[i];
				c.r += dt / TRAVEL_SECONDS;
				c.life = 1 - c.r;
				if (c.r >= 1) crests.splice(i, 1);
			}
		},
	};
}
