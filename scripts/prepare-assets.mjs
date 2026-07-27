// Generates the committed scene assets from the reference engraving.
// Crop rects here must mirror src/lib/scene/constants.ts (SOURCE_CROPS).
// Run: pnpm prepare-assets
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const SRC = path.join(root, "escher_pen_antenna_graph_shadow.webp");
const SCENE_DIR = path.join(root, "public/scene");
const FONT_DIR = path.join(root, "public/fonts");
const FONTSOURCE = path.join(
	root,
	"node_modules/@fontsource/cormorant-garamond/files",
);

// Source is 1280x1920 with a ~30px cream paper border on all sides.
const BORDER = 40; // border + safety margin, px
const CROPS = {
	// Inner plate, cream border removed — overlays variant + failure fallback.
	"plate-full.webp": { left: BORDER, top: BORDER, width: 1200, height: 1840 },
	// Machine + pen down to just below the nib tip (y=1436) — hybrid variants.
	"machine-pen.webp": { left: BORDER, top: BORDER, width: 1200, height: 1420 },
};

await mkdir(SCENE_DIR, { recursive: true });
await mkdir(FONT_DIR, { recursive: true });

for (const [name, region] of Object.entries(CROPS)) {
	const out = path.join(SCENE_DIR, name);
	await sharp(SRC).extract(region).webp({ quality: 88 }).toFile(out);
	console.log(`wrote ${out} (${region.width}x${region.height})`);
}

// Full-resolution copy for the ?debug=trace onion-skin overlay.
await copyFile(SRC, path.join(SCENE_DIR, "reference.webp"));
console.log("wrote reference.webp");

for (const font of [
	"cormorant-garamond-latin-500-normal.woff2",
	"cormorant-garamond-latin-400-italic.woff2",
]) {
	await copyFile(path.join(FONTSOURCE, font), path.join(FONT_DIR, font));
	console.log(`wrote fonts/${font}`);
}
