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

export const ARIA_LABEL =
	"An Escher-style engraving: an impossible machine of staircases, cylinders and screws narrows into a fountain-pen nib, casting slow ripples across dark water where a seismograph line and waveform record the signal. ThoughtCast — Thoughts, transmitted. October 2026.";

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
		// nonzero iff a loop callback is pending
		let raf = 0;
		let firstFrameDrawn = false;
		// loop authorized: non-reduced, init succeeded, context alive
		let running = false;
		// blocks async start continuations until context restoration rebuilds
		let contextLost = false;
		// init failed for good — the failed plate must never un-render
		let initFailed = false;
		// contextrestored arrived while hidden; restart deferred to unhide
		let pendingRestore = false;
		// separate id: the loop overwrites `raf` every frame
		let resizeRaf = 0;
		// stale in-flight start() continuations bail when superseded
		let startGen = 0;
		const listeners = new AbortController();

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
			if (disposed || !running) return;
			const t = clock.now();
			renderer.frame(buildFrame(t, clock.dt()), layout);
			completeFirstFrame();
			raf = requestAnimationFrame(loop);
		};

		const start = async () => {
			cancelLate();
			const gen = ++startGen;
			const stale = () => disposed || contextLost || gen !== startGen;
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
				if (!stale() && !fontResult.loaded) {
					cancelLate = onFontsLate(() => {
						if (stale()) return;
						textEpoch++;
						markSceneOnce(SCENE_MARKS.fontLateReady);
					});
				}
			} catch (err) {
				if (!stale()) {
					console.error("scene init failed:", err);
					markSceneOnce(SCENE_MARKS.sceneFailed);
					initFailed = true;
					running = false;
					pendingRestore = false;
					setSceneState("failed");
				}
				return;
			}
			if (stale()) return;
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
				// stable handler inside the tracker — the DOM dedupes re-adds on restart
				pointer.attach();
				running = true;
				if (!document.hidden && raf === 0) raf = requestAnimationFrame(loop);
			}
		};

		const onResize = () => {
			// coalesce: at most one pending callback; it reads the live window
			// size when it fires, so the final size of a drag always wins
			if (disposed || contextLost || resizeRaf !== 0) return;
			resizeRaf = requestAnimationFrame(() => {
				resizeRaf = 0;
				if (disposed || contextLost) return;
				applySize();
				renderer.resize(layout, quality);
				if (reduced) drawStatic();
			});
		};

		const restartRenderer = () => {
			running = false;
			cancelAnimationFrame(raf);
			raf = 0;
			// Sim state lives out here, so a fresh renderer resumes seamlessly.
			// dispose() retires an instance for good — always re-create.
			renderer.dispose();
			renderer = createRenderer();
			void start();
		};

		const onVisibility = () => {
			if (document.hidden) {
				clock.pause();
				cancelAnimationFrame(raf);
				raf = 0;
			} else {
				clock.resume();
				if (pendingRestore) {
					pendingRestore = false;
					restartRenderer();
				} else if (running && raf === 0) {
					raf = requestAnimationFrame(loop);
				}
			}
		};

		const onContextLost = (e: Event) => {
			e.preventDefault();
			contextLost = true;
			startGen++;
			running = false;
			cancelAnimationFrame(raf);
			raf = 0;
			pointer.detach();
		};
		const onContextRestored = () => {
			if (disposed || initFailed) return;
			contextLost = false;
			// a hidden tab's rAF never fires; defer GPU re-init to unhide
			if (document.hidden) {
				pendingRestore = true;
				return;
			}
			restartRenderer();
		};

		const opts = { signal: listeners.signal };
		window.addEventListener("resize", onResize, opts);
		document.addEventListener("visibilitychange", onVisibility, opts);
		canvas.addEventListener("webglcontextlost", onContextLost, opts);
		canvas.addEventListener("webglcontextrestored", onContextRestored, opts);

		start();

		return () => {
			disposed = true;
			running = false;
			cancelAnimationFrame(raf);
			raf = 0;
			cancelAnimationFrame(resizeRaf);
			resizeRaf = 0;
			cancelLate();
			unsubscribe();
			pointer.detach();
			listeners.abort();
			renderer.dispose();
		};
	}, [createRenderer]);

	return (
		<main className="fixed inset-0 bg-[#0a0a0a]">
			{sceneState === "failed" && (
				<img
					src={ASSET_PATHS.plateFull}
					alt={ARIA_LABEL}
					className="absolute inset-0 h-full w-full object-contain"
				/>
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
