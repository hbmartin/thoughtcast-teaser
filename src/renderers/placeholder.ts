import { INK_DARK, RIPPLE } from "~/lib/scene/constants";
import { type TextAtlas, renderTextAtlas } from "~/lib/scene/text-layer";
import type {
	FrameState,
	Quality,
	Renderer,
	SceneLayout,
} from "~/lib/scene/types";

/** Temporary stand-in while the real renderers are built: proves the host
 * lifecycle, layout solver, sims and text pipeline end to end. */
export function createPlaceholderRenderer(label: string): Renderer {
	let ctx: CanvasRenderingContext2D | null = null;
	let dpr = 1;
	let atlas: TextAtlas | null = null;
	let atlasEpoch = -1;

	return {
		async init(canvas, layout, quality) {
			ctx = canvas.getContext("2d");
			if (!ctx) throw new Error("2d context unavailable");
			dpr = quality.dpr;
			atlas = renderTextAtlas(layout.scale, dpr, true);
		},
		resize(layout, quality) {
			dpr = quality.dpr;
			atlas = renderTextAtlas(layout.scale, dpr, true);
		},
		frame(state: FrameState, layout: SceneLayout) {
			if (!ctx) return;
			if (state.textEpoch !== atlasEpoch) {
				atlasEpoch = state.textEpoch;
				atlas = renderTextAtlas(layout.scale, dpr, true);
			}
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.fillStyle = INK_DARK;
			ctx.fillRect(0, 0, layout.width, layout.height);

			ctx.strokeStyle = "rgba(214,208,194,0.25)";
			ctx.strokeRect(
				layout.column.x,
				layout.column.y,
				layout.column.w,
				layout.column.h,
			);
			ctx.strokeRect(
				layout.machineRect.x,
				layout.machineRect.y,
				layout.machineRect.w,
				layout.machineRect.h,
			);

			// crests as expanding ellipses
			const maxR = RIPPLE.maxRadius * layout.scale;
			for (const c of state.crests) {
				ctx.beginPath();
				ctx.ellipse(
					layout.rippleCenter.x,
					layout.rippleCenter.y,
					Math.max(c.r * maxR, 1),
					Math.max(c.r * maxR * RIPPLE.squash, 0.5),
					0,
					0,
					Math.PI * 2,
				);
				ctx.strokeStyle = `rgba(214,208,194,${0.6 * c.life})`;
				ctx.stroke();
			}

			// waveform bars
			const n = state.signal.samples;
			const bw = layout.width / n;
			ctx.fillStyle = "rgba(214,208,194,0.5)";
			for (let i = 0; i < n; i += 2) {
				const h =
					state.signal.bars[i] * (layout.chart.bottom - layout.chart.top) * 0.4;
				ctx.fillRect(i * bw, layout.chart.baseline - h, bw, h * 1.5);
			}

			// drop
			if (state.drop.alpha > 0) {
				ctx.beginPath();
				ctx.arc(
					layout.nib.x,
					layout.nib.y + state.drop.y * layout.scale,
					Math.max(state.drop.radius * layout.scale, 0.5),
					0,
					Math.PI * 2,
				);
				ctx.fillStyle = `rgba(214,208,194,${state.drop.alpha})`;
				ctx.fill();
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

			ctx.fillStyle = "rgba(214,208,194,0.35)";
			ctx.font = "12px monospace";
			ctx.fillText(`${label} (placeholder)`, 12, 20);
		},
		dispose() {
			ctx = null;
			atlas = null;
		},
	};
}
