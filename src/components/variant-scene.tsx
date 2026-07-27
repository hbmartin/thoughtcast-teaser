"use client";

import { useEffect, useState } from "react";
import { ASSET_PATHS } from "~/lib/scene/constants";
import {
	markSceneOnce,
	measureSceneOnce,
	SCENE_MARKS,
	SCENE_MEASURES,
} from "~/lib/scene/performance";
import type { RendererFactory, VariantId } from "~/lib/scene/types";
import { rendererModule } from "~/renderers/registry";
import ControlsPanel from "./controls-panel";
import SceneHost, { ARIA_LABEL } from "./scene-host";

export default function VariantScene({ variant }: { variant: VariantId }) {
	const [factory, setFactory] = useState<RendererFactory | null>(null);
	const [moduleFailed, setModuleFailed] = useState(false);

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
					setModuleFailed(true);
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
				<main className="fixed inset-0 bg-[#0a0a0a]">
					{moduleFailed && (
						// biome-ignore lint/performance/noImgElement: The fallback must bypass image optimization if module loading fails.
						<img
							src={ASSET_PATHS.plateFull}
							alt={ARIA_LABEL}
							className="absolute inset-0 h-full w-full object-contain"
						/>
					)}
				</main>
			)}
			<ControlsPanel variant={variant} />
		</>
	);
}
