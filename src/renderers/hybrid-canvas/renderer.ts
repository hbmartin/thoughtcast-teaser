import { INK_DARK, RIPPLE } from "~/lib/scene/constants";
import { hash1, hash2 } from "~/lib/scene/prng";
import { renderTextAtlas, type TextAtlas } from "~/lib/scene/text-layer";
import type {
	DropPhase,
	FrameState,
	Quality,
	Renderer,
	SceneLayout,
} from "~/lib/scene/types";
import {
	CREAM_CSS,
	creamAlpha,
	paintCenterSheen,
	paintChartGrid,
	paintFieldTicks,
	paintRingPlate,
	paintVignette,
} from "../canvas-shared/engraving";
import { createGrain, type Grain } from "../canvas-shared/grain";
import { createLayer, type Layer } from "../canvas-shared/layers";
import { loadMaskedMachine } from "../hybrid-shared/masked-machine";

/** Canvas 2D twin of the flagship hybrid-webgl scene, leaning into Canvas
 * strengths: visibly jittered pen strokes and an ink-bleed blot at impact.
 *
 * Layered offscreen caching — per frame only: dark backfill, static-base
 * drawImage, clipped crest re-lighting, chart dynamics, machine strip,
 * drop/blot, grain. No putImageData and no canvas allocation in the loop. */

type Rgb = readonly [number, number, number];

const CREAM01: Rgb = [211 / 255, 204 / 255, 189 / 255];
const DROP_DARK01: Rgb = [15 / 255, 15 / 255, 15 / 255];
/** machine crop edge feather, source px (~ the flagship's dither band) */
const MACHINE_FEATHER = 56;
/** ink blot layer extent, source px (square, centered on the ripple center) */
const BLOT_EXTENT = 160;
/** ink blob base radius, source px */
const BLOT_RADIUS = 38;

function mix(a: number, b: number, k: number): number {
	return a + (b - a) * k;
}

function smoothstep(e0: number, e1: number, x: number): number {
	const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
	return t * t * (3 - 2 * t);
}

function mixRgb(a: Rgb, b: Rgb, k: number): Rgb {
	return [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
}

/** Time-interpolated hash: eases between consecutive ticks of a slow clock so
 * pen wander drifts continuously instead of popping at each re-roll. */
function driftHash(i: number, tf: number): number {
	const t0 = Math.floor(tf);
	return mix(hash2(i, t0), hash2(i, t0 + 1), smoothstep(0, 1, tf - t0));
}

function mixCss(a: Rgb, b: Rgb, k: number, alpha = 1): string {
	const r = Math.round(mix(a[0], b[0], k) * 255);
	const g = Math.round(mix(a[1], b[1], k) * 255);
	const bl = Math.round(mix(a[2], b[2], k) * 255);
	return alpha >= 1
		? `rgb(${r}, ${g}, ${bl})`
		: `rgba(${r}, ${g}, ${bl}, ${Math.max(alpha, 0).toFixed(3)})`;
}

/** Format a single 0-1 Rgb as a css color, no mixing. */
function rgba01(c: Rgb, alpha = 1): string {
	return mixCss(c, c, 0, alpha);
}

/** Bake a soft alpha feather into the machine crop's left/right/top edges so
 * the texture dissolves into the procedural field instead of ending on a hard
 * crop line (canvas stand-in for the flagship's stochastic dither blend). */
function featherMachine(masked: HTMLCanvasElement): HTMLCanvasElement {
	const out = document.createElement("canvas");
	out.width = masked.width;
	out.height = masked.height;
	const ctx = out.getContext("2d");
	if (!ctx) return masked;
	ctx.drawImage(masked, 0, 0);
	ctx.globalCompositeOperation = "destination-out";
	const fade = (
		x0: number,
		y0: number,
		x1: number,
		y1: number,
		rx: number,
		ry: number,
		rw: number,
		rh: number,
	) => {
		const g = ctx.createLinearGradient(x0, y0, x1, y1);
		g.addColorStop(0, "rgba(0, 0, 0, 1)");
		g.addColorStop(1, "rgba(0, 0, 0, 0)");
		ctx.fillStyle = g;
		ctx.fillRect(rx, ry, rw, rh);
	};
	const f = MACHINE_FEATHER;
	fade(0, 0, f, 0, 0, 0, f, out.height);
	fade(out.width, 0, out.width - f, 0, out.width - f, 0, f, out.height);
	fade(0, 0, 0, f, 0, 0, out.width, f);
	ctx.globalCompositeOperation = "source-over";
	return out;
}

export function createRenderer(): Renderer {
	let main: CanvasRenderingContext2D | null = null;
	let quality: Quality = { dpr: 1, low: false };
	let machine: HTMLCanvasElement | null = null;
	let base: Layer | null = null;
	let blot: Layer | null = null;
	let blotSize = 0; // css px, square
	let atlas: TextAtlas | null = null;
	let atlasEpoch = 0;
	let grain: Grain | null = null;
	let flashCream: CanvasGradient | null = null;
	let flashAccent: CanvasGradient | null = null;
	let flashAccentKey = "";
	let flashRadius = 0;
	let prevPhase: DropPhase = "rest";
	let blotStampT = Number.NEGATIVE_INFINITY;
	let blotActive = false;
	let lineXs = new Float32Array(0);
	let lineYs = new Float32Array(0);
	let disposed = false;
	let abort: AbortController | null = null;

	/** Radial glow approximating the flagship's exp(-d/R0) impact flash. */
	const buildFlash = (layout: SceneLayout, rgb: Rgb): CanvasGradient | null => {
		if (!main) return null;
		const cx = layout.rippleCenter.x;
		const cy = layout.rippleCenter.y;
		const g = main.createRadialGradient(cx, cy, 0, cx, cy, flashRadius);
		g.addColorStop(0, rgba01(rgb, 1));
		g.addColorStop(0.33, rgba01(rgb, 0.37));
		g.addColorStop(0.67, rgba01(rgb, 0.14));
		g.addColorStop(1, rgba01(rgb, 0));
		return g;
	};

	/** Everything derived from layout/dpr: rebuilt on init + resize only. */
	const rebuild = (layout: SceneLayout) => {
		base = createLayer(layout.width, layout.height, quality.dpr);
		const ctx = base.ctx;
		ctx.fillStyle = INK_DARK;
		ctx.fillRect(0, 0, layout.width, layout.height);
		paintFieldTicks(ctx, layout);
		paintCenterSheen(ctx, layout);
		paintRingPlate(ctx, layout, quality.dpr, quality.low);
		paintChartGrid(ctx, layout);
		paintVignette(ctx, layout.width, layout.height);

		blotSize = BLOT_EXTENT * layout.scale;
		blot = createLayer(blotSize, blotSize, quality.dpr);
		blotActive = false;

		flashRadius = (16 * layout.scale + 6) * 3;
		flashCream = buildFlash(layout, CREAM01);
		flashAccent = null;
		flashAccentKey = "";

		atlas = renderTextAtlas(layout.scale, quality.dpr, true);
	};

	/** Irregular 8-point ink blob stamped into the blot layer at impact. */
	const stampBlot = (t: number, layout: SceneLayout) => {
		if (!blot) return;
		const ctx = blot.ctx;
		const half = blotSize / 2;
		const seed = (Math.floor(t * 7.31) % 1024) + 3;
		const rBase = BLOT_RADIUS * layout.scale;
		ctx.save();
		ctx.translate(half, half);
		ctx.scale(1, RIPPLE.squash); // water-plane perspective
		const pts: number[] = [];
		for (let k = 0; k < 8; k++) {
			const ang = (k / 8) * Math.PI * 2 + (hash1(seed + k * 2.7) - 0.5) * 0.4;
			const rad = rBase * (1 + 0.35 * hash1(seed * 1.63 + k * 9.1));
			pts.push(rad * Math.cos(ang), rad * Math.sin(ang));
		}
		ctx.beginPath();
		ctx.moveTo((pts[14] + pts[0]) / 2, (pts[15] + pts[1]) / 2);
		for (let k = 0; k < 8; k++) {
			const x = pts[k * 2];
			const y = pts[k * 2 + 1];
			const nk = ((k + 1) % 8) * 2;
			ctx.quadraticCurveTo(x, y, (x + pts[nk]) / 2, (y + pts[nk + 1]) / 2);
		}
		ctx.closePath();
		ctx.fillStyle = "rgba(16, 15, 14, 0.5)";
		ctx.fill();
		// satellite specks flung outward
		for (let s = 0; s < 4; s++) {
			const ang = hash1(seed * 3.7 + s * 5.3) * Math.PI * 2;
			const dist = rBase * (1.35 + 0.55 * hash1(seed + s * 11.7));
			const r = Math.max(0.8, rBase * (0.05 + 0.06 * hash1(seed * 2.1 + s)));
			ctx.beginPath();
			ctx.arc(dist * Math.cos(ang), dist * Math.sin(ang), r, 0, Math.PI * 2);
			ctx.fillStyle = "rgba(16, 15, 14, 0.42)";
			ctx.fill();
		}
		ctx.restore();
	};

	/** Waveform bars, double-struck graph line and dot markers. Pen jitter is
	 * a slow interpolated drift (no stepped re-rolls), and passing ripple
	 * crests shimmer through the bars at their radius, like the ring plate. */
	const drawChart = (
		ctx: CanvasRenderingContext2D,
		state: FrameState,
		layout: SceneLayout,
		parX: number,
		parY: number,
	) => {
		const { top, bottom, baseline } = layout.chart;
		const width = layout.width;
		const { bars, line, lift, samples } = state.signal;
		const amt = state.accent.amount;
		const accent = state.accent.rgb;
		// mixed accent two-tone: teal waveform bars, gold line head + dots
		const barTone = state.accent.mixed ? state.accent.rgb2 : accent;
		const tf = state.t * 3;
		const amp = (baseline - top) * 0.52;
		const barPitch = Math.max(9, layout.chart.gridPitch * 0.14);
		const barW = barPitch * 0.66;
		const tint = amt > 0.01;

		// crest glow at horizontal offset x from the ripple center — the same
		// traveling wave that re-lights the ring plate sweeps the waveform:
		// returns [strength, teal share] so mixed mode follows each crest's tone
		const maxR = RIPPLE.maxRadius * layout.scale;
		const rcx = layout.rippleCenter.x;
		const shimmerAt = (x: number): [number, number] => {
			const dx = Math.abs(x - rcx);
			if (dx > maxR * 1.15) return [0, 0];
			let sg = 0;
			let st = 0;
			for (const c of state.crests) {
				const sf =
					c.strength * (0.35 + 0.65 * c.life) * smoothstep(1.0, 0.82, c.r);
				if (sf < 0.02) continue;
				const d = (dx - c.r * maxR) / (0.07 * maxR);
				const g = sf * Math.exp(-d * d);
				if (c.tint === 1) st += g;
				else sg += g;
			}
			const s = Math.min(sg + st, 1.5);
			return [s, s > 0.001 ? st / (sg + st) : 0];
		};

		ctx.save();
		ctx.translate(parX, parY);
		ctx.beginPath();
		ctx.rect(0, top - 8, width, bottom - top + 16);
		ctx.clip();

		// waveform bars — quiet mono bars batch into one fill; tinted or
		// crest-lit bars draw individually with their own alpha and tone
		const nBars = Math.ceil(width / barPitch);
		if (!tint) {
			ctx.fillStyle = CREAM_CSS;
			ctx.beginPath();
		}
		for (let b = 0; b < nBars; b++) {
			const bc = (b + 0.5) * barPitch;
			const si = Math.min(samples - 1, Math.floor((bc / width) * samples));
			const v = bars[si];
			if (v < 0.02) continue;
			const h = Math.max(0, v * amp + (driftHash(b * 1.31, tf) - 0.5) * 1.4);
			const bx = bc - barW / 2 + (driftHash(b * 2.17, tf + 41) - 0.5) * 0.4;
			const [sh, tealK] = shimmerAt(bc);
			if (!tint && sh < 0.02) {
				ctx.rect(bx, baseline - h, barW, h);
				ctx.rect(bx, baseline, barW, h * 0.72);
				continue;
			}
			let col: Rgb = CREAM01;
			if (tint) {
				const k = Math.min(1, Math.max(0, lift[si] * 1.4 + v * 0.7)) * amt;
				col = mixRgb(CREAM01, barTone, k);
				if (sh > 0.02) {
					const crestTone = state.accent.mixed
						? mixRgb(accent, state.accent.rgb2, tealK)
						: accent;
					col = mixRgb(col, crestTone, Math.min(0.55 * sh, 0.7) * amt);
				}
			}
			ctx.globalAlpha = Math.min(0.4 + 0.28 * sh, 0.78);
			ctx.fillStyle = rgba01(col);
			ctx.fillRect(bx, baseline - h, barW, h);
			ctx.fillRect(bx, baseline, barW, h * 0.72);
		}
		if (!tint) {
			ctx.globalAlpha = 0.4;
			ctx.fillStyle = CREAM_CSS;
			ctx.fill();
		}
		ctx.globalAlpha = 1;

		// graph line — jittered polyline with the double-strike flourish
		const lineMid = baseline - (baseline - top) * 0.55;
		const lineAmp = (baseline - top) * 0.17;
		if (lineXs.length !== samples) {
			lineXs = new Float32Array(samples);
			lineYs = new Float32Array(samples);
		}
		for (let i = 0; i < samples; i++) {
			lineXs[i] = ((i + 0.5) / samples) * width;
			lineYs[i] =
				lineMid - line[i] * lineAmp + (driftHash(i * 0.77, tf) - 0.5) * 0.9;
		}
		const trace = (from: number, to: number) => {
			ctx.beginPath();
			ctx.moveTo(lineXs[from], lineYs[from]);
			for (let i = from + 1; i <= to; i++) ctx.lineTo(lineXs[i], lineYs[i]);
		};
		ctx.lineJoin = "round";
		trace(0, samples - 1);
		ctx.strokeStyle = creamAlpha(0.9);
		ctx.lineWidth = 1.4;
		ctx.stroke();
		// offset hairline strike (retraced: path points bake in the transform)
		ctx.save();
		ctx.translate(0.5, 0.5);
		trace(0, samples - 1);
		ctx.strokeStyle = creamAlpha(0.35);
		ctx.lineWidth = 0.5;
		ctx.stroke();
		ctx.restore();

		// traveling head highlight
		const headU = state.t * 0.028 - Math.floor(state.t * 0.028);
		const hx = headU * width;
		const hw = width * 0.055;
		const i0 = Math.max(0, Math.floor(((hx - hw) / width) * samples));
		const i1 = Math.min(samples - 1, Math.ceil(((hx + hw) / width) * samples));
		if (i1 - i0 >= 2) {
			const g = ctx.createLinearGradient(hx - hw, 0, hx + hw, 0);
			g.addColorStop(0, mixCss(CREAM01, accent, amt, 0));
			g.addColorStop(0.5, mixCss(CREAM01, accent, amt, 0.85));
			g.addColorStop(1, mixCss(CREAM01, accent, amt, 0));
			trace(i0, i1);
			ctx.strokeStyle = g;
			ctx.lineWidth = 1.6;
			ctx.stroke();
		}

		// dot markers riding the jittered line — quiet mono dots batch into a
		// Path2D (immune to the beginPath calls of individually drawn ones)
		const mPitch = barPitch * 3;
		const nDots = Math.ceil(width / mPitch);
		const dotBatch = tint ? null : new Path2D();
		for (let m = 0; m < nDots; m++) {
			const mx = (m + 0.5) * mPitch;
			const si = Math.min(samples - 1, Math.floor((mx / width) * samples));
			const y = lineYs[si];
			// crest sparkle on the dots at ~40% of the bar strength
			const ds = shimmerAt(mx)[0] * 0.4;
			if (dotBatch && ds < 0.02) {
				dotBatch.moveTo(mx + 2.2, y);
				dotBatch.arc(mx, y, 2.2, 0, Math.PI * 2);
				continue;
			}
			const head = tint ? Math.exp(-(((mx - hx) / (hw * 0.6)) ** 2)) : 0;
			ctx.fillStyle = mixCss(CREAM01, accent, amt * head);
			ctx.globalAlpha = Math.min(0.7 + 0.45 * ds, 0.92);
			ctx.beginPath();
			ctx.arc(mx, y, 2.2, 0, Math.PI * 2);
			ctx.fill();
		}
		if (dotBatch) {
			ctx.globalAlpha = 0.7;
			ctx.fillStyle = CREAM_CSS;
			ctx.fill(dotBatch);
		}
		ctx.restore();
	};

	return {
		async init(canvas, layout, q) {
			quality = q;
			const controller = new AbortController();
			abort = controller;
			const masked = await loadMaskedMachine(controller.signal);
			// dispose() may have run while the image was in flight (StrictMode
			// double-mount, context-restore retirement) — never resurrect state
			if (disposed) return;
			machine = featherMachine(masked);
			main = canvas.getContext("2d");
			if (!main) throw new Error("2d context unavailable");
			grain = createGrain(main);
			rebuild(layout);
		},

		resize(layout, q) {
			quality = q;
			if (main) rebuild(layout);
		},

		frame(state: FrameState, layout: SceneLayout) {
			if (!main || !base || !machine || !atlas) return;
			const ctx = main;
			const dpr = quality.dpr;
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

			if (state.textEpoch !== atlasEpoch) {
				atlasEpoch = state.textEpoch;
				atlas = renderTextAtlas(layout.scale, dpr, true);
			}

			const parOn = state.settings.parallax && !state.reduced ? 1 : 0;
			const parX = state.pointer.x * parOn;
			const parY = -state.pointer.y * parOn;
			const bob =
				state.settings.float && !state.reduced
					? 3 * layout.scale * Math.sin(state.t * 0.45)
					: 0;

			// 1) static engraved base with ring-layer parallax; backfill covers
			// the 1-2 px strip the offset exposes at the edges
			const bx = parX * 1.5;
			const by = parY * 1.5;
			ctx.fillStyle = INK_DARK;
			ctx.fillRect(0, 0, layout.width, layout.height);
			ctx.drawImage(base.canvas, bx, by, layout.width, layout.height);

			// 2) crest pass — re-light the engraved plate inside traveling annuli
			const maxR = RIPPLE.maxRadius * layout.scale;
			const ccx = layout.rippleCenter.x + bx;
			const ccy = layout.rippleCenter.y + by;
			for (const c of state.crests) {
				// dissolve toward the rim instead of popping out at max radius
				const sf =
					c.strength * (0.35 + 0.65 * c.life) * smoothstep(1.0, 0.82, c.r);
				if (sf < 0.02) continue;
				const r = c.r * maxR;
				const halfW = 0.06 * maxR;
				const rOut = r + halfW;
				const rIn = Math.max(r - halfW, 0.5);
				ctx.save();
				ctx.beginPath();
				ctx.ellipse(ccx, ccy, rOut, rOut * RIPPLE.squash, 0, 0, Math.PI * 2);
				ctx.ellipse(ccx, ccy, rIn, rIn * RIPPLE.squash, 0, 0, Math.PI * 2);
				ctx.clip("evenodd");
				ctx.globalCompositeOperation = "lighter";
				ctx.globalAlpha = Math.min(0.35 * sf, 0.65);
				ctx.drawImage(base.canvas, bx, by, layout.width, layout.height);
				if (state.accent.amount > 0.01) {
					// mixed accent: successive crests alternate gold / teal
					const tone =
						state.accent.mixed && c.tint === 1
							? state.accent.rgb2
							: state.accent.rgb;
					ctx.globalAlpha = 0.1 * state.accent.amount * Math.min(sf, 1.8);
					ctx.fillStyle = rgba01(tone);
					const ry = rOut * RIPPLE.squash;
					ctx.fillRect(ccx - rOut, ccy - ry, rOut * 2, ry * 2);
				}
				ctx.restore();
			}

			// 3) chart dynamics
			drawChart(ctx, state, layout, parX * 0.8, parY * 0.8);

			// 4) engraved text bands (pinned — no parallax, like the flagship)
			ctx.drawImage(
				atlas.canvas,
				atlas.title.x,
				atlas.title.y,
				atlas.title.w,
				atlas.title.h,
				layout.titleBand.x,
				layout.titleBand.y,
				layout.titleBand.w,
				layout.titleBand.h,
			);
			ctx.drawImage(
				atlas.canvas,
				atlas.caption.x,
				atlas.caption.y,
				atlas.caption.w,
				atlas.caption.h,
				layout.captionBand.x,
				layout.captionBand.y,
				layout.captionBand.w,
				layout.captionBand.h,
			);

			// 5) ink-bleed blot: stamp on impact, then fade + spread on the water
			if (
				!state.reduced &&
				state.drop.phase === "impact" &&
				prevPhase !== "impact"
			) {
				stampBlot(state.t, layout);
				blotStampT = state.t;
				blotActive = true;
			}
			prevPhase = state.drop.phase;
			if (blotActive && blot) {
				const age = state.t - blotStampT;
				const bctx = blot.ctx;
				bctx.save();
				bctx.globalCompositeOperation = "destination-out";
				// ~0.025/frame at 60 fps, frame-rate independent
				bctx.globalAlpha = Math.min(0.12, 1.5 * state.dt);
				bctx.fillStyle = "#000";
				bctx.fillRect(0, 0, blotSize, blotSize);
				bctx.restore();
				if (age > 3) {
					blotActive = false;
					bctx.clearRect(0, 0, blotSize, blotSize);
				} else {
					const s = 1 + 0.15 * Math.min(age / 2, 1);
					ctx.save();
					ctx.globalCompositeOperation = "multiply";
					ctx.drawImage(
						blot.canvas,
						ccx - (blotSize / 2) * s,
						ccy - (blotSize / 2) * s,
						blotSize * s,
						blotSize * s,
					);
					ctx.restore();
				}
			}

			// 6) impact flash (under the machine, like the flagship)
			if (state.drop.flash > 0.02 && flashCream) {
				const k = state.accent.amount * 0.85;
				if (k > 0.01) {
					const key = state.accent.rgb.join(",");
					if (key !== flashAccentKey) {
						flashAccentKey = key;
						flashAccent = buildFlash(layout, state.accent.rgb);
					}
				}
				const a = 0.5 * Math.min(state.drop.flash, 1);
				const fx = layout.rippleCenter.x;
				const fy = layout.rippleCenter.y;
				const fr = flashRadius;
				ctx.save();
				ctx.globalCompositeOperation = "lighter";
				ctx.globalAlpha = a * (1 - k);
				ctx.fillStyle = flashCream;
				ctx.fillRect(fx - fr, fy - fr, fr * 2, fr * 2);
				if (k > 0.01 && flashAccent) {
					ctx.globalAlpha = a * k;
					ctx.fillStyle = flashAccent;
					ctx.fillRect(fx - fr, fy - fr, fr * 2, fr * 2);
				}
				ctx.restore();
			}

			// 7) machine strip: float bob + escher shimmer pinned at the nib
			const mx = layout.machineRect.x + parX * 6;
			const my = layout.machineRect.y + bob + parY * 6;
			ctx.save();
			if (state.settings.shimmer && !state.reduced) {
				const sx = 0.004 * Math.sin(state.t * 0.72);
				const sy = 0.003 * Math.sin(state.t * 0.487 + 1);
				const pinX = layout.nib.x + parX * 6;
				const pinY = layout.nib.y + bob + parY * 6;
				ctx.translate(pinX, pinY);
				ctx.transform(1, sy, sx, 1, 0, 0);
				ctx.translate(-pinX, -pinY);
			}
			ctx.drawImage(
				machine,
				mx,
				my,
				layout.machineRect.w,
				layout.machineRect.h,
			);
			ctx.restore();

			// 8) ink drop at the (bobbed) nib tip
			if (state.drop.alpha > 0.001) {
				const dx = layout.nib.x + parX * 6;
				const dy = layout.nib.y + bob + parY * 6 + state.drop.y * layout.scale;
				const r = Math.max(state.drop.radius * layout.scale, 0.4);
				const rx = r * state.drop.scaleX;
				const ry = r * state.drop.scaleY;
				const amt = state.accent.amount;
				const accentDark: Rgb = [
					state.accent.rgb[0] * 0.85,
					state.accent.rgb[1] * 0.85,
					state.accent.rgb[2] * 0.85,
				];
				ctx.save();
				ctx.globalAlpha = state.drop.alpha;
				ctx.fillStyle = mixCss(DROP_DARK01, accentDark, amt * 0.85);
				ctx.beginPath();
				ctx.ellipse(dx, dy, rx, ry, 0, 0, Math.PI * 2);
				ctx.fill();
				// upward cusp where the bead clings to the nib
				ctx.beginPath();
				ctx.moveTo(dx - rx * 0.5, dy - ry * 0.35);
				ctx.quadraticCurveTo(dx, dy - ry * 1.9, dx + rx * 0.5, dy - ry * 0.35);
				ctx.quadraticCurveTo(dx, dy + ry * 0.2, dx - rx * 0.5, dy - ry * 0.35);
				ctx.fill();
				// bright specular rim arc
				ctx.globalAlpha = state.drop.alpha * 0.35;
				ctx.strokeStyle = mixCss(CREAM01, state.accent.rgb, amt);
				ctx.lineWidth = Math.max(0.7, r * 0.14);
				ctx.beginPath();
				ctx.ellipse(
					dx,
					dy,
					rx * 0.7,
					ry * 0.7,
					0,
					Math.PI * 1.05,
					Math.PI * 1.95,
				);
				ctx.stroke();
				// accent glow halo
				if (amt > 0.02) {
					ctx.globalCompositeOperation = "lighter";
					ctx.globalAlpha = 1;
					const g = ctx.createRadialGradient(dx, dy, 0, dx, dy, r * 3);
					const ga = 0.3 * amt * state.drop.alpha;
					g.addColorStop(0, rgba01(state.accent.rgb, ga));
					g.addColorStop(1, rgba01(state.accent.rgb, 0));
					ctx.fillStyle = g;
					ctx.fillRect(dx - r * 3, dy - r * 3, r * 6, r * 6);
				}
				ctx.restore();
			}

			// 9) film grain over everything
			if (grain) grain.draw(ctx, state.t, layout.width, layout.height);
		},

		dispose() {
			disposed = true;
			abort?.abort();
			main = null;
			machine = null;
			base = null;
			blot = null;
			atlas = null;
			grain = null;
			flashCream = null;
			flashAccent = null;
		},
	};
}
