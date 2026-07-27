"use client";

import { useEffect, useRef, useState } from "react";
import { createClock } from "~/lib/scene/clock";
import { ASSET_PATHS, CHART, SOURCE } from "~/lib/scene/constants";
import { ensureSceneFonts, onFontsLate } from "~/lib/scene/fonts";
import { createInk } from "~/lib/scene/ink";
import { solveLayout } from "~/lib/scene/layout";
import { createAccentResolver } from "~/lib/scene/palette";
import {
	markSceneOnce,
	measureSceneFromNavigationOnce,
	measureSceneOnce,
	SCENE_MARKS,
	SCENE_MEASURES,
} from "~/lib/scene/performance";
import { createPointerTracker, isCoarsePointer } from "~/lib/scene/pointer";
import { createRipples } from "~/lib/scene/ripples";
import { getSettings, subscribeSettings } from "~/lib/scene/settings";
import { createSignal } from "~/lib/scene/signal";
import type {
	FrameState,
	Quality,
	RendererFactory,
	Settings,
} from "~/lib/scene/types";

const ARIA_LABEL =
	"An Escher-style engraving: an impossible machine of staircases, cylinders and screws narrows into a fountain-pen nib, casting slow ripples across dark water where a seismograph line and waveform record the signal. ThoughtCast — Thoughts, transmitted. September 2026.";

/** A curated moment for prefers-reduced-motion: crest mid-bloom, chart alive. */
const FROZEN_T = 4.0;

type SceneState = "loading" | "rendered" | "visible" | "failed";

export default function SceneHost({
	createRenderer,
}: {
	createRenderer: RendererFactory;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [sceneState, setSceneState] = useState<SceneState>("loading");

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;

		let disposed = false;
		let raf = 0;
		let firstFrameDrawn = false;

		const reduced = window.matchMedia(
			"(prefers-reduced-motion: reduce)",
		).matches;
		const coarse = isCoarsePointer();
		const quality: Quality = {
			dpr: Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2),
			low: coarse,
		};

		const clock = createClock();
		const pointer = createPointerTracker();
		const signal = createSignal();
		const ripples = createRipples();
		const ink = createInk((strength) => ripples.spawn(strength));
		const accent = createAccentResolver();

		const settingsRef: { current: Settings } = { current: getSettings() };
		const unsubscribe = subscribeSettings((s) => {
			settingsRef.current = s;
			if (reduced) drawStatic();
		});

		let textEpoch = 0;
		let cancelLate = () => {};

		let layout = solveLayout(window.innerWidth, window.innerHeight);
		// mutable: context restoration retires the instance and builds a new one
		let renderer = createRenderer();

		const applySize = () => {
			layout = solveLayout(window.innerWidth, window.innerHeight);
			canvas.width = Math.round(layout.width * quality.dpr);
			canvas.height = Math.round(layout.height * quality.dpr);
		};

		const buildFrame = (t: number, dt: number): FrameState => {
			pointer.update();
			accent.update(settingsRef.current.accent, dt);
			ink.update(t);
			ripples.update(dt, t);
			const centerU = layout.rippleCenter.x / layout.width;
			const clusterScale = (SOURCE.width * layout.scale) / layout.width;
			signal.update(t, {
				centerU,
				clusterOffsetsU: CHART.clusters.map((c) => c * clusterScale),
				sigmaU: 0.04 * clusterScale + 0.012,
				pointerU:
					pointer.state.active && !reduced
						? pointer.state.cssX / layout.width
						: null,
			});
			return {
				t,
				dt,
				reduced,
				settings: settingsRef.current,
				pointer: pointer.state,
				accent: accent.state,
				crests: ripples.crests,
				drop: ink.state,
				signal: signal.state,
				textEpoch,
			};
		};

		/** Advance the deterministic sims from 0 to FROZEN_T and draw once. */
		const drawStatic = () => {
			const step = 1 / 30;
			// fresh pass: crests/ink are stateful, but replaying from the current
			// state converges because crests expire in 3.5s — advance well past.
			let state: FrameState | null = null;
			for (let t = 0; t <= FROZEN_T; t += step) state = buildFrame(t, step);
			if (state) renderer.frame(state, layout);
		};

		const completeFirstFrame = () => {
			if (firstFrameDrawn || disposed) return;
			firstFrameDrawn = true;
			markSceneOnce(SCENE_MARKS.firstFrame);
			measureSceneFromNavigationOnce(
				SCENE_MEASURES.timeToFirstFrame,
				SCENE_MARKS.firstFrame,
			);
			markSceneOnce(SCENE_MARKS.fadeStart);
			setSceneState("rendered");
		};

		const loop = () => {
			if (disposed) return;
			const t = clock.now();
			renderer.frame(buildFrame(t, clock.dt()), layout);
			completeFirstFrame();
			raf = requestAnimationFrame(loop);
		};

		const start = async () => {
			applySize();
			markSceneOnce(SCENE_MARKS.sceneInitStart);
			markSceneOnce(SCENE_MARKS.rendererInitStart);
			markSceneOnce(SCENE_MARKS.fontLoadStart);
			const rendererInit = renderer.init(canvas, layout, quality).then(() => {
				if (disposed) return;
				markSceneOnce(SCENE_MARKS.rendererInitEnd);
				measureSceneOnce(
					SCENE_MEASURES.rendererInit,
					SCENE_MARKS.rendererInitStart,
					SCENE_MARKS.rendererInitEnd,
				);
			});
			const fontsReady = ensureSceneFonts().then((result) => {
				if (disposed) return result;
				markSceneOnce(SCENE_MARKS.fontGateEnd, result);
				measureSceneOnce(
					SCENE_MEASURES.fontGate,
					SCENE_MARKS.fontLoadStart,
					SCENE_MARKS.fontGateEnd,
				);
				if (result.timedOut) markSceneOnce(SCENE_MARKS.fontTimeout);
				return result;
			});
			try {
				const [, fontResult] = await Promise.all([rendererInit, fontsReady]);
				if (!disposed && !fontResult.loaded) {
					cancelLate = onFontsLate(() => {
						if (disposed) return;
						textEpoch++;
						markSceneOnce(SCENE_MARKS.fontLateReady);
					});
				}
			} catch (err) {
				if (!disposed) {
					console.error("scene init failed:", err);
					markSceneOnce(SCENE_MARKS.sceneFailed);
					setSceneState("failed");
				}
				return;
			}
			if (disposed) return;
			renderer.resize(layout, quality);
			markSceneOnce(SCENE_MARKS.rendererResizeEnd);
			measureSceneOnce(
				SCENE_MEASURES.sceneInit,
				SCENE_MARKS.sceneInitStart,
				SCENE_MARKS.rendererResizeEnd,
			);
			if (reduced) {
				drawStatic();
				completeFirstFrame();
			} else {
				pointer.attach();
				raf = requestAnimationFrame(loop);
			}
		};

		const onResize = () => {
			if (disposed) return;
			applySize();
			renderer.resize(layout, quality);
			if (reduced) drawStatic();
		};

		const onVisibility = () => {
			if (document.hidden) {
				clock.pause();
				cancelAnimationFrame(raf);
			} else {
				clock.resume();
				if (!reduced && !disposed) raf = requestAnimationFrame(loop);
			}
		};

		const onContextLost = (e: Event) => {
			e.preventDefault();
			cancelAnimationFrame(raf);
		};
		const onContextRestored = () => {
			if (disposed) return;
			// Sim state lives out here, so a fresh renderer resumes seamlessly.
			// dispose() retires an instance for good — always re-create.
			renderer.dispose();
			renderer = createRenderer();
			start();
		};

		window.addEventListener("resize", onResize);
		document.addEventListener("visibilitychange", onVisibility);
		canvas.addEventListener("webglcontextlost", onContextLost);
		canvas.addEventListener("webglcontextrestored", onContextRestored);

		start();

		return () => {
			disposed = true;
			cancelAnimationFrame(raf);
			cancelLate();
			unsubscribe();
			pointer.detach();
			window.removeEventListener("resize", onResize);
			document.removeEventListener("visibilitychange", onVisibility);
			canvas.removeEventListener("webglcontextlost", onContextLost);
			canvas.removeEventListener("webglcontextrestored", onContextRestored);
			renderer.dispose();
		};
	}, [createRenderer]);

	return (
		<main className="fixed inset-0 bg-[#0a0a0a]">
			{sceneState === "failed" && (
				<>
					{/* biome-ignore lint/performance/noImgElement: The fallback must bypass image optimization if rendering fails. */}
					<img
						src={ASSET_PATHS.plateFull}
						alt={ARIA_LABEL}
						className="absolute inset-0 h-full w-full object-contain"
					/>
				</>
			)}
			<canvas
				ref={canvasRef}
				role={sceneState === "failed" ? undefined : "img"}
				aria-label={sceneState === "failed" ? undefined : ARIA_LABEL}
				aria-hidden={sceneState === "failed" ? true : undefined}
				data-scene-state={sceneState}
				onTransitionEnd={(event) => {
					if (event.propertyName !== "opacity" || sceneState !== "rendered") {
						return;
					}
					markSceneOnce(SCENE_MARKS.fullyVisible);
					measureSceneFromNavigationOnce(
						SCENE_MEASURES.timeToFullyVisible,
						SCENE_MARKS.fullyVisible,
					);
					setSceneState("visible");
				}}
				className={`absolute inset-0 h-full w-full transition-opacity duration-1000 ${
					sceneState === "rendered" || sceneState === "visible"
						? "opacity-100"
						: "opacity-0"
				}`}
			/>
		</main>
	);
}
