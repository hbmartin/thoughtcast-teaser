import type { RendererFactory, VariantId } from "~/lib/scene/types";

type RendererModule = { createRenderer: RendererFactory };

/** Dynamic imports keep each renderer in its own route chunk. */
const MODULES: Record<VariantId, () => Promise<RendererModule>> = {
	"hybrid-webgl": () => import("./hybrid-webgl/renderer"),
	"hybrid-canvas": () => import("./hybrid-canvas/renderer"),
	"overlays-webgl": () => import("./overlays-webgl/renderer"),
	"procedural-canvas": () => import("./procedural-canvas/renderer"),
};

export function rendererModule(id: VariantId): () => Promise<RendererModule> {
	return MODULES[id];
}
