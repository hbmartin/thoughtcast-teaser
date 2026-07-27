import type { VariantId } from "./types";

export interface VariantMeta {
	id: VariantId;
	title: string;
	tech: "WebGL" | "Canvas 2D";
	approach: string;
	blurb: string;
	path: string;
	hasMovingParts: boolean;
	isWebgl: boolean;
}

export const VARIANTS: VariantMeta[] = [
	{
		id: "hybrid-webgl",
		title: "Hybrid · WebGL",
		tech: "WebGL",
		approach: "Hybrid",
		blurb:
			"Machine and pen from the engraving; ripples, chart and background rendered live in a fragment shader. Heat-shimmer refraction and glow halos.",
		path: "/v/hybrid-webgl",
		hasMovingParts: false,
		isWebgl: true,
	},
	{
		id: "hybrid-canvas",
		title: "Hybrid · Canvas",
		tech: "Canvas 2D",
		approach: "Hybrid",
		blurb:
			"The same hybrid design drawn with Canvas 2D pen strokes — hand-jittered line work and an ink-bleed blot when the drop lands.",
		path: "/v/hybrid-canvas",
		hasMovingParts: false,
		isWebgl: false,
	},
	{
		id: "overlays-webgl",
		title: "Overlays · WebGL",
		tech: "WebGL",
		approach: "Light overlays",
		blurb:
			"The full engraving untouched, brought to life with light alone — shimmer over the baked ripples, breathing glow, film grain.",
		path: "/v/overlays-webgl",
		hasMovingParts: false,
		isWebgl: true,
	},
	{
		id: "procedural-canvas",
		title: "Procedural · Canvas",
		tech: "Canvas 2D",
		approach: "Fully procedural",
		blurb:
			"Every line drawn in code — the impossible machine recreated part by part, with genuinely turning screws and valve wheels.",
		path: "/v/procedural-canvas",
		hasMovingParts: true,
		isWebgl: false,
	},
];

export function variantById(id: VariantId): VariantMeta {
	const v = VARIANTS.find((v) => v.id === id);
	if (!v) throw new Error(`unknown variant ${id}`);
	return v;
}
