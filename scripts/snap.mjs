// Screenshot a route with headless Chrome (real GPU via ANGLE/Metal —
// SwiftShader is far too slow for this workload).
// usage: node scripts/snap.mjs <url> <out.png> [--w N] [--h N] [--settle MS] [--reduced-motion] [--quality N (jpeg)]
import { writeFile } from "node:fs/promises";
import puppeteer from "puppeteer-core";
import sharp from "sharp";

const args = process.argv.slice(2);
const url = args[0];
const out = args[1];
if (!url || !out) {
	console.error(
		"usage: snap.mjs <url> <out> [--w N] [--h N] [--settle MS] [--reduced-motion]",
	);
	process.exit(1);
}
const flag = (name, def) => {
	const i = args.indexOf(`--${name}`);
	return i >= 0 ? Number(args[i + 1]) : def;
};
const width = flag("w", 1440);
const height = flag("h", 900);
const settle = flag("settle", 2500);
const quality = flag("quality", 0);
const reducedMotion = args.includes("--reduced-motion");

// Headless GPU-context creation is flaky under rapid sequential launches —
// retry on a near-black frame.
for (let attempt = 1; attempt <= 3; attempt++) {
	const browser = await puppeteer.launch({
		executablePath:
			"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
		headless: "shell",
		args: [
			"--use-angle=metal",
			"--hide-scrollbars",
			`--window-size=${width},${height}`,
		],
	});
	try {
		const page = await browser.newPage();
		await page.setViewport({ width, height, deviceScaleFactor: 2 });
		if (reducedMotion) {
			await page.emulateMediaFeatures([
				{ name: "prefers-reduced-motion", value: "reduce" },
			]);
		}
		page.on("console", (msg) => {
			if (msg.type() === "error") console.error("[console]", msg.text());
		});
		page.on("pageerror", (err) => console.error("[pageerror]", err.message));
		await page.goto(url, { waitUntil: "networkidle0", timeout: 30000 });
		await new Promise((r) => setTimeout(r, settle));
		const buf = await page.screenshot(
			quality > 0 ? { type: "jpeg", quality } : {},
		);
		const { channels } = await sharp(buf).stats();
		const mean = channels.reduce((a, c) => a + c.mean, 0) / channels.length;
		if (mean < 6 && attempt < 3) {
			console.error(`near-black frame (mean ${mean.toFixed(1)}), retrying...`);
			continue;
		}
		await writeFile(out, buf);
		console.log(`wrote ${out}`);
		break;
	} finally {
		await browser.close();
	}
}
