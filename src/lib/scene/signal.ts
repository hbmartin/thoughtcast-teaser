import { hash1, vnoise1 } from "./prng";
import type { SignalState } from "./types";

export const SIGNAL_SAMPLES = 256;

export interface SignalParams {
	/** ripple/waveform center as fraction of viewport width */
	centerU: number;
	/** secondary cluster offsets from center, fraction of viewport width */
	clusterOffsetsU: number[];
	/** gaussian width of the main cluster, fraction of viewport width */
	sigmaU: number;
	/** pointer x as fraction of viewport width, or null when inactive */
	pointerU: number | null;
}

export function createSignal(): {
	state: SignalState;
	update(t: number, p: SignalParams): void;
} {
	const state: SignalState = {
		bars: new Float32Array(SIGNAL_SAMPLES),
		line: new Float32Array(SIGNAL_SAMPLES),
		lift: new Float32Array(SIGNAL_SAMPLES),
		samples: SIGNAL_SAMPLES,
	};

	const gauss = (d: number, sigma: number) =>
		Math.exp(-(d * d) / (2 * sigma * sigma));

	return {
		state,
		update(t, p) {
			for (let i = 0; i < SIGNAL_SAMPLES; i++) {
				const u = (i + 0.5) / SIGNAL_SAMPLES;
				const du = u - p.centerU;

				// Bar envelope: dense center mound + secondary clusters + low
				// left-side activity, like the reference's seismograph reading.
				let env = gauss(du, p.sigmaU) * 1.0;
				for (let c = 0; c < p.clusterOffsetsU.length; c++) {
					env +=
						gauss(du - p.clusterOffsetsU[c], p.sigmaU * 1.4) * (0.5 - c * 0.15);
				}
				env += gauss(du + p.clusterOffsetsU[0] * 1.6, p.sigmaU * 2.2) * 0.18;
				env = Math.min(env, 1);

				// Slow evolution: noise field sampled with time as domain shift.
				const texture =
					0.72 + 0.28 * vnoise1(u * 90 + t * 0.16 + hash1(i) * 3.0);
				const breathe = 1 + 0.05 * Math.sin(t * 0.5 + hash1(i * 3.7) * 6.28);

				let lift = 0;
				if (p.pointerU !== null) {
					lift = gauss(u - p.pointerU, 0.05);
				}
				state.lift[i] = lift;
				state.bars[i] = env * texture * breathe * (1 + 0.25 * lift);

				// Graph line: two octaves, scrolling through a fixed noise field.
				const y1 = vnoise1(u * 14 + t * 0.028) * 2 - 1;
				const y2 = vnoise1(u * 47 + t * 0.06 + 13.7) * 2 - 1;
				state.line[i] = y1 * 0.62 + y2 * 0.38;
			}
		},
	};
}
