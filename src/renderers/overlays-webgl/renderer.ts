import { loadImage } from "~/lib/scene/assets";
import { ASSET_PATHS, PLATE, RIPPLE } from "~/lib/scene/constants";
import { SIGNAL_SAMPLES } from "~/lib/scene/signal";
import { renderTextAtlas } from "~/lib/scene/text-layer";
import type {
	FrameState,
	Quality,
	Rect,
	Renderer,
	SceneLayout,
} from "~/lib/scene/types";
import {
	createDataTexture,
	createGlContext,
	type GlContext,
	uploadTexture,
} from "../webgl-shared/gl";
import { FRAGMENT_SRC, VERTEX_SRC } from "./shaders";

/** Light-overlays renderer: the full engraving as one static texture, all
 * motion applied as light on top of the baked artwork (see shaders.ts). */
export function createRenderer(): Renderer {
	let ctx: GlContext | null = null;
	let quality: Quality = { dpr: 1, low: false };
	let plateTex: WebGLTexture | null = null;
	let textTex: WebGLTexture | null = null;
	let dataTex: ReturnType<typeof createDataTexture> | null = null;
	let uniforms: Record<string, WebGLUniformLocation | null> = {};
	let textSplit = 0.5;
	let atlasEpoch = -1;
	let fontLoaded = true;
	const dataBuf = new Uint8Array(SIGNAL_SAMPLES * 4);

	const U = (gl: WebGL2RenderingContext, program: WebGLProgram) => {
		const names = [
			"uRes",
			"uDpr",
			"uTime",
			"uPointer",
			"uAccent",
			"uAccentAmt",
			"uPlateTex",
			"uTextTex",
			"uDataTex",
			"uPlateRect",
			"uNib",
			"uRippleCenter",
			"uScale",
			"uChartRect",
			"uTitleRect",
			"uCaptionRect",
			"uTextSplit",
			"uCrests",
			"uDrop",
			"uDropMisc",
			"uToggles",
			"uSquash",
			"uMaxRadius",
		];
		const out: Record<string, WebGLUniformLocation | null> = {};
		for (const n of names) out[n] = gl.getUniformLocation(program, n);
		return out;
	};

	/** Where the plate artwork sits: the column minus the text bands. */
	const plateRect = (layout: SceneLayout): Rect => {
		const tl = layout.srcToCss(PLATE.x, PLATE.y);
		return {
			x: tl.x,
			y: tl.y,
			w: PLATE.width * layout.scale,
			h: PLATE.height * layout.scale,
		};
	};

	const uploadText = (gl: WebGL2RenderingContext, layout: SceneLayout) => {
		const atlas = renderTextAtlas(layout.scale, quality.dpr, fontLoaded);
		if (textTex) gl.deleteTexture(textTex);
		textTex = uploadTexture(gl, 1, atlas.canvas, { premultiply: true });
		textSplit = atlas.title.h / atlas.canvas.height;
	};

	let disposed = false;

	return {
		async init(canvas, layout, q) {
			quality = q;
			const plate = await loadImage(ASSET_PATHS.plateFull);
			// A disposed instance must never touch the canvas's shared GL
			// context — a stale useProgram would hijack the live renderer
			// (React StrictMode double-mounts race exactly this way).
			if (disposed) return;
			ctx = createGlContext(canvas, VERTEX_SRC, FRAGMENT_SRC);
			const { gl, program } = ctx;
			uniforms = U(gl, program);
			plateTex = uploadTexture(gl, 0, plate);
			uploadText(gl, layout);
			dataTex = createDataTexture(gl, 2, SIGNAL_SAMPLES);
			gl.uniform1i(uniforms.uPlateTex, 0);
			gl.uniform1i(uniforms.uTextTex, 1);
			gl.uniform1i(uniforms.uDataTex, 2);
		},
		resize(layout, q) {
			if (!ctx) return;
			quality = q;
			const { gl } = ctx;
			gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
			uploadText(gl, layout);
		},
		frame(state: FrameState, layout: SceneLayout) {
			if (!ctx || !dataTex) return;
			const { gl, program } = ctx;
			gl.useProgram(program);
			const u = uniforms;

			if (state.textEpoch !== atlasEpoch) {
				atlasEpoch = state.textEpoch;
				fontLoaded = true;
				uploadText(gl, layout);
			}

			for (let i = 0; i < SIGNAL_SAMPLES; i++) {
				dataBuf[i * 4] = Math.min(255, state.signal.bars[i] * 255);
				dataBuf[i * 4 + 1] = Math.min(
					255,
					(state.signal.line[i] * 0.5 + 0.5) * 255,
				);
				dataBuf[i * 4 + 2] = Math.min(255, state.signal.lift[i] * 255);
				dataBuf[i * 4 + 3] = 255;
			}
			dataTex.update(dataBuf);

			gl.uniform2f(u.uRes, layout.width, layout.height);
			gl.uniform1f(u.uDpr, quality.dpr);
			gl.uniform1f(u.uTime, state.t);
			const par = state.settings.parallax && !state.reduced ? 1 : 0;
			gl.uniform2f(u.uPointer, state.pointer.x * par, -state.pointer.y * par);
			gl.uniform3f(u.uAccent, ...state.accent.rgb);
			gl.uniform1f(u.uAccentAmt, state.accent.amount);
			const plate = plateRect(layout);
			gl.uniform4f(u.uPlateRect, plate.x, plate.y, plate.w, plate.h);
			gl.uniform2f(u.uNib, layout.nib.x, layout.nib.y);
			gl.uniform2f(
				u.uRippleCenter,
				layout.rippleCenter.x,
				layout.rippleCenter.y,
			);
			gl.uniform1f(u.uScale, layout.scale);
			gl.uniform4f(
				u.uChartRect,
				layout.chart.top,
				layout.chart.bottom,
				layout.chart.baseline,
				layout.chart.gridPitch,
			);
			gl.uniform4f(
				u.uTitleRect,
				layout.titleBand.x,
				layout.titleBand.y,
				layout.titleBand.w,
				layout.titleBand.h,
			);
			gl.uniform4f(
				u.uCaptionRect,
				layout.captionBand.x,
				layout.captionBand.y,
				layout.captionBand.w,
				layout.captionBand.h,
			);
			gl.uniform1f(u.uTextSplit, textSplit);

			const c0 = state.crests[0];
			const c1 = state.crests[1];
			gl.uniform4f(
				u.uCrests,
				c0 ? c0.r : 2,
				c0 ? c0.strength * (0.35 + 0.65 * c0.life) : 0,
				c1 ? c1.r : 2,
				c1 ? c1.strength * (0.35 + 0.65 * c1.life) : 0,
			);
			gl.uniform4f(
				u.uDrop,
				state.drop.y,
				state.drop.radius,
				state.drop.scaleX,
				state.drop.scaleY,
			);
			gl.uniform2f(u.uDropMisc, state.drop.alpha, state.drop.flash);
			gl.uniform4f(
				u.uToggles,
				state.settings.float && !state.reduced ? 1 : 0,
				state.settings.shimmer && !state.reduced ? 1 : 0,
				par,
				quality.low ? 1 : 0,
			);
			gl.uniform1f(u.uSquash, RIPPLE.squash);
			gl.uniform1f(u.uMaxRadius, RIPPLE.maxRadius * layout.scale);

			gl.drawArrays(gl.TRIANGLES, 0, 3);
		},
		dispose() {
			disposed = true;
			if (ctx) {
				const { gl } = ctx;
				if (plateTex) gl.deleteTexture(plateTex);
				if (textTex) gl.deleteTexture(textTex);
				if (dataTex) gl.deleteTexture(dataTex.tex);
				ctx.dispose();
			}
			plateTex = null;
			textTex = null;
			dataTex = null;
			ctx = null;
		},
	};
}
