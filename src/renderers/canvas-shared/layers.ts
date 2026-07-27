/** Offscreen Canvas 2D layer helpers shared by the canvas renderers. */

export interface Layer {
	canvas: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D;
}

/** Offscreen layer at device resolution with the dpr transform pre-applied,
 * so painters work in css px. Rebuild on resize, never per frame. */
export function createLayer(width: number, height: number, dpr: number): Layer {
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.round(width * dpr));
	canvas.height = Math.max(1, Math.round(height * dpr));
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("2d context unavailable");
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	return { canvas, ctx };
}
