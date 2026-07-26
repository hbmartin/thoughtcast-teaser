"use client";

import { Environment, Lightformer, PerformanceMonitor } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useState } from "react";

import CameraRig from "./camera-rig";
import Constellation from "./constellation";
import CoreHelix from "./core-helix";
import Effects from "./effects";
import Floor from "./floor";
import HeroText from "./hero-text";
import InputRibbons from "./input-ribbons";
import { COLORS } from "./palette";
import Prism from "./prism";
import SpectrumBeams from "./spectrum-beams";
import { useReducedMotion } from "./use-reduced-motion";

// Signals the loader to fade the canvas in once Suspense has resolved
// (fonts + environment ready), i.e. once there is something worth showing.
function Ready({ onReady }: { onReady: () => void }) {
	useEffect(() => {
		onReady();
	}, [onReady]);
	return null;
}

// With frameloop="demand" (reduced motion) async resources resolve after the
// first frame — kick a few invalidations so the final still frame composes.
function DemandKick() {
	const invalidate = useThree((s) => s.invalidate);
	useEffect(() => {
		const ids = [0, 200, 600, 1500, 3000].map((ms) =>
			window.setTimeout(() => invalidate(), ms),
		);
		return () => {
			for (const id of ids) window.clearTimeout(id);
		};
	}, [invalidate]);
	return null;
}

export default function SceneRoot({ onReady }: { onReady: () => void }) {
	const reduced = useReducedMotion();
	const [perfLow, setPerfLow] = useState(
		() =>
			window.matchMedia("(pointer: coarse)").matches ||
			window.innerWidth < 768,
	);

	return (
		<Canvas
			dpr={perfLow ? [1, 1.25] : [1, 2]}
			gl={{ antialias: false, powerPreference: "high-performance" }}
			camera={{ position: [0, 1.6, 8], fov: 42 }}
			frameloop={reduced ? "demand" : "always"}
		>
			<color attach="background" args={[COLORS.background]} />
			<PerformanceMonitor onDecline={() => setPerfLow(true)}>
				<CameraRig frozen={reduced} />
				{reduced ? <DemandKick /> : null}
				<ambientLight intensity={0.25} />
				{/* Soft key from the camera so text faces don't fall to black */}
				<directionalLight position={[2, 4, 9]} intensity={0.55} color="#cdd8e6" />
				<Suspense fallback={null}>
					<Environment frames={1} resolution={256}>
						<color attach="background" args={["#050608"]} />
						{/* Cool strip overhead, warm panel left (input), cool panel
						    right (spectrum), violet ring behind — palette-matched
						    studio, no CDN fetches. */}
						<Lightformer
							intensity={5}
							position={[0, 7, 0]}
							rotation-x={Math.PI / 2}
							scale={[14, 4, 1]}
							color="#e8f1ff"
						/>
						<Lightformer
							intensity={3}
							position={[-8, 3, 2]}
							rotation-y={Math.PI / 2}
							scale={[8, 3, 1]}
							color="#ff9a3c"
						/>
						<Lightformer
							intensity={3}
							position={[8, 3, 2]}
							rotation-y={-Math.PI / 2}
							scale={[8, 3, 1]}
							color="#66e0ff"
						/>
						<Lightformer
							form="ring"
							intensity={1.4}
							position={[0, 4, -9]}
							scale={6}
							color="#8b5cf6"
						/>
						{/* Soft sheen in front-above so the crystal's camera-facing
						    facets carry visible surface reflections */}
						<Lightformer
							intensity={1.8}
							position={[0, 8, 8]}
							rotation-x={Math.PI / 2.6}
							scale={[10, 2, 1]}
							color="#dfe9f5"
						/>
					</Environment>
					<Prism frozen={reduced} lowQuality={perfLow} />
					<CoreHelix frozen={reduced} />
					<HeroText frozen={reduced} />
					<InputRibbons frozen={reduced} />
					<SpectrumBeams frozen={reduced} />
					<Floor frozen={reduced} />
					<Constellation frozen={reduced} lowQuality={perfLow} />
					<Effects />
					<Ready onReady={onReady} />
				</Suspense>
			</PerformanceMonitor>
		</Canvas>
	);
}
