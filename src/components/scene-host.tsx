"use client";

import { useEffect, useRef, useState } from "react";
import { createClock } from "~/lib/scene/clock";
import { ASSET_PATHS, CHART, SOURCE } from "~/lib/scene/constants";
import { ensureSceneFonts, onFontsLate } from "~/lib/scene/fonts";
import { createInk } from "~/lib/scene/ink";
import { solveLayout } from "~/lib/scene/layout";
import { createAccentResolver } from "~/lib/scene/palette";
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

export default function SceneHost({
	createRenderer,
}: {
	createRenderer: RendererFactory;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [ready, setReady] = useState(false);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;

		let disposed = false;
		let raf = 0;
		const abort = new AbortController();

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
		const cancelLate = onFontsLate(() => {
			textEpoch++;
		});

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

		const loop = () => {
			if (disposed) return;
			const t = clock.now();
			renderer.frame(buildFrame(t, clock.dt()), layout);
			raf = requestAnimationFrame(loop);
		};

		const start = async () => {
			applySize();
			try {
				await Promise.all([
					renderer.init(canvas, layout, quality),
					ensureSceneFonts(),
				]);
			} catch (err) {
				if (!disposed) {
					console.error("scene init failed:", err);
					setFailed(true);
				}
				return;
			}
			if (disposed) return;
			renderer.resize(layout, quality);
			setReady(true);
			if (reduced) {
				drawStatic();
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
			abort.abort();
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

	if (failed) {
		return (
			<main className="fixed inset-0 bg-[#0a0a0a]">
				{/* eslint-disable-next-line @next/next/no-img-element */}
				<img
					src={ASSET_PATHS.plateFull}
					alt={ARIA_LABEL}
					className="h-full w-full object-contain"
				/>
			</main>
		);
	}

	return (
		<main className="fixed inset-0 bg-[#0a0a0a]">
			<canvas
				ref={canvasRef}
				role="img"
				aria-label={ARIA_LABEL}
				className={`h-full w-full transition-opacity duration-1000 ${
					ready ? "opacity-100" : "opacity-0"
				}`}
			/>
		</main>
	);
}
