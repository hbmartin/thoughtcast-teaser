import { loadImage } from "~/lib/scene/assets";
import { ASSET_PATHS, INK_DARK, RIPPLE } from "~/lib/scene/constants";
import { hash1 } from "~/lib/scene/prng";
import { renderTextAtlas, type TextAtlas } from "~/lib/scene/text-layer";
import type { FrameState, Renderer, SceneLayout } from "~/lib/scene/types";
import {
	creamAlpha,
	paintCenterSheen,
	paintChartGrid,
	paintFieldTicks,
	paintRingPlate,
	paintVignette,
} from "../canvas-shared/engraving";
import { createGrain, type Grain } from "../canvas-shared/grain";
import { createLayer, type Layer } from "../canvas-shared/layers";
import { drawMachine, drawMovingParts } from "./machine";

/** Source-space extent of the cached machine layer (px). */
const MACHINE_EXTENT = { w: 1280, h: 1500 };

/** Fully-procedural variant: every line drawn in code. The machine is cached
 * to an offscreen layer (rotating fixtures re-drawn per frame); the water,
 * chart and ambience reuse the canvas-shared engraved painters.
 * ?debug=trace overlays the reference engraving at 40% for part tracing. */
export function createRenderer(): Renderer {
	let ctx: CanvasRenderingContext2D | null = null;
	let dpr = 1;
	let atlas: TextAtlas | null = null;
	let atlasEpoch = 0;
	let base: Layer | null = null;
	let machineLayer: HTMLCanvasElement | null = null;
	let grain: Grain | null = null;
	let reference: HTMLImageElement | null = null;
	let traceMode = false;

	const rebuild = (layout: SceneLayout) => {
		atlas = renderTextAtlas(layout.scale, dpr, true);
		base = createLayer(layout.width, layout.height, dpr);
		const bc = base.ctx;
		bc.fillStyle = INK_DARK;
		bc.fillRect(0, 0, layout.width, layout.height);
		paintFieldTicks(bc, layout);
		paintCenterSheen(bc, layout);
		paintRingPlate(bc, layout, dpr, false);
		paintChartGrid(bc, layout);
		paintVignette(bc, layout.width, layout.height);

		// the machine bake is expensive (thousands of hatch strokes into a
		// ~30 MB canvas at dpr 2) — reuse it when its pixel size is unchanged
		const k = layout.scale * dpr;
		const w = Math.ceil(MACHINE_EXTENT.w * k);
		const h = Math.ceil(MACHINE_EXTENT.h * k);
		if (machineLayer && machineLayer.width === w && machineLayer.height === h) {
			return;
		}
		const c = document.createElement("canvas");
		c.width = w;
		c.height = h;
		const mc = c.getContext("2d");
		if (mc) {
			mc.scale(k, k);
			drawMachine(mc, { stage: 3 });
			machineLayer = c;
		} else {
			// a stale layer would be drawn mis-scaled at the new size — drop it
			machineLayer = null;
		}
	};

	const crestPass = (state: FrameState, layout: SceneLayout) => {
		if (!ctx || !base) return;
		const cx = layout.rippleCenter.x;
		const cy = layout.rippleCenter.y;
		const maxR = RIPPLE.maxRadius * layout.scale;
		const squash = RIPPLE.squash;
		for (const c of state.crests) {
			const s = c.strength * (0.35 + 0.65 * c.life);
			if (s <= 0.02) continue;
			const r = c.r * maxR;
			const w = maxR * 0.12;
			const rOut = r + w;
			const rIn = Math.max(r - w, 0.1);
			ctx.save();
			ctx.beginPath();
			ctx.ellipse(cx, cy, rOut, rOut * squash, 0, 0, Math.PI * 2);
			ctx.ellipse(cx, cy, rIn, rIn * squash, 0, 0, Math.PI * 2);
			ctx.clip("evenodd");
			ctx.globalCompositeOperation = "lighter";
			ctx.globalAlpha = Math.min(0.35 * s, 0.62);
			ctx.drawImage(base.canvas, 0, 0, layout.width, layout.height);
			const amt = state.accent.amount;
			if (amt > 0.01) {
				const [ar, ag, ab] = state.accent.rgb;
				ctx.globalAlpha = Math.min(0.1 * amt * s, 0.2);
				ctx.fillStyle = `rgb(${Math.round(ar * 255)}, ${Math.round(ag * 255)}, ${Math.round(ab * 255)})`;
				ctx.fillRect(
					cx - rOut,
					cy - rOut * squash,
					rOut * 2,
					rOut * squash * 2,
				);
			}
			ctx.restore();
		}
	};

	/** Waveform bars + double-struck graph line + dot markers (jitter
	 * quantized to ~8 Hz so the pen shakes rather than crawls). */
	const chartPass = (state: FrameState, layout: SceneLayout) => {
		if (!ctx) return;
		const { top, bottom, baseline } = layout.chart;
		const width = layout.width;
		const sig = state.signal;
		const amt = state.accent.amount;
		const [ar, ag, ab] = state.accent.rgb;
		const accCss = (a: number) =>
			`rgba(${Math.round(ar * 255)}, ${Math.round(ag * 255)}, ${Math.round(ab * 255)}, ${a.toFixed(3)})`;
		const tq = Math.floor(state.t * 8);
		const amp = (baseline - top) * 0.52;
		const pitch = Math.max(9, layout.chart.gridPitch * 0.14);
		const barW = pitch * 0.64;

		ctx.save();
		ctx.beginPath();
		ctx.rect(0, top - 8, width, bottom - top + 16);
		ctx.clip();

		// bars
		for (let x = pitch / 2; x < width; x += pitch) {
			const i = Math.min(
				sig.samples - 1,
				Math.floor((x / width) * sig.samples),
			);
			const h = sig.bars[i] * amp;
			if (h < 0.75) continue;
			const tint = Math.min(sig.lift[i] * 1.4 + sig.bars[i] * 0.7, 1) * amt;
			ctx.fillStyle = tint > 0.02 ? accCss(0.42) : creamAlpha(0.42);
			if (tint > 0.02) ctx.globalAlpha = 0.42 * (1 - tint) + tint * 0.55;
			const jx = (hash1(i * 3.1 + tq) - 0.5) * 0.8;
			ctx.fillRect(x - barW / 2 + jx, baseline - h, barW, h * 1.72);
			ctx.globalAlpha = 1;
		}

		// graph line: double strike
		const lineMid = baseline - (baseline - top) * 0.55;
		const lineAmp = (baseline - top) * 0.17;
		const head = state.reduced ? 0.3 : (state.t * 0.045) % 1;
		const lineY = (x: number) => {
			const u = x / width;
			const i = Math.min(sig.samples - 1, Math.floor(u * sig.samples));
			const jitter = (hash1(i * 1.7 + tq * 0.37) - 0.5) * 1.2;
			return lineMid - sig.line[i] * lineAmp + jitter;
		};
		for (const [lw, alpha, ox, oy] of [
			[1.4, 0.85, 0, 0],
			[0.5, 0.35, 0.6, 0.6],
		] as const) {
			ctx.beginPath();
			for (let x = 0; x <= width; x += 4) {
				const y = lineY(x);
				if (x === 0) ctx.moveTo(x + ox, y + oy);
				else ctx.lineTo(x + ox, y + oy);
			}
			ctx.lineWidth = lw;
			ctx.strokeStyle = creamAlpha(alpha * 0.62);
			ctx.stroke();
		}
		// traveling head highlight
		const hx = head * width;
		const hw = width * 0.033;
		ctx.save();
		ctx.beginPath();
		ctx.rect(hx - hw, top, hw * 2, bottom - top);
		ctx.clip();
		ctx.beginPath();
		for (let x = Math.max(0, hx - hw); x <= Math.min(width, hx + hw); x += 3) {
			const y = lineY(x);
			if (x <= hx - hw + 3) ctx.moveTo(x, y);
			else ctx.lineTo(x, y);
		}
		ctx.lineWidth = 1.8;
		ctx.strokeStyle = amt > 0.02 ? accCss(0.9) : creamAlpha(0.9);
		ctx.stroke();
		ctx.restore();

		// dot markers every ~3 pitches
		const mPitch = pitch * 3;
		for (let x = mPitch / 2; x < width; x += mPitch) {
			const nearHead = Math.exp(-(((x - hx) / (width * 0.033)) ** 2));
			ctx.beginPath();
			ctx.arc(x, lineY(x), 2.1, 0, Math.PI * 2);
			ctx.fillStyle =
				amt * nearHead > 0.02
					? accCss(0.5 + 0.4 * nearHead)
					: creamAlpha(0.5 + 0.3 * nearHead);
			ctx.fill();
		}
		ctx.restore();
	};

	return {
		async init(canvas, layout, quality) {
			ctx = canvas.getContext("2d");
			if (!ctx) throw new Error("2d context unavailable");
			dpr = quality.dpr;
			grain = createGrain(ctx);
			rebuild(layout);
			traceMode =
				typeof window !== "undefined" &&
				new URLSearchParams(window.location.search).get("debug") === "trace";
			if (traceMode) {
				reference = await loadImage(ASSET_PATHS.reference);
			}
		},
		resize(layout, quality) {
			if (!ctx) return;
			dpr = quality.dpr;
			rebuild(layout);
		},
		frame(state: FrameState, layout: SceneLayout) {
			if (!ctx) return;
			const s = state.settings;
			if (state.textEpoch !== atlasEpoch) {
				atlasEpoch = state.textEpoch;
				atlas = renderTextAtlas(layout.scale, dpr, true);
			}
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.fillStyle = INK_DARK;
			ctx.fillRect(0, 0, layout.width, layout.height);

			if (base) ctx.drawImage(base.canvas, 0, 0, layout.width, layout.height);
			crestPass(state, layout);
			chartPass(state, layout);

			const o = layout.srcToCss(0, 0);

			if (traceMode && reference) {
				ctx.save();
				ctx.translate(o.x, o.y);
				ctx.scale(layout.scale, layout.scale);
				ctx.globalAlpha = 0.4;
				ctx.drawImage(reference, 0, 0);
				ctx.restore();
			}

			// machine transform: float bob + parallax + escher skew pinned at the
			// nib tip (the tip must never leave the water).
			const bob =
				s.float && !state.reduced
					? 3 * layout.scale * Math.sin(state.t * 0.45)
					: 0;
			const parX = s.parallax && !state.reduced ? state.pointer.x * 6 : 0;
			const parY = s.parallax && !state.reduced ? -state.pointer.y * 6 : 0;
			ctx.save();
			if (s.shimmer && !state.reduced) {
				const sx = 0.004 * Math.sin(state.t * 0.72);
				const sy = 0.003 * Math.sin(state.t * 0.487 + 1);
				ctx.translate(layout.nib.x, layout.nib.y);
				ctx.transform(1, sy, sx, 1, 0, 0);
				ctx.translate(-layout.nib.x, -layout.nib.y);
			}
			ctx.translate(parX * 0.6, bob + parY * 0.6);
			if (machineLayer) {
				ctx.drawImage(
					machineLayer,
					o.x,
					o.y,
					MACHINE_EXTENT.w * layout.scale,
					MACHINE_EXTENT.h * layout.scale,
				);
			}
			ctx.translate(o.x, o.y);
			ctx.scale(layout.scale, layout.scale);
			drawMovingParts(ctx, s.parts && !state.reduced ? state.t : 4.0);
			ctx.restore();

			// ink drop at the (bobbed) nib tip
			const d = state.drop;
			if (d.alpha > 0.001) {
				const amt = state.accent.amount * 0.85;
				const [ar, ag, ab] = state.accent.rgb;
				const fill = `rgba(${Math.round(15 + (ar * 255 - 15) * amt)}, ${Math.round(
					15 + (ag * 255 - 15) * amt,
				)}, ${Math.round(15 + (ab * 255 - 15) * amt)}, ${d.alpha.toFixed(3)})`;
				const dx = layout.nib.x + parX * 0.6;
				const dy = layout.nib.y + bob + parY * 0.6 + d.y * layout.scale;
				const r = Math.max(d.radius * layout.scale, 0.4);
				ctx.save();
				ctx.translate(dx, dy);
				ctx.scale(d.scaleX, d.scaleY);
				ctx.beginPath();
				ctx.arc(0, 0, r, 0, Math.PI * 2);
				ctx.fillStyle = fill;
				ctx.fill();
				ctx.beginPath();
				ctx.arc(0, 0, r * 0.7, -2.2, -0.9);
				ctx.strokeStyle = `rgba(214, 208, 194, ${(d.alpha * 0.7).toFixed(3)})`;
				ctx.lineWidth = Math.max(r * 0.18, 0.5);
				ctx.stroke();
				ctx.restore();
			}
			// impact flash at the ripple center
			if (d.flash > 0.02) {
				const fr = 20 * layout.scale + 8;
				const g = ctx.createRadialGradient(
					layout.rippleCenter.x,
					layout.rippleCenter.y,
					0,
					layout.rippleCenter.x,
					layout.rippleCenter.y,
					fr * 3,
				);
				const amt = state.accent.amount;
				const [ar, ag, ab] = state.accent.rgb;
				const cr = Math.round(211 + (ar * 255 - 211) * amt);
				const cg = Math.round(204 + (ag * 255 - 204) * amt);
				const cb = Math.round(189 + (ab * 255 - 189) * amt);
				g.addColorStop(
					0,
					`rgba(${cr}, ${cg}, ${cb}, ${(0.5 * d.flash).toFixed(3)})`,
				);
				g.addColorStop(1, "rgba(0, 0, 0, 0)");
				ctx.save();
				ctx.globalCompositeOperation = "lighter";
				ctx.fillStyle = g;
				ctx.fillRect(
					layout.rippleCenter.x - fr * 3,
					layout.rippleCenter.y - fr * 3,
					fr * 6,
					fr * 6,
				);
				ctx.restore();
			}

			if (atlas) {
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
			}

			if (grain) grain.draw(ctx, state.t, layout.width, layout.height);
		},
		dispose() {
			ctx = null;
			atlas = null;
			base = null;
			machineLayer = null;
			grain = null;
			reference = null;
		},
	};
}
