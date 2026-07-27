"use client";

import { useEffect, useState } from "react";
import {
	markSceneOnce,
	measureSceneOnce,
	SCENE_MARKS,
	SCENE_MEASURES,
} from "~/lib/scene/performance";
import type { RendererFactory, VariantId } from "~/lib/scene/types";
import { rendererModule } from "~/renderers/registry";
import ControlsPanel from "./controls-panel";
import SceneHost from "./scene-host";

export default function VariantScene({ variant }: { variant: VariantId }) {
	const [factory, setFactory] = useState<RendererFactory | null>(null);

	useEffect(() => {
		let cancelled = false;
		markSceneOnce(SCENE_MARKS.rendererModuleStart, { variant });
		rendererModule(variant)()
			.then((mod) => {
				if (!cancelled) {
					markSceneOnce(SCENE_MARKS.rendererModuleEnd, { variant });
					measureSceneOnce(
						SCENE_MEASURES.rendererModule,
						SCENE_MARKS.rendererModuleStart,
						SCENE_MARKS.rendererModuleEnd,
					);
					setFactory(() => mod.createRenderer);
				}
			})
			.catch((error: unknown) => {
				if (!cancelled) {
					markSceneOnce(SCENE_MARKS.rendererModuleFailed, { variant });
					console.error("renderer module failed:", error);
				}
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
