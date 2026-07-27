import { hash1 } from "~/lib/scene/prng";

/** The impossible machine, recreated in code as line art.
 *
 * Coordinates are SOURCE pixels (the reference engraving's 1280x1920 space)
 * — the caller sets the canvas transform (layout.srcToCss). Parts use the
 * measured dimetric basis: receding axes ±36.5° from horizontal going UP
 * (the machine is seen from slightly above), vertical straight down.
 *
 * Placement is hybrid, as an engraver would work: each part is anchored at a
 * SCREEN point (traced from the reference) and its shape projected in the
 * dimetric basis. Escher's impossibilities are 2D-only consistencies, so
 * painter's order is hand-authored (draw order below) — never depth-sorted.
 */

// dimetric basis, screen px per unit (screen y down; +u right+up, +v left+up)
const UX = 0.804;
const UY = -0.595;

type P2 = readonly [number, number];

const px = (at: P2, du: number, dv: number, dw: number): [number, number] => [
	at[0] + du * UX - dv * UX,
	at[1] + du * UY + dv * UY - dw,
];

/** Ink + paper tones (match the engraving). */
const INK = "#101010";
const PAPER = "rgb(214,208,194)";
const PAPER_SHADE = "rgb(170,162,144)";
const PAPER_DARK = "rgb(118,110,94)";

export interface MachineOpts {
	/** 1 blocking, 2 structure, 3 engraving */
	stage: 1 | 2 | 3;
}

/** Rotating fixtures: screw slot-heads and the dial knob. The static layer
 * draws shafts/heads; drawMovingParts re-draws only the rotating marks. */
export const SCREW_HEADS: ReadonlyArray<{
	x: number;
	y: number;
	r: number;
	rate: number;
}> = [
	{ x: 560, y: 118, r: 10.9, rate: 0.32 },
	{ x: 660, y: 96, r: 9.4, rate: 0.21 },
	{ x: 948, y: 216, r: 10.4, rate: 0.32 },
	{ x: 246, y: 310, r: 10.9, rate: 0.21 },
	{ x: 312, y: 242, r: 9.4, rate: 0.32 },
	{ x: 300, y: 593, r: 11.4, rate: 0.32 },
	{ x: 268, y: 642, r: 9.9, rate: 0.21 },
	{ x: 244, y: 778, r: 9.9, rate: 0.21 },
	{ x: 452, y: 798, r: 9.4, rate: 0.32 },
	{ x: 880, y: 228, r: 8.8, rate: 0.21 },
	{ x: 838, y: 262, r: 7.8, rate: 0.32 },
];

export const DIAL = { x: 1014, y: 330, r: 26, rate: 0.21 };

/** Only the rotating marks (screw slots + dial slot): cheap per-frame pass
 * over the cached static machine layer. */
export function drawMovingParts(ctx: CanvasRenderingContext2D, t: number) {
	ctx.save();
	ctx.lineCap = "round";
	ctx.strokeStyle = INK;
	for (const s of SCREW_HEADS) {
		const a = t * s.rate;
		ctx.lineWidth = 1.2;
		ctx.beginPath();
		ctx.moveTo(s.x - s.r * 0.75 * Math.cos(a), s.y - s.r * 0.3 * Math.sin(a));
		ctx.lineTo(s.x + s.r * 0.75 * Math.cos(a), s.y + s.r * 0.3 * Math.sin(a));
		ctx.stroke();
	}
	const a = t * DIAL.rate;
	ctx.lineWidth = 1.6;
	ctx.beginPath();
	ctx.moveTo(
		DIAL.x - Math.cos(a) * DIAL.r * 0.62,
		DIAL.y - Math.sin(a) * DIAL.r * 0.3,
	);
	ctx.lineTo(
		DIAL.x + Math.cos(a) * DIAL.r * 0.62,
		DIAL.y + Math.sin(a) * DIAL.r * 0.3,
	);
	ctx.stroke();
	ctx.restore();
}

type Ctx2D = CanvasRenderingContext2D;

/* ------------------------------------------------------------------ */
/* primitives                                                          */
/* ------------------------------------------------------------------ */

function poly(
	ctx: Ctx2D,
	pts: [number, number][],
	fill: string | null,
	edge = 0.9,
) {
	ctx.beginPath();
	ctx.moveTo(pts[0][0], pts[0][1]);
	for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
	ctx.closePath();
	if (fill) {
		ctx.fillStyle = fill;
		ctx.fill();
	}
	if (edge > 0) {
		ctx.strokeStyle = INK;
		ctx.lineWidth = edge;
		ctx.stroke();
	}
}

/** Hatch a convex quad with parallel ink lines — endpoints and alpha jitter
 * per line so the shading reads engraved, not plotted. */
function hatchQuad(
	ctx: Ctx2D,
	pts: [number, number][],
	angle: number,
	spacing: number,
	alpha = 0.55,
) {
	ctx.save();
	ctx.beginPath();
	ctx.moveTo(pts[0][0], pts[0][1]);
	for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]);
	ctx.closePath();
	ctx.clip();
	const xs = pts.map((p) => p[0]);
	const ys = pts.map((p) => p[1]);
	const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
	const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
	const ext = Math.max(
		Math.max(...xs) - Math.min(...xs),
		Math.max(...ys) - Math.min(...ys),
	);
	const dx = Math.cos(angle);
	const dy = Math.sin(angle);
	ctx.strokeStyle = INK;
	const n = Math.ceil(ext / spacing) + 2;
	for (let i = -n; i <= n; i++) {
		const seed = cx * 0.13 + cy * 0.71 + i * 3.7;
		const wob = (hash1(seed) - 0.5) * spacing * 0.55;
		const ox = cx - dy * (i * spacing + wob);
		const oy = cy + dx * (i * spacing + wob);
		const tilt = (hash1(seed + 11.3) - 0.5) * 0.06;
		const dx2 = Math.cos(angle + tilt);
		const dy2 = Math.sin(angle + tilt);
		ctx.globalAlpha = alpha * (0.65 + 0.7 * hash1(seed + 5.1));
		ctx.lineWidth = 0.45 + 0.35 * hash1(seed + 8.9);
		ctx.beginPath();
		ctx.moveTo(ox - dx2 * ext, oy - dy2 * ext);
		ctx.lineTo(ox + dx2 * ext, oy + dy2 * ext);
		ctx.stroke();
	}
	ctx.globalAlpha = 1;
	ctx.restore();
}

const HATCH_U = Math.atan2(UY, UX); // along u
const HATCH_V = Math.atan2(UY, -UX); // along v
const HATCH_VERT = Math.PI / 2;

interface BoxOpts {
	edge?: number;
	/** engrave hatch on shaded faces (stage >= 3-ish look) */
	hatch?: boolean;
	topTone?: string;
	rightTone?: string;
	leftTone?: string;
}

/** Box: anchor = front-bottom corner (lowest screen point). dims: a along u,
 * c along v, h vertical. Visible: top + front-right + front-left faces. */
function box(
	ctx: Ctx2D,
	at: P2,
	a: number,
	c: number,
	h: number,
	o: BoxOpts = {},
) {
	const e = o.edge ?? 0.9;
	const A = px(at, a, 0, 0);
	const C = px(at, 0, c, 0);
	const oh = px(at, 0, 0, h);
	const Ah = px(at, a, 0, h);
	const Ch = px(at, 0, c, h);
	const Th = px(at, a, c, h);
	const rightFace: [number, number][] = [[...at], [...A], [...Ah], [...oh]];
	const leftFace: [number, number][] = [[...at], [...C], [...Ch], [...oh]];
	const topFace: [number, number][] = [[...oh], [...Ah], [...Th], [...Ch]];
	poly(ctx, rightFace, o.rightTone ?? PAPER_SHADE, e);
	poly(ctx, leftFace, o.leftTone ?? PAPER_DARK, e);
	poly(ctx, topFace, o.topTone ?? PAPER, e);
	if (o.hatch) {
		hatchQuad(ctx, rightFace, HATCH_VERT, 4.5, 0.4);
		hatchQuad(ctx, leftFace, HATCH_VERT, 3.2, 0.5);
		// cross-hatch the darkest face
		hatchQuad(ctx, leftFace, HATCH_V, 4.6, 0.3);
		hatchQuad(ctx, topFace, HATCH_U, 6.5, 0.22);
	}
}

/** Projected circle of radius r in the plane perpendicular to `axis`. */
function projCircle(
	center: P2,
	axis: "u" | "v" | "w",
	r: number,
	segments = 24,
): [number, number][] {
	const pts: [number, number][] = [];
	// plane spanned by the two other axes, projected
	const e1: P2 = axis === "w" ? [UX, UY] : [0, -1];
	const e2: P2 = axis === "u" ? [-UX, UY] : axis === "v" ? [UX, UY] : [-UX, UY];
	for (let i = 0; i < segments; i++) {
		const th = (i / segments) * Math.PI * 2;
		pts.push([
			center[0] + r * (Math.cos(th) * e1[0] + Math.sin(th) * e2[0]),
			center[1] + r * (Math.cos(th) * e1[1] + Math.sin(th) * e2[1]),
		]);
	}
	return pts;
}

/** Cylinder along an axis. anchor = center of the near (front) cap. */
function cylinder(
	ctx: Ctx2D,
	at: P2,
	axis: "u" | "v" | "w",
	r: number,
	len: number,
	o: {
		tone?: string;
		capTone?: string;
		edge?: number;
		bands?: number;
		hatch?: boolean;
	} = {},
) {
	const e = o.edge ?? 0.9;
	const far: P2 =
		axis === "u"
			? px(at, len, 0, 0)
			: axis === "v"
				? px(at, 0, len, 0)
				: px(at, 0, 0, len);
	const nearC = projCircle(at, axis, r);
	const farC = projCircle(far, axis, r);
	const ax = axis === "u" ? [UX, UY] : axis === "v" ? [-UX, UY] : [0, -1];
	const pn = [-ax[1], ax[0]];
	const dotp = (p: [number, number]) => p[0] * pn[0] + p[1] * pn[1];
	const hi = (pts: [number, number][]) =>
		pts.reduce((a, b) => (dotp(b) > dotp(a) ? b : a));
	const lo = (pts: [number, number][]) =>
		pts.reduce((a, b) => (dotp(b) < dotp(a) ? b : a));
	const body: [number, number][] = [hi(nearC), hi(farC), lo(farC), lo(nearC)];
	poly(ctx, body, o.tone ?? PAPER, e);
	if (o.hatch) {
		hatchQuad(ctx, body, Math.atan2(ax[1], ax[0]) + Math.PI / 2, 3.5, 0.35);
	}
	poly(ctx, farC, o.capTone ?? PAPER_SHADE, e);
	poly(ctx, nearC, o.tone ?? PAPER, e);
	// segment bands along the tube
	if (o.bands) {
		ctx.strokeStyle = INK;
		ctx.lineWidth = 0.7;
		for (let i = 1; i <= o.bands; i++) {
			const c: P2 =
				axis === "u"
					? px(at, (len * i) / (o.bands + 1), 0, 0)
					: axis === "v"
						? px(at, 0, (len * i) / (o.bands + 1), 0)
						: px(at, 0, 0, (len * i) / (o.bands + 1));
			const ring = projCircle(c, axis, r);
			ctx.beginPath();
			ctx.moveTo(ring[0][0], ring[0][1]);
			for (const p of ring.slice(1)) ctx.lineTo(p[0], p[1]);
			ctx.closePath();
			ctx.stroke();
		}
	}
}

/** Staircase. dir=+1 descends along -u (down-left), dir=-1 along -v
 * (down-right). anchor = top-back corner of the highest tread. */
function staircase(
	ctx: Ctx2D,
	at: P2,
	steps: number,
	tread: number,
	rise: number,
	depth: number,
	dir: 1 | -1 = 1,
	opts: { edge?: number; hatch?: boolean } = {},
) {
	const edge = opts.edge ?? 0.85;
	const D = (du: number, dv: number, dw: number): [number, number, number] =>
		dir === 1 ? [du, dv, dw] : [dv, du, dw];
	for (let i = 0; i < steps; i++) {
		const o: P2 = px(at, ...D(-i * tread, 0, -i * rise));
		const treadFace: [number, number][] = [
			[...o],
			[...px(o, ...D(-tread, 0, 0))],
			[...px(o, ...D(-tread, depth, 0))],
			[...px(o, ...D(0, depth, 0))],
		];
		poly(ctx, treadFace, PAPER, edge);
		const ro: P2 = px(o, ...D(-tread, 0, 0));
		const riser: [number, number][] = [
			[...ro],
			[...px(ro, ...D(0, depth, 0))],
			[...px(ro, ...D(0, depth, -rise))],
			[...px(ro, ...D(0, 0, -rise))],
		];
		poly(ctx, riser, PAPER_SHADE, edge);
		if (opts.hatch) hatchQuad(ctx, riser, HATCH_VERT, 3.4, 0.4);
		const side: [number, number][] = [
			[...o],
			[...px(o, ...D(-tread, 0, 0))],
			[...px(o, ...D(-tread, 0, -rise))],
			[...px(o, ...D(0, 0, -rise))],
		];
		poly(ctx, side, PAPER_DARK, edge * 0.8);
		if (opts.hatch) hatchQuad(ctx, side, HATCH_VERT, 2.8, 0.5);
	}
}

/** Lattice block: box with dark window grid on the given front face. */
function lattice(
	ctx: Ctx2D,
	at: P2,
	a: number,
	c: number,
	h: number,
	windows: { face: "u" | "v"; cols: number; rows: number },
	o: BoxOpts = {},
) {
	box(ctx, at, a, c, h, o);
	const along = windows.face === "u" ? a : c;
	const mw = along / (windows.cols * 2 + 1);
	const mh = h / (windows.rows * 2 + 1);
	ctx.fillStyle = INK;
	for (let i = 0; i < windows.cols; i++) {
		for (let j = 0; j < windows.rows; j++) {
			const d1 = mw * (1 + i * 2);
			const dw = mh * (1 + j * 2);
			const q: [number, number][] = [0, 1, 1, 0].map((k, idx) => {
				const dd = d1 + k * mw;
				const dh = dw + (idx >= 2 ? mh : 0);
				return windows.face === "u" ? px(at, dd, 0, dh) : px(at, 0, dd, dh);
			}) as [number, number][];
			poly(ctx, [q[0], q[1], q[2], q[3]], INK, 0);
		}
	}
}

/** Thin rod between two screen points, with rounded ends. */
function rod(
	ctx: Ctx2D,
	a: P2,
	b: P2,
	r: number,
	tone = PAPER_SHADE,
	edge = 0.7,
) {
	const dx = b[0] - a[0];
	const dy = b[1] - a[1];
	const l = Math.hypot(dx, dy) || 1;
	const nx = (-dy / l) * r;
	const ny = (dx / l) * r;
	poly(
		ctx,
		[
			[a[0] + nx, a[1] + ny],
			[b[0] + nx, b[1] + ny],
			[b[0] - nx, b[1] - ny],
			[a[0] - nx, a[1] - ny],
		],
		tone,
		edge,
	);
}

/** Ball-ended handle rod (the knobs poking out right). */
function knobRod(ctx: Ctx2D, a: P2, b: P2, r: number) {
	rod(ctx, a, b, r);
	ctx.beginPath();
	ctx.arc(b[0], b[1], r * 2.2, 0, Math.PI * 2);
	ctx.fillStyle = PAPER;
	ctx.fill();
	ctx.strokeStyle = INK;
	ctx.lineWidth = 0.8;
	ctx.stroke();
}

/** Vertical screw: threaded shaft + flat disc head. The rotating slot is
 * drawn by drawMovingParts (positions in SCREW_HEADS). */
function screw(ctx: Ctx2D, at: P2, h: number, r: number) {
	rod(ctx, at, [at[0], at[1] - h], r, PAPER_SHADE);
	ctx.strokeStyle = INK;
	ctx.lineWidth = 0.5;
	const n = Math.max(3, Math.floor(h / 6.5));
	for (let i = 1; i < n; i++) {
		const y = at[1] - (i / n) * h;
		ctx.beginPath();
		ctx.moveTo(at[0] - r, y + 1.1);
		ctx.lineTo(at[0] + r, y - 1.1);
		ctx.stroke();
	}
	const hy = at[1] - h;
	const hr = r * 2.6;
	ctx.beginPath();
	ctx.ellipse(at[0], hy, hr, hr * 0.4, 0, 0, Math.PI * 2);
	ctx.fillStyle = PAPER;
	ctx.fill();
	ctx.strokeStyle = INK;
	ctx.lineWidth = 0.85;
	ctx.stroke();
	// side of the disc head
	ctx.beginPath();
	ctx.ellipse(at[0], hy + 2.4, hr, hr * 0.4, 0, 0, Math.PI);
	ctx.stroke();
}

/** Coil-spring screw: vertical rod wrapped in a visible coil. */
function coilScrew(ctx: Ctx2D, at: P2, h: number, r: number) {
	rod(ctx, at, [at[0], at[1] - h], r * 0.5, PAPER_SHADE);
	ctx.strokeStyle = INK;
	ctx.lineWidth = 0.85;
	const coils = Math.floor(h / 9);
	for (let i = 0; i < coils; i++) {
		const y = at[1] - 4 - i * 9;
		ctx.beginPath();
		ctx.ellipse(at[0], y, r, r * 0.42, 0, 0.15 * Math.PI, 1.1 * Math.PI);
		ctx.stroke();
	}
	ctx.beginPath();
	ctx.ellipse(at[0], at[1] - h, r * 1.4, r * 0.55, 0, 0, Math.PI * 2);
	ctx.fillStyle = PAPER;
	ctx.fill();
	ctx.stroke();
}

/** Big dial knob seen at an angle (the "valve"); slot via drawMovingParts. */
function dialKnob(ctx: Ctx2D, at: P2, r: number) {
	ctx.beginPath();
	ctx.ellipse(at[0], at[1] + r * 0.28, r, r * 0.5, 0, 0, Math.PI * 2);
	ctx.fillStyle = PAPER_SHADE;
	ctx.fill();
	ctx.strokeStyle = INK;
	ctx.lineWidth = 1.0;
	ctx.stroke();
	ctx.beginPath();
	ctx.ellipse(at[0], at[1], r, r * 0.5, 0, 0, Math.PI * 2);
	ctx.fillStyle = PAPER;
	ctx.fill();
	ctx.stroke();
	// knurl ticks around the rim
	ctx.lineWidth = 0.6;
	for (let i = 0; i < 16; i++) {
		const a = (i / 16) * Math.PI * 2;
		ctx.beginPath();
		ctx.moveTo(at[0] + Math.cos(a) * r * 0.86, at[1] + Math.sin(a) * r * 0.43);
		ctx.lineTo(at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r * 0.5);
		ctx.stroke();
	}
}

/** Ornate finial: turned post with ball + horns (top of the tall tower). */
function finial(ctx: Ctx2D, at: P2, s: number) {
	rod(ctx, at, [at[0], at[1] - 26 * s], 2.4 * s, PAPER);
	ctx.beginPath();
	ctx.arc(at[0], at[1] - 32 * s, 7 * s, 0, Math.PI * 2);
	ctx.fillStyle = PAPER;
	ctx.fill();
	ctx.strokeStyle = INK;
	ctx.lineWidth = 0.9;
	ctx.stroke();
	// horns
	for (const dir of [-1, 1]) {
		ctx.beginPath();
		ctx.moveTo(at[0] + dir * 4 * s, at[1] - 36 * s);
		ctx.quadraticCurveTo(
			at[0] + dir * 16 * s,
			at[1] - 44 * s,
			at[0] + dir * 13 * s,
			at[1] - 52 * s,
		);
		ctx.lineWidth = 1.6 * s;
		ctx.stroke();
		ctx.beginPath();
		ctx.arc(at[0] + dir * 13 * s, at[1] - 53 * s, 2.4 * s, 0, Math.PI * 2);
		ctx.fillStyle = PAPER;
		ctx.fill();
		ctx.lineWidth = 0.8;
		ctx.stroke();
	}
	ctx.beginPath();
	ctx.arc(at[0], at[1] - 44 * s, 3.4 * s, 0, Math.PI * 2);
	ctx.fillStyle = PAPER;
	ctx.fill();
	ctx.stroke();
}

/** Compressed spring: stacked squashed tori narrowing downward. */
function springStack(ctx: Ctx2D, at: P2, r: number, coils: number, h: number) {
	const step = h / coils;
	for (let i = 0; i < coils; i++) {
		const y = at[1] + i * step;
		const rr = r * (1 - i * 0.055);
		ctx.beginPath();
		ctx.ellipse(at[0], y, rr, rr * 0.36, 0, 0, Math.PI * 2);
		ctx.fillStyle = i % 2 ? PAPER_SHADE : PAPER;
		ctx.fill();
		ctx.strokeStyle = INK;
		ctx.lineWidth = 1.0;
		ctx.stroke();
	}
}

/** Bell collar: the flaring base under the spring that becomes the pen. */
function bellCollar(ctx: Ctx2D) {
	// flaring bell profile, center x=641, top y=1005, bottom y=1060
	ctx.beginPath();
	ctx.moveTo(605, 1005);
	ctx.bezierCurveTo(592, 1030, 580, 1046, 574, 1056);
	ctx.lineTo(708, 1056);
	ctx.bezierCurveTo(702, 1046, 690, 1030, 677, 1005);
	ctx.closePath();
	ctx.fillStyle = PAPER_SHADE;
	ctx.fill();
	ctx.strokeStyle = INK;
	ctx.lineWidth = 1.1;
	ctx.stroke();
	// stacked rings
	for (const [y, rw, rh] of [
		[1005, 37, 10],
		[1024, 46, 12],
		[1044, 56, 14],
	] as const) {
		ctx.beginPath();
		ctx.ellipse(641, y, rw, rh, 0, 0, Math.PI * 2);
		ctx.fillStyle = PAPER;
		ctx.fill();
		ctx.strokeStyle = INK;
		ctx.lineWidth = 1.0;
		ctx.stroke();
	}
}

/** The fountain-pen nib: pure 2D bezier art, traced from the reference. */
function penNib(ctx: Ctx2D) {
	// body: shoulders flare from the collar then taper to the tip at (641,1436)
	ctx.beginPath();
	ctx.moveTo(583, 1058);
	ctx.bezierCurveTo(565, 1125, 589, 1215, 611, 1300);
	ctx.bezierCurveTo(625, 1355, 635, 1410, 641, 1436);
	ctx.bezierCurveTo(647, 1410, 657, 1355, 671, 1300);
	ctx.bezierCurveTo(693, 1215, 717, 1125, 699, 1058);
	ctx.closePath();
	ctx.fillStyle = PAPER;
	ctx.fill();
	ctx.strokeStyle = INK;
	ctx.lineWidth = 1.3;
	ctx.stroke();
	// darker flanks
	ctx.beginPath();
	ctx.moveTo(583, 1058);
	ctx.bezierCurveTo(565, 1125, 589, 1215, 611, 1300);
	ctx.bezierCurveTo(601, 1215, 592, 1132, 600, 1064);
	ctx.closePath();
	ctx.fillStyle = PAPER_DARK;
	ctx.fill();
	ctx.beginPath();
	ctx.moveTo(699, 1058);
	ctx.bezierCurveTo(717, 1125, 693, 1215, 671, 1300);
	ctx.bezierCurveTo(681, 1215, 690, 1132, 682, 1064);
	ctx.closePath();
	ctx.fill();
	// hatch shading along the flanks
	ctx.strokeStyle = INK;
	ctx.lineWidth = 0.55;
	ctx.globalAlpha = 0.5;
	for (let i = 0; i < 12; i++) {
		const k = i / 12;
		ctx.beginPath();
		ctx.moveTo(596 + k * 18, 1075 + k * 8);
		ctx.quadraticCurveTo(604 + k * 16, 1170, 618 + k * 12, 1290 - k * 18);
		ctx.stroke();
		ctx.beginPath();
		ctx.moveTo(686 - k * 18, 1075 + k * 8);
		ctx.quadraticCurveTo(678 - k * 16, 1170, 664 - k * 12, 1290 - k * 18);
		ctx.stroke();
	}
	ctx.globalAlpha = 1;
	// slit + breather hole
	ctx.lineWidth = 1.5;
	ctx.beginPath();
	ctx.moveTo(641, 1229);
	ctx.lineTo(641, 1431);
	ctx.stroke();
	ctx.beginPath();
	ctx.arc(640, 1215, 13, 0, Math.PI * 2);
	ctx.fillStyle = INK;
	ctx.fill();
	// tip ball
	ctx.beginPath();
	ctx.arc(641, 1437, 4.5, 0, Math.PI * 2);
	ctx.fillStyle = PAPER;
	ctx.fill();
	ctx.strokeStyle = INK;
	ctx.lineWidth = 0.9;
	ctx.stroke();
}

/* ------------------------------------------------------------------ */
/* the machine — painter's order, hand-authored                        */
/* ------------------------------------------------------------------ */

/** The dark machinery mass: a hatched interior hull that ties the bright
 * parts into one body, exactly as the engraving's dense shadow-work does. */
function darkMass(ctx: Ctx2D) {
	const hull: [number, number][] = [
		[470, 290],
		[560, 200],
		[700, 165],
		[880, 185],
		[975, 215],
		[1040, 315],
		[1078, 465],
		[1075, 640],
		[1045, 800],
		[960, 900],
		[860, 990],
		[740, 1030],
		[620, 1020],
		[520, 970],
		[430, 890],
		[340, 790],
		[300, 680],
		[305, 560],
		[355, 460],
		[415, 380],
	];
	ctx.beginPath();
	ctx.moveTo(hull[0][0], hull[0][1]);
	for (const p of hull.slice(1)) ctx.lineTo(p[0], p[1]);
	ctx.closePath();
	ctx.fillStyle = "rgb(26,25,21)";
	ctx.fill();
	// engraved texture inside the mass: vertical hatch + sparse panel strokes
	ctx.save();
	ctx.clip();
	ctx.strokeStyle = "rgb(64,60,50)";
	ctx.lineWidth = 0.6;
	for (let x = 300; x < 1100; x += 5) {
		const wob = (hash1(x * 0.37) - 0.5) * 4;
		ctx.globalAlpha = 0.22 + 0.3 * hash1(x * 1.7);
		ctx.beginPath();
		ctx.moveTo(x + wob, 160);
		ctx.lineTo(x + wob * 0.5, 1040);
		ctx.stroke();
	}
	ctx.globalAlpha = 0.5;
	ctx.lineWidth = 0.8;
	for (let i = 0; i < 60; i++) {
		const sx = 320 + hash1(i * 13.7) * 740;
		const sy = 220 + hash1(i * 7.1) * 740;
		const len = 20 + hash1(i * 3.3) * 70;
		const dir = hash1(i) > 0.5 ? 1 : -1;
		ctx.beginPath();
		ctx.moveTo(sx, sy);
		ctx.lineTo(sx + len * UX * dir, sy + len * UY);
		ctx.stroke();
	}
	ctx.globalAlpha = 1;
	ctx.restore();
	// break the hull's smooth edge: irregular bg-colored bites along the rim
	ctx.save();
	ctx.strokeStyle = "#0a0a0a";
	ctx.lineCap = "round";
	for (let i = 0; i < hull.length; i++) {
		const a = hull[i];
		const b = hull[(i + 1) % hull.length];
		const segs = 3 + Math.floor(hash1(i * 7.7) * 3);
		for (let s = 0; s < segs; s++) {
			const t0 = s / segs + hash1(i * 3.1 + s) * 0.08;
			const t1 = t0 + 0.04 + hash1(i * 5.9 + s) * 0.12;
			ctx.lineWidth = 4 + hash1(i + s * 2.3) * 14;
			ctx.globalAlpha = 0.5 + 0.5 * hash1(i * 1.7 + s);
			ctx.beginPath();
			ctx.moveTo(a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0);
			ctx.lineTo(
				a[0] + (b[0] - a[0]) * Math.min(t1, 1),
				a[1] + (b[1] - a[1]) * Math.min(t1, 1),
			);
			ctx.stroke();
		}
	}
	ctx.restore();
}

export function drawMachine(ctx: CanvasRenderingContext2D, opts: MachineOpts) {
	const hatchOn = opts.stage >= 3;

	ctx.save();
	ctx.lineJoin = "round";
	ctx.lineCap = "round";

	/* ---------- the dark connective mass ---------- */
	darkMass(ctx);
	// central dark drum (the big shadowed cylinder through the frame)
	cylinder(ctx, [600, 520], "u", 54, 270, {
		tone: "rgb(58,54,44)",
		capTone: "rgb(38,36,30)",
		bands: 2,
		edge: 1.0,
	});
	// dark under-structure block below the frame
	box(ctx, [560, 930], 180, 120, 70, {
		hatch: hatchOn,
		topTone: "rgb(70,66,54)",
		rightTone: "rgb(48,45,37)",
		leftTone: "rgb(34,32,26)",
	});

	/* ---------- rear tie rods (behind everything) ---------- */
	rod(ctx, [385, 318], [1050, 300], 3.2);
	rod(ctx, [640, 585], [940, 578], 2.6);
	rod(ctx, [700, 782], [968, 776], 2.6);
	rod(ctx, [420, 1012], [560, 1016], 3.0);
	rod(ctx, [360, 470], [620, 452], 2.2);
	rod(ctx, [660, 660], [1000, 648], 2.2);
	// diagonal brace through the frame interior
	rod(ctx, [648, 792], [960, 470], 2.8);
	rod(ctx, [610, 590], [900, 792], 2.4);

	/* ---------- top cluster ---------- */
	// main lattice block along u: front-bottom corner at (455,295);
	// windows face the viewer-right (u face)
	lattice(
		ctx,
		[462, 308],
		190,
		60,
		140,
		{ face: "u", cols: 4, rows: 3 },
		{ hatch: hatchOn },
	);
	// ruler ticks on its top face
	ctx.strokeStyle = INK;
	ctx.lineWidth = 0.55;
	for (let i = 0; i < 18; i++) {
		const a = px([462, 300], 14 + i * 13, 60, 118);
		const b = px([462, 300], 14 + i * 13, 60 - (i % 4 === 0 ? 16 : 9), 118);
		ctx.beginPath();
		ctx.moveTo(a[0], a[1]);
		ctx.lineTo(b[0], b[1]);
		ctx.stroke();
	}
	// tall window tower behind-right of the lattice block
	lattice(
		ctx,
		[724, 372],
		56,
		40,
		200,
		{ face: "u", cols: 2, rows: 3 },
		{ hatch: hatchOn },
	);
	// X-bracing over the tower's lower panel
	ctx.strokeStyle = INK;
	ctx.lineWidth = 0.8;
	for (const [w0, w1] of [
		[10, 60],
		[60, 110],
	] as const) {
		const a = px([724, 372], 6, 0, w0);
		const b = px([724, 372], 50, 0, w1);
		const c = px([724, 372], 50, 0, w0);
		const d = px([724, 372], 6, 0, w1);
		ctx.beginPath();
		ctx.moveTo(a[0], a[1]);
		ctx.lineTo(b[0], b[1]);
		ctx.moveTo(c[0], c[1]);
		ctx.lineTo(d[0], d[1]);
		ctx.stroke();
	}
	// finial on the tower platform
	box(ctx, [716, 172], 70, 52, 16, { hatch: hatchOn });
	finial(ctx, [790, 158], 1.0);
	// screws on the lattice roof
	screw(ctx, [560, 172], 54, 4.2);
	screw(ctx, [660, 140], 44, 3.6);

	// top-right beam along -v: anchor at its front (lower-right) end
	box(ctx, [968, 330], 44, 210, 42, { hatch: hatchOn });
	screw(ctx, [880, 268], 40, 3.4);
	screw(ctx, [838, 296], 34, 3.0);
	// C-clamp on the beam + screw
	box(ctx, [912, 342], 52, 40, 46, { hatch: hatchOn });
	screw(ctx, [948, 262], 46, 4.0);
	// right head post with the big dial
	box(ctx, [952, 452], 96, 60, 108, { hatch: hatchOn });
	// stacked bracket blocks flanking the head post
	box(ctx, [1022, 420], 44, 34, 52, { hatch: hatchOn });
	box(ctx, [938, 500], 40, 30, 36, { hatch: hatchOn });
	dialKnob(ctx, [1014, 330], 26);

	/* ---------- telescope (points up-right along +u) ---------- */
	// stubby drum pair behind the big tube's left end
	cylinder(ctx, [206, 452], "u", 28, 58, { bands: 1 });
	cylinder(ctx, [246, 420], "u", 21, 46, {});
	cylinder(ctx, [272, 545], "u", 60, 128, { bands: 3, hatch: hatchOn });
	cylinder(ctx, [380, 464], "u", 46, 102, { bands: 2, hatch: hatchOn });
	cylinder(ctx, [465, 400], "u", 33, 86, { bands: 1, hatch: hatchOn });
	// eyepiece collar meets the lattice block
	cylinder(ctx, [536, 346], "u", 22, 40, {});
	// clamp assembly above the tube's left end (with its window opening)
	box(ctx, [262, 338], 92, 52, 68, { hatch: hatchOn });
	poly(
		ctx,
		[
			[...px([262, 338], 22, 14, 68)],
			[...px([262, 338], 68, 14, 68)],
			[...px([262, 338], 68, 38, 68)],
			[...px([262, 338], 22, 38, 68)],
		],
		INK,
		0.8,
	);
	// stand screws
	screw(ctx, [246, 368], 58, 4.2);
	screw(ctx, [312, 288], 46, 3.6);

	/* ---------- the open frame ---------- */
	// left vertical post
	box(ctx, [598, 838], 40, 34, 320, { hatch: hatchOn });
	// right fat post
	box(ctx, [948, 862], 74, 52, 400, { hatch: hatchOn });
	// mid tie rods through the frame (in front of posts' lower halves)
	rod(ctx, [610, 726], [952, 718], 3.4);
	// bottom rail along u from left post to right post
	box(ctx, [610, 792], 300, 30, 30, { hatch: hatchOn });
	// top rail: the engraver's horizontal cheat spanning the frame
	rod(ctx, [644, 400], [950, 390], 15, PAPER_SHADE, 0.9);
	rod(ctx, [644, 386], [950, 376], 2.2, PAPER, 0.6);

	/* ---------- the grand staircase (L-shaped, impossible) ---------- */
	// upper run: descends down-right (-v) from the lattice tower
	staircase(ctx, [795, 390], 6, 22, 16, 44, -1, { hatch: hatchOn });
	// lower run: descends down-left (-u) toward the left post
	staircase(ctx, [870, 458], 9, 24, 15, 46, 1, { hatch: hatchOn });
	// railing pins along the lower run's outer edge
	for (let i = 0; i < 5; i++) {
		const o2 = px([870, 458], -i * 48 - 10, 46, -i * 30 - 8);
		rod(ctx, o2, [o2[0], o2[1] - 26], 1.4, PAPER_SHADE);
		ctx.beginPath();
		ctx.arc(o2[0], o2[1] - 28, 2.4, 0, Math.PI * 2);
		ctx.fillStyle = PAPER;
		ctx.fill();
		ctx.strokeStyle = INK;
		ctx.lineWidth = 0.7;
		ctx.stroke();
	}
	// return platform at the corner
	box(ctx, [858, 492], 56, 48, 24, { hatch: hatchOn });
	// open bracket window under the platform
	box(ctx, [916, 662], 64, 40, 58, { hatch: hatchOn });
	poly(
		ctx,
		[
			[...px([916, 662], 14, 0, 16)],
			[...px([916, 662], 50, 0, 16)],
			[...px([916, 662], 50, 0, 44)],
			[...px([916, 662], 14, 0, 44)],
		],
		INK,
		0.8,
	);

	/* ---------- lower-left cluster ---------- */
	// stepped base block
	box(ctx, [222, 810], 90, 60, 96, { hatch: hatchOn });
	// long beam along u under the telescope
	box(ctx, [262, 652], 270, 34, 30, { hatch: hatchOn });
	// staircase riding the beam, descending down-left onto the base
	staircase(ctx, [418, 648], 10, 16, 7, 40, 1, { hatch: hatchOn });
	// screws with disc heads
	screw(ctx, [300, 655], 62, 4.4);
	screw(ctx, [268, 690], 48, 3.8);
	// coil-spring screws
	coilScrew(ctx, [488, 758], 76, 7);
	coilScrew(ctx, [572, 730], 66, 6);
	// tall vertical guide rod with clamp
	rod(ctx, [400, 762], [400, 512], 3.2, PAPER_SHADE);
	box(ctx, [386, 596], 30, 22, 18, { hatch: hatchOn });

	/* ---------- measuring post (far left, tall) ---------- */
	box(ctx, [222, 1010], 44, 36, 190, { hatch: hatchOn });
	ctx.strokeStyle = INK;
	ctx.lineWidth = 0.55;
	for (let i = 0; i < 14; i++) {
		const a = px([222, 1010], i % 4 === 0 ? 18 : 10, 0, 22 + i * 12);
		const b = px([222, 1010], 2, 0, 22 + i * 12);
		ctx.beginPath();
		ctx.moveTo(a[0], a[1]);
		ctx.lineTo(b[0], b[1]);
		ctx.stroke();
	}
	screw(ctx, [244, 822], 44, 3.8);

	/* ---------- right-side details ---------- */
	// bracket shelf on the right post
	box(ctx, [930, 668], 100, 40, 40, { hatch: hatchOn });
	// knob rods anchored into the right post
	knobRod(ctx, [1005, 485], [1082, 438], 3.0);
	knobRod(ctx, [1010, 655], [1092, 668], 3.0);
	knobRod(ctx, [1008, 566], [1088, 552], 2.6);
	// impossible weave: the diagonal brace re-emerges IN FRONT of structures
	// it started behind (drawn late = front), the classic Escher flip
	rod(ctx, [828, 606], [956, 474], 2.8);
	rod(ctx, [598, 586], [712, 583], 2.6);
	// floating cubelet (detached impossible fragment)
	box(ctx, [1082, 782], 54, 44, 50, { hatch: hatchOn });
	// small stair fragment below-right of the cubelet
	staircase(ctx, [1150, 716], 4, 24, 18, 30, -1, { hatch: hatchOn });

	/* ---------- bottom convergence ---------- */
	// left vertical post of the bottom cluster
	box(ctx, [428, 1008], 42, 34, 170, { hatch: hatchOn });
	screw(ctx, [452, 838], 40, 3.6);
	// spring sits behind the converging beams
	springStack(ctx, [641, 852], 42, 5, 78);
	// converging beams: left one along -v (descends toward the spring)
	box(ctx, [618, 995], 40, 210, 44, { hatch: hatchOn });
	// right one along -u
	box(ctx, [658, 1005], 200, 42, 44, { hatch: hatchOn });
	// blocks stacked at the right beam's top end
	box(ctx, [690, 908], 60, 44, 40, { hatch: hatchOn });
	staircase(ctx, [850, 905], 5, 24, 18, 32, 1, { hatch: hatchOn });
	bellCollar(ctx);

	/* ---------- the pen ---------- */
	penNib(ctx);

	/* ---------- stage-3 speckle wear ---------- */
	if (opts.stage >= 3) {
		ctx.fillStyle = "rgba(16,16,16,0.45)";
		for (let i = 0; i < 420; i++) {
			const sx = 220 + hash1(i * 3.1) * 900;
			const sy = 90 + hash1(i * 7.7) * 980;
			ctx.fillRect(sx, sy, hash1(i) > 0.5 ? 1.2 : 0.8, 0.8);
		}
	}

	ctx.restore();
}
