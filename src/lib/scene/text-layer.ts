import { COMPOSITION, COPY, FONT_FAMILY } from "./constants";
import { hash1 } from "./prng";

/** The engraved text atlas: "ThoughtCast" (title band) stacked above the
 * caption ("Thoughts, transmitted." + "SEPTEMBER 2026"). Canvas renderers
 * drawImage the bands; WebGL renderers upload the atlas as one texture.
 * All sizes derive from the column scale so text tracks the layout. */

export interface TextAtlas {
	canvas: HTMLCanvasElement;
	/** atlas px rects for each band */
	title: { x: number; y: number; w: number; h: number };
	caption: { x: number; y: number; w: number; h: number };
}

const ENGRAVED_CREAM = "rgb(214, 208, 194)";
const UNDERLAY_DARK = "rgba(0, 0, 0, 0.55)";

function drawTracked(
	ctx: CanvasRenderingContext2D,
	text: string,
	cx: number,
	baseline: number,
	tracking: number,
	seed: number,
) {
	// Per-char fillText with measured advances — canvas letterSpacing is
	// unreliable across engines. Per-word ±0.3px vertical jitter (letterpress).
	const widths = [...text].map((ch) => ctx.measureText(ch).width);
	const total =
		widths.reduce((a, b) => a + b, 0) + tracking * (text.length - 1);
	let x = cx - total / 2;
	let word = 0;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (ch === " ") word++;
		const jitter = (hash1(seed + word * 7.3) - 0.5) * 0.6;
		ctx.fillStyle = UNDERLAY_DARK;
		ctx.fillText(ch, x + 0.6, baseline + jitter + 0.6);
		ctx.fillStyle = ENGRAVED_CREAM;
		ctx.fillText(ch, x, baseline + jitter);
		x += widths[i] + tracking;
	}
}

/**
 * @param scale css px per source px (layout.scale)
 * @param dpr device pixel ratio applied to the atlas
 */
export function renderTextAtlas(
	scale: number,
	dpr: number,
	fontLoaded: boolean,
): TextAtlas {
	const family = fontLoaded
		? `"${FONT_FAMILY}", Georgia, serif`
		: "Georgia, serif";
	const k = scale * dpr;

	const w = Math.max(2, Math.round(COMPOSITION.width * k));
	const titleH = Math.max(2, Math.round(COMPOSITION.titleBand * k));
	const captionH = Math.max(2, Math.round(COMPOSITION.captionBand * k));

	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = titleH + captionH;
	const ctx = canvas.getContext("2d");
	if (!ctx)
		return {
			canvas,
			title: { x: 0, y: 0, w, h: titleH },
			caption: { x: 0, y: titleH, w, h: captionH },
		};

	ctx.textBaseline = "alphabetic";
	ctx.textAlign = "left";

	// Title: ~100 source px tall, centered in the title band.
	const titleSize = 96 * k;
	ctx.font = `500 ${titleSize}px ${family}`;
	drawTracked(ctx, COPY.title, w / 2, titleH * 0.78, titleSize * 0.14, 1.7);

	// Caption: italic tagline over the letterspaced date.
	const tagSize = 44 * k;
	ctx.font = `italic 400 ${tagSize}px ${family}`;
	drawTracked(
		ctx,
		COPY.tagline,
		w / 2,
		titleH + captionH * 0.42,
		tagSize * 0.06,
		5.1,
	);

	const dateSize = 30 * k;
	ctx.font = `500 ${dateSize}px ${family}`;
	drawTracked(
		ctx,
		COPY.date,
		w / 2,
		titleH + captionH * 0.85,
		dateSize * 0.3,
		9.4,
	);

	return {
		canvas,
		title: { x: 0, y: 0, w, h: titleH },
		caption: { x: 0, y: titleH, w, h: captionH },
	};
}
