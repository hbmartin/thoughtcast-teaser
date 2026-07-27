import { RIPPLE, STROKE_CREAM } from "~/lib/scene/constants";
import { hash1, hash2, vnoise2 } from "~/lib/scene/prng";
import type { SceneLayout } from "~/lib/scene/types";

/** Static engraved-scene painters shared by the canvas renderers. Everything
 * here is init/resize-time work drawn into offscreen layers — visible pen
 * jitter is the point, so strokes are polylines with deterministic noise,
 * never perfect ellipses. */

export const CREAM_CSS = `rgb(${STROKE_CREAM.r}, ${STROKE_CREAM.g}, ${STROKE_CREAM.b})`;

export function creamAlpha(a: number): string {
	return `rgba(${STROKE_CREAM.r}, ${STROKE_CREAM.g}, ${STROKE_CREAM.b}, ${a.toFixed(3)})`;
}

export function smoothstep(e0: number, e1: number, x: number): number {
	const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
	return t * t * (3 - 2 * t);
}

/** Sparse cream ticks over the dark field — same noise field, frequencies and
 * threshold as the flagship shader (fieldStrokes), evaluated on a coarse
 * source-px lattice so density is scale-invariant and placement matches the
 * WebGL variants exactly. */
export function paintFieldTicks(
	ctx: CanvasRenderingContext2D,
	layout: SceneLayout,
): void {
	const { scale } = layout;
	const cx = layout.rippleCenter.x;
	const cy = layout.rippleCenter.y;
	// scan lattice in source px: streak features are ~18 src px long, ~2.4 tall
	const stepX = 9;
	const stepY = 3;
	const x0 = -cx / scale;
	const x1 = (layout.width - cx) / scale;
	const y0 = -cy / scale;
	const y1 = (layout.height - cy) / scale;
	const tickW = stepX * scale * 1.25;
	const tickH = Math.max(1, 2.2 * scale);
	ctx.save();
	ctx.fillStyle = CREAM_CSS;
	for (let qy = y0; qy < y1; qy += stepY) {
		for (let qx = x0; qx < x1; qx += stepX) {
			const n = vnoise2(qx * 0.055 + qy * 0.012, qy * 0.42);
			if (n <= 0.82) continue;
			const n2 = vnoise2(qx * 0.021 + 7.3, qy * 0.13 + 7.3);
			const a = 0.16 * smoothstep(0.82, 0.9, n) * (0.35 + 0.65 * n2);
			if (a < 0.015) continue;
			ctx.globalAlpha = Math.min(a, 0.2);
			ctx.fillRect(cx + qx * scale, cy + qy * scale, tickW, tickH);
		}
	}
	ctx.restore();
}

/** Bright pool sheen where the nib meets the water (flagship's exp falloff). */
export function paintCenterSheen(
	ctx: CanvasRenderingContext2D,
	layout: SceneLayout,
): void {
	const maxR = RIPPLE.maxRadius * layout.scale;
	ctx.save();
	ctx.translate(layout.rippleCenter.x, layout.rippleCenter.y);
	ctx.scale(1, RIPPLE.squash);
	const g = ctx.createRadialGradient(0, 0, 0, 0, 0, maxR);
	g.addColorStop(0, creamAlpha(0.08));
	g.addColorStop(0.25, creamAlpha(0.033));
	g.addColorStop(0.6, creamAlpha(0.008));
	g.addColorStop(1, creamAlpha(0));
	ctx.fillStyle = g;
	ctx.fillRect(-maxR, -maxR, maxR * 2, maxR * 2);
	ctx.restore();
}

/** One wobbly elliptical ring as a jittered polyline. Noise is sampled on the
 * unit circle so the loop closes seamlessly. */
function traceRing(
	ctx: CanvasRenderingContext2D,
	cx: number,
	cy: number,
	r: number,
	squash: number,
	ring: number,
	spacing: number,
	segments: number,
	a0: number,
	a1: number,
): void {
	ctx.beginPath();
	for (let k = 0; k <= segments; k++) {
		const theta = a0 + ((a1 - a0) * k) / segments;
		const ct = Math.cos(theta);
		const st = Math.sin(theta);
		// engraver wobble: low-freq radial drift + hairline per-vertex jitter
		const wobble =
			(vnoise2(ct * 2.3 + ring * 0.7, st * 2.3 - ring * 1.31) - 0.5) *
			0.5 *
			spacing;
		const fine = (hash2(ring * 1.7 + k * 0.13, k) - 0.5) * 0.45;
		const rr = r + wobble + fine;
		const x = cx + rr * ct;
		const y = cy + rr * st * squash;
		if (k === 0) ctx.moveTo(x, y);
		else ctx.lineTo(x, y);
	}
}

/** The engraved ring plate: ~55 rings packed denser near the center, hairline
 * base pass plus heavier "engraver pressure" arcs on random rings. Static —
 * crests only re-light it, geometry never moves. */
export function paintRingPlate(
	ctx: CanvasRenderingContext2D,
	layout: SceneLayout,
	dpr: number,
	low: boolean,
): void {
	const cx = layout.rippleCenter.x;
	const cy = layout.rippleCenter.y;
	const maxR = RIPPLE.maxRadius * layout.scale;
	const squash = RIPPLE.squash;

	// cap ring density like the flagship: >= 6 device px per period at the rim
	let n = RIPPLE.ringCount - 3;
	const rimSpacing = (maxR * dpr) / n;
	n = Math.round(n * Math.min(Math.max(rimSpacing / 6, 0.35), 1));
	// rings continue past maxR, dissolving gently out toward ~1.9x
	const iMax = Math.round(n * 1.85 ** 0.85);

	ctx.save();
	ctx.lineJoin = "round";
	let prevR = 0;
	for (let i = 1; i <= iMax; i++) {
		// denser near center: r = maxR * (i/n)^(1/0.85)
		const r = maxR * (i / n) ** (1 / 0.85);
		const spacing = Math.max(r - prevR, 0.75);
		prevR = r;
		const rr = r / maxR;
		const rim = 1 - smoothstep(0.95, 1.95, rr);
		const fade = Math.exp(-0.95 * rr) * rim;
		const alpha = Math.min(0.52 * fade * (0.75 + 0.5 * hash1(i * 2.3)), 0.75);
		if (alpha < 0.006) continue;
		const segments = low ? 72 : 72 + Math.round(48 * Math.min(i / n, 1.5));

		// stroke width tracks the local ring period like the flagship's line
		// mask (heavier near center, per-ring engraver weight 0.6-1.4x)
		const width = Math.min(
			Math.max(
				spacing * (0.26 + 0.34 * Math.exp(-3 * rr)) * (0.6 + 0.8 * hash1(i)),
				0.5,
			),
			spacing * 0.75,
		);
		traceRing(ctx, cx, cy, r, squash, i, spacing, segments, 0, Math.PI * 2);
		ctx.lineWidth = width;
		ctx.strokeStyle = creamAlpha(alpha);
		ctx.stroke();

		// engraver pressure: overdraw random arc spans of random rings
		if (hash1(i * 3.77) > 0.45) {
			const a0 = hash1(i * 5.21) * Math.PI * 2;
			const span = (0.12 + 0.3 * hash1(i * 9.02)) * Math.PI * 2;
			const arcSegs = Math.max(
				10,
				Math.round((segments * span) / (Math.PI * 2)),
			);
			traceRing(ctx, cx, cy, r, squash, i, spacing, arcSegs, a0, a0 + span);
			ctx.lineWidth = Math.min(width * 1.7, spacing * 0.85);
			ctx.strokeStyle = creamAlpha(alpha * 0.5);
			ctx.stroke();
		}
	}
	ctx.restore();
}

/** Faint square grid across the chart band, brightest at the baseline and
 * dissolving vertically toward the band edges. */
export function paintChartGrid(
	ctx: CanvasRenderingContext2D,
	layout: SceneLayout,
): void {
	const { top, bottom, baseline, gridPitch } = layout.chart;
	const y0 = top - 8;
	const y1 = bottom + 8;
	const baseK = Math.min(Math.max((baseline - y0) / (y1 - y0), 0.1), 0.9);
	const grad = ctx.createLinearGradient(0, y0, 0, y1);
	grad.addColorStop(0, creamAlpha(0));
	grad.addColorStop(baseK * 0.5, creamAlpha(0.035));
	grad.addColorStop(baseK, creamAlpha(0.09));
	grad.addColorStop(1, creamAlpha(0));
	ctx.save();
	ctx.strokeStyle = grad;
	ctx.lineWidth = 1;
	ctx.beginPath();
	const cx = layout.rippleCenter.x;
	const startX = cx - Math.ceil(cx / gridPitch) * gridPitch;
	for (let x = startX; x <= layout.width; x += gridPitch) {
		ctx.moveTo(x, y0);
		ctx.lineTo(x, y1);
	}
	for (let y = baseline; y >= y0; y -= gridPitch) {
		ctx.moveTo(0, y);
		ctx.lineTo(layout.width, y);
	}
	for (let y = baseline + gridPitch; y <= y1; y += gridPitch) {
		ctx.moveTo(0, y);
		ctx.lineTo(layout.width, y);
	}
	ctx.stroke();
	ctx.restore();
}

/** Corner-darkening vignette (cached into the static layer). */
export function paintVignette(
	ctx: CanvasRenderingContext2D,
	width: number,
	height: number,
): void {
	const r = Math.hypot(width, height) / 2;
	const g = ctx.createRadialGradient(
		width / 2,
		height / 2,
		r * 0.35,
		width / 2,
		height / 2,
		r,
	);
	g.addColorStop(0, "rgba(0, 0, 0, 0)");
	g.addColorStop(0.6, "rgba(0, 0, 0, 0.1)");
	g.addColorStop(1, "rgba(0, 0, 0, 0.27)");
	ctx.save();
	ctx.fillStyle = g;
	ctx.fillRect(0, 0, width, height);
	ctx.restore();
}
