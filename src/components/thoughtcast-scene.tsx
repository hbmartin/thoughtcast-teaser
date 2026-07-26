"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

const SCENE_LABEL =
	"A crystal glass prism stands on a dark reflective floor. Tangled ribbons of blue, orange and magenta light flow in from the left and emerge on the right as an ordered rainbow of glowing beams, while ripple rings spread across the floor beneath a constellation of stars. 3D text reads ThoughtCast above and September 2026 below.";

const SceneRoot = dynamic(() => import("./scene/scene-root"), {
	ssr: false,
	loading: () => <div className="h-full w-full bg-background" />,
});

export default function ThoughtcastScene() {
	const [ready, setReady] = useState(false);

	return (
		<main className="fixed inset-0" role="img" aria-label={SCENE_LABEL}>
			<div
				className={`h-full w-full transition-opacity duration-1000 ${
					ready ? "opacity-100" : "opacity-0"
				}`}
			>
				<SceneRoot onReady={() => setReady(true)} />
			</div>
		</main>
	);
}
