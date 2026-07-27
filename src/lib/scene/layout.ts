import {
	BORDER,
	CHART,
	COMPOSITION,
	MACHINE_CROP,
	NIB,
	RIPPLE,
} from "./constants";
import type { SceneLayout } from "./types";

/** Extended-scene fit solver. Pure: (viewport css px) -> SceneLayout.
 * The composed column (title band + inner plate + caption band) contain-fits
 * the viewport; everything else extends to the edges. */
export function solveLayout(width: number, height: number): SceneLayout {
	const scale = Math.min(
		width / COMPOSITION.width,
		height / COMPOSITION.height,
	);
	const colW = COMPOSITION.width * scale;
	const colH = COMPOSITION.height * scale;
	const colX = (width - colW) / 2;
	const colY = (height - colH) / 2;

	// Source-space -> css: the plate's top-left (BORDER,BORDER) lands below the
	// title band.
	const srcToCss = (x: number, y: number) => ({
		x: colX + (x - BORDER) * scale,
		y: colY + (COMPOSITION.titleBand + (y - BORDER)) * scale,
	});

	const machineTL = srcToCss(MACHINE_CROP.x, MACHINE_CROP.y);
	const nib = srcToCss(NIB.tip.x, NIB.tip.y);
	const rippleCenter = srcToCss(RIPPLE.center.x, RIPPLE.center.y);
	const chartTop = srcToCss(0, CHART.top).y;
	const chartBottom = srcToCss(0, CHART.bottom).y;
	const baseline = srcToCss(0, CHART.baseline).y;

	return {
		width,
		height,
		scale,
		column: { x: colX, y: colY, w: colW, h: colH },
		machineRect: {
			x: machineTL.x,
			y: machineTL.y,
			w: MACHINE_CROP.width * scale,
			h: MACHINE_CROP.height * scale,
		},
		nib,
		rippleCenter,
		chart: {
			top: chartTop,
			bottom: chartBottom,
			baseline,
			gridPitch: CHART.gridPitch * scale,
		},
		titleBand: { x: colX, y: colY, w: colW, h: COMPOSITION.titleBand * scale },
		captionBand: {
			x: colX,
			y: colY + colH - COMPOSITION.captionBand * scale,
			w: colW,
			h: COMPOSITION.captionBand * scale,
		},
		srcToCss,
	};
}
