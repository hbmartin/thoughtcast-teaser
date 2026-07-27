export type VariantId =
	| "hybrid-webgl"
	| "hybrid-canvas"
	| "overlays-webgl"
	| "procedural-canvas";

export interface Quality {
	/** device pixel ratio actually applied to the canvas */
	dpr: number;
	/** coarse pointer / narrow viewport — renderers cut geometry & effects */
	low: boolean;
}

export interface Rect {
	x: number;
	y: number;
	w: number;
	h: number;
}

/** Extended-scene fit: the composed poster column (title band + plate +
 * caption band, in source-px units) contain-fit into the viewport; ripples,
 * chart and background extend to the viewport edges. All output in CSS px. */
export interface SceneLayout {
	width: number;
	height: number;
	/** css px per source px */
	scale: number;
	column: Rect;
	/** machine-pen crop placement */
	machineRect: Rect;
	nib: { x: number; y: number };
	rippleCenter: { x: number; y: number };
	chart: { top: number; bottom: number; baseline: number; gridPitch: number };
	titleBand: Rect;
	captionBand: Rect;
	/** map source-space coords into CSS px */
	srcToCss(x: number, y: number): { x: number; y: number };
}

export type DropPhase = "grow" | "neck" | "fall" | "impact" | "rest";

export interface DropState {
	phase: DropPhase;
	/** css-independent: offsets/radii in source px, renderers scale */
	y: number; // offset below nib tip
	radius: number;
	scaleX: number;
	scaleY: number;
	alpha: number;
	/** 0..1, decays after impact */
	flash: number;
}

export interface Crest {
	/** current position along the ellipse radius, 0..1 of RIPPLE.maxRadius */
	r: number;
	/** brightness multiplier */
	strength: number;
	/** 0..1 remaining life */
	life: number;
	/** travel rate, r units per second (per-crest variety) */
	speed: number;
	/** alternates per spawn; picks gold vs teal in the mixed accent */
	tint: 0 | 1;
}

export interface SignalState {
	/** normalized bar amplitudes sampled across full viewport width, 0..1 */
	bars: Float32Array;
	/** normalized line y (-1..1 about baseline) across full viewport width */
	line: Float32Array;
	/** pointer lift factor per sample, 0..1 */
	lift: Float32Array;
	samples: number;
}

export interface AccentState {
	/** resolved rgb 0..1 (gold in the mixed mode) */
	rgb: [number, number, number];
	/** second tone (teal), used by mixed-aware renderers */
	rgb2: [number, number, number];
	/** mixed mode: crests alternate rgb/rgb2, chart goes two-tone */
	mixed: boolean;
	/** 0 = mono, 1 = fully tinted */
	amount: number;
}

export interface Settings {
	version: 1;
	float: boolean;
	shimmer: boolean;
	parts: boolean;
	parallax: boolean;
	/** 0 mono, 1 gold, 2 teal, 3 mixed gold+teal */
	accent: 0 | 1 | 2 | 3;
}

export interface PointerState {
	/** normalized -1..1, lerped */
	x: number;
	y: number;
	/** css px */
	cssX: number;
	cssY: number;
	active: boolean;
}

export interface FrameState {
	t: number;
	dt: number;
	reduced: boolean;
	settings: Settings;
	pointer: PointerState;
	accent: AccentState;
	crests: Crest[];
	drop: DropState;
	signal: SignalState;
	/** bumps when the text layer must be re-drawn (late font load) */
	textEpoch: number;
}

export interface Renderer {
	init(
		canvas: HTMLCanvasElement,
		layout: SceneLayout,
		quality: Quality,
	): Promise<void>;
	resize(layout: SceneLayout, quality: Quality): void;
	frame(state: FrameState, layout: SceneLayout): void;
	dispose(): void;
}

export type RendererFactory = () => Renderer;
