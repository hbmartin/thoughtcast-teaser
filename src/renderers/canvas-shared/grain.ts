import { mulberry32 } from "~/lib/scene/prng";

/** Animated film grain from pre-rendered noise tiles. The tiles are built
 * once (the only putImageData in the pipeline); per frame we only cycle a
 * repeating pattern with 'overlay' compositing — no allocation, no pixel
 * pushing. */

const TILE = 256;
const TILE_COUNT = 3;
const CADENCE_HZ = 18;
/** noise amplitude around mid-gray, out of 255 */
const AMP = 18;

export interface Grain {
	draw(ctx: CanvasRenderingContext2D, t: number, w: number, h: number): void;
}

/** @param target the context the patterns will be drawn into
 *  @param alpha overlay strength */
export function createGrain(
	target: CanvasRenderingContext2D,
	alpha = 0.08,
): Grain {
	const patterns: CanvasPattern[] = [];
	for (let i = 0; i < TILE_COUNT; i++) {
		const tile = document.createElement("canvas");
		tile.width = TILE;
		tile.height = TILE;
		const tc = tile.getContext("2d");
		if (!tc) continue;
		const img = tc.createImageData(TILE, TILE);
		const rand = mulberry32(0x9e3779b9 + i * 7919);
		const data = img.data;
		for (let p = 0; p < data.length; p += 4) {
			const v = 128 + Math.round((rand() * 2 - 1) * AMP);
			data[p] = v;
			data[p + 1] = v;
			data[p + 2] = v;
			data[p + 3] = 255;
		}
		tc.putImageData(img, 0, 0);
		const pattern = target.createPattern(tile, "repeat");
		if (pattern) patterns.push(pattern);
	}

	return {
		draw(ctx, t, w, h) {
			if (patterns.length === 0) return;
			const tick = Math.floor(t * CADENCE_HZ);
			const pattern = patterns[tick % patterns.length];
			// shift the tile origin each tick so the pattern never sits still
			const ox = (tick * 97) % TILE;
			const oy = (tick * 31) % TILE;
			ctx.save();
			ctx.globalCompositeOperation = "overlay";
			ctx.globalAlpha = alpha;
			ctx.translate(-ox, -oy);
			ctx.fillStyle = pattern;
			ctx.fillRect(0, 0, w + ox, h + oy);
			ctx.restore();
		},
	};
}
