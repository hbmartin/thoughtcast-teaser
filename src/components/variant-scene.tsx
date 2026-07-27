"use client";

import { useEffect, useState } from "react";
import type { RendererFactory, VariantId } from "~/lib/scene/types";
import { rendererModule } from "~/renderers/registry";
import ControlsPanel from "./controls-panel";
import SceneHost from "./scene-host";

export default function VariantScene({ variant }: { variant: VariantId }) {
	const [factory, setFactory] = useState<RendererFactory | null>(null);

	useEffect(() => {
		let cancelled = false;
		rendererModule(variant)().then((mod) => {
			if (!cancelled) setFactory(() => mod.createRenderer);
		});
		return () => {
			cancelled = true;
		};
	}, [variant]);

	return (
		<>
			{factory ? (
				<SceneHost createRenderer={factory} />
			) : (
				<main className="fixed inset-0 bg-[#0a0a0a]" />
			)}
			<ControlsPanel variant={variant} />
		</>
	);
}
