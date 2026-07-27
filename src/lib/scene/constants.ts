// Measured geometry of the reference engraving (escher_pen_antenna_graph_shadow.webp,
// 1280x1920). All values are SOURCE pixels, origin top-left, y down.
// Crop rects must mirror scripts/prepare-assets.mjs (CROPS).

export const SOURCE = { width: 1280, height: 1920 } as const;

/** Cream paper border width incl. safety margin; crops exclude it. */
export const BORDER = 40;

/** Inner plate (border removed) — what plate-full.webp contains. */
export const PLATE = {
	x: BORDER,
	y: BORDER,
	width: 1200,
	height: 1840,
} as const;

/** Machine + pen crop — what machine-pen.webp contains. */
export const MACHINE_CROP = {
	x: BORDER,
	y: BORDER,
	width: 1200,
	height: 1420,
} as const;

/** Below this source y, the machine-pen texture is masked to the nib silhouette
 * (baked ripple arcs start at ~y=1265; 25px safety). */
export const MASK_START_Y = 1240;

/** Nib geometry (source px). */
export const NIB = {
	tip: { x: 641, y: 1438 },
	breatherHole: { x: 640, y: 1215, r: 13 },
	shouldersY: 1055,
} as const;

/** Nib silhouette half-width profile for the hybrid mask: [sourceY, halfWidth].
 * Measured from bright-metal pixel runs (1240-1360) + visual trace below.
 * Mask adds its own outward margin; centered on NIB.tip.x. */
export const NIB_PROFILE: ReadonlyArray<readonly [number, number]> = [
	[1236, 68],
	[1260, 60],
	[1290, 52],
	[1320, 42],
	[1350, 31],
	[1380, 21],
	[1410, 12],
	[1428, 7],
	[1442, 0],
];

/** Ripple field (source px). */
export const RIPPLE = {
	center: { x: 640, y: 1445 },
	/** outermost distinct ring, semi-major axis */
	maxRadius: 540,
	/** ellipse squash: semi-minor / semi-major */
	squash: 0.38,
	/** approximate ring count in the reference field */
	ringCount: 58,
} as const;

/** Chart band (source px). */
export const CHART = {
	top: 1560,
	bottom: 1860,
	baseline: 1745,
	gridPitch: 70,
	/** secondary waveform cluster offsets from center, fraction of source width */
	clusters: [0.2, 0.32],
} as const;

/** Dimetric projection measured from the machine: receding axes at ±36.5°. */
export const PROJECTION = {
	u: { x: 0.804, y: -0.595 },
	v: { x: -0.804, y: -0.595 },
	w: { x: 0, y: -1 },
} as const;

/** Our composed poster column: title band + inner plate + caption band,
 * all in source-px units. Layout scales this into the viewport. */
export const COMPOSITION = {
	titleBand: 150,
	captionBand: 110,
	width: PLATE.width,
	height: 150 + PLATE.height + 110,
} as const;

/** Palette. */
export const INK_DARK = "#0a0a0a";
export const STROKE_CREAM = { r: 211, g: 204, b: 189 } as const;
export const PAPER_TONE = { r: 216, g: 210, b: 196 } as const;
export const ACCENTS = {
	gold: "#e8c37a",
	teal: "#6fe0d8",
} as const;

/** Copy. */
export const COPY = {
	title: "ThoughtCast",
	tagline: "Thoughts, transmitted.",
	date: "SEPTEMBER 2026",
} as const;

export const ASSET_PATHS = {
	plateFull: "/scene/plate-full.webp",
	machinePen: "/scene/machine-pen.webp",
	reference: "/scene/reference.webp",
} as const;

export const FONT_FAMILY = "Cormorant Garamond";
