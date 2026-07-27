import { loadImage } from "~/lib/scene/assets";
import {
	ASSET_PATHS,
	MACHINE_CROP,
	MASK_START_Y,
	NIB,
	NIB_PROFILE,
} from "~/lib/scene/constants";

/** The machine-pen crop with its alpha mask baked on the CPU: fully opaque
 * above MASK_START_Y, then only the nib silhouette (feathered, expanded 2px
 * outward) below — so procedural ripples pass behind the nib with no baked
 * ring ghosts. Shared by both hybrid renderers; inspectable in devtools. */
export async function loadMaskedMachine(
	signal?: AbortSignal,
): Promise<HTMLCanvasElement> {
	const img = await loadImage(ASSET_PATHS.machinePen, signal);
	const w = MACHINE_CROP.width;
	const h = MACHINE_CROP.height;

	const out = document.createElement("canvas");
	out.width = w;
	out.height = h;
	const ctx = out.getContext("2d");
	if (!ctx) throw new Error("2d context unavailable");
	ctx.drawImage(img, 0, 0, w, h);

	const mask = document.createElement("canvas");
	mask.width = w;
	mask.height = h;
	const mc = mask.getContext("2d");
	if (!mc) throw new Error("2d context unavailable");

	mc.fillStyle = "#fff";
	mc.filter = "blur(2.5px)";
	// Opaque band: everything above the baked-ring zone. Overdraw the outer
	// edges so the blur only feathers the bottom boundary.
	mc.fillRect(-8, -8, w + 16, MASK_START_Y - MACHINE_CROP.y + 8);

	// Nib silhouette below the band, expanded 2px outward of the ink outline.
	const cx = NIB.tip.x - MACHINE_CROP.x;
	mc.beginPath();
	const top = NIB_PROFILE[0];
	mc.moveTo(cx - top[1] - 2, top[0] - MACHINE_CROP.y - 6);
	for (const [y, hw] of NIB_PROFILE) {
		mc.lineTo(cx - hw - 2, y - MACHINE_CROP.y);
	}
	for (let i = NIB_PROFILE.length - 1; i >= 0; i--) {
		const [y, hw] = NIB_PROFILE[i];
		mc.lineTo(cx + hw + 2, y - MACHINE_CROP.y);
	}
	mc.lineTo(cx + top[1] + 2, top[0] - MACHINE_CROP.y - 6);
	mc.closePath();
	mc.fill();

	ctx.globalCompositeOperation = "destination-in";
	ctx.drawImage(mask, 0, 0);
	ctx.globalCompositeOperation = "source-over";
	return out;
}
