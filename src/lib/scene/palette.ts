import { ACCENTS } from "./constants";
import type { AccentState, Settings } from "./types";

function hexToRgb(hex: string): [number, number, number] {
	const n = Number.parseInt(hex.slice(1), 16);
	return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const GOLD = hexToRgb(ACCENTS.gold);
const TEAL = hexToRgb(ACCENTS.teal);

/** Resolves the accent toggle into a per-frame color+amount. Transitions
 * route through mono: fade out the old color, switch, fade in the new. */
export function createAccentResolver(): {
	state: AccentState;
	update(setting: Settings["accent"], dt: number): void;
} {
	const state: AccentState = {
		rgb: [...GOLD],
		rgb2: [...TEAL],
		mixed: false,
		amount: 0,
	};
	let shown: Settings["accent"] = 0;

	return {
		state,
		update(setting, dt) {
			const fade = dt / 1.2;
			if (setting !== shown && state.amount > 0.02) {
				state.amount = Math.max(0, state.amount - fade);
			} else if (setting !== shown) {
				shown = setting;
			} else if (setting === 0) {
				state.amount = Math.max(0, state.amount - fade);
			} else {
				state.amount = Math.min(1, state.amount + fade);
			}
			if (shown !== 0) {
				// mixed keeps gold as the primary; mixed-aware renderers pull
				// teal from rgb2, everything else stays single-tone gold
				const target = shown === 2 ? TEAL : GOLD;
				state.rgb[0] = target[0];
				state.rgb[1] = target[1];
				state.rgb[2] = target[2];
				state.mixed = shown === 3;
			}
		},
	};
}
