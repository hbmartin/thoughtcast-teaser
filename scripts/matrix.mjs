// Full verification matrix: every variant x state, one browser session.
// Checks: frames render (non-black), animation runs (t1 vs t2 differ),
// reduced-motion is frozen (two captures identical), accent/toggles/mobile
// render. Shots land in .shots/matrix/.
import { mkdir, writeFile } from "node:fs/promises";
import puppeteer from "puppeteer-core";
import sharp from "sharp";

const BASE = "http://localhost:3100";
const OUT = ".shots/matrix";
const VARIANTS = process.argv[2]
	? process.argv.slice(2)
	: ["hybrid-webgl", "hybrid-canvas", "overlays-webgl", "procedural-canvas"];

await mkdir(OUT, { recursive: true });

const browser = await puppeteer.launch({
	executablePath:
		"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
	headless: "shell",
	args: ["--use-angle=metal", "--hide-scrollbars", "--window-size=1440,900"],
});

// warm up the GPU process — the first page after launch renders black
{
	const warm = await browser.newPage();
	await warm
		.goto(`${BASE}/v/${VARIANTS[0]}`, { waitUntil: "networkidle0" })
		.catch(() => {});
	await new Promise((r) => setTimeout(r, 1500));
	await warm.close();
}

const mean = async (buf) => {
	const { channels } = await sharp(buf).stats();
	return channels.reduce((a, c) => a + c.mean, 0) / channels.length;
};
const diff = async (a, b) => {
	const [ra, rb] = await Promise.all([
		sharp(a).raw().toBuffer(),
		sharp(b).raw().toBuffer(),
	]);
	let d = 0;
	let n = 0;
	for (let i = 0; i < ra.length; i += 101) {
		d += Math.abs(ra[i] - rb[i]);
		n++;
	}
	return d / n;
};

async function capture(
	url,
	{ w = 1440, h = 900, settle = 3500, reduced = false, name },
) {
	for (let attempt = 1; attempt <= 5; attempt++) {
		const page = await browser.newPage();
		try {
			await page.setViewport({ width: w, height: h, deviceScaleFactor: 2 });
			if (reduced) {
				await page.emulateMediaFeatures([
					{ name: "prefers-reduced-motion", value: "reduce" },
				]);
			}
			const errors = [];
			page.on("pageerror", (err) => errors.push(err.message));
			await page.goto(url, { waitUntil: "networkidle0", timeout: 30000 });
			// wait for the scene's fade-in (ready state) before the settle timer
			await page
				.waitForSelector("canvas.opacity-100", { timeout: 15000 })
				.catch(() => {});
			await new Promise((r) => setTimeout(r, settle));
			const buf = await page.screenshot();
			const m = await mean(buf);
			if (m < 6 && attempt < 5) {
				console.error(
					`  retry ${name}: attempt ${attempt} mean ${m.toFixed(1)}`,
				);
				await new Promise((r) => setTimeout(r, 800));
				continue;
			}
			await writeFile(`${OUT}/${name}.png`, buf);
			return { buf, mean: m, errors };
		} finally {
			await page.close();
		}
	}
	return { buf: null, mean: 0, errors: ["all attempts black"] };
}

const results = [];
for (const v of VARIANTS) {
	const url = `${BASE}/v/${v}`;
	const a = await capture(url, { settle: 5000, name: `${v}-default` });
	const b = await capture(url, { settle: 8500, name: `${v}-anim2` });
	const animDiff = a.buf && b.buf ? await diff(a.buf, b.buf) : -1;
	const r1 = await capture(url, {
		settle: 2500,
		reduced: true,
		name: `${v}-reduced`,
	});
	const r2 = await capture(url, {
		settle: 5000,
		reduced: true,
		name: `${v}-reduced2`,
	});
	const reducedDiff = r1.buf && r2.buf ? await diff(r1.buf, r2.buf) : -1;
	const acc = await capture(`${url}?accent=1`, {
		settle: 5500,
		name: `${v}-accent`,
	});
	const off = await capture(`${url}?float=0&shimmer=0&parallax=0&parts=0`, {
		settle: 3500,
		name: `${v}-off`,
	});
	const mob = await capture(url, {
		w: 390,
		h: 844,
		settle: 3500,
		name: `${v}-mobile`,
	});
	const errors = [
		...a.errors,
		...b.errors,
		...r1.errors,
		...r2.errors,
		...acc.errors,
		...off.errors,
		...mob.errors,
	];
	results.push({
		variant: v,
		renders: a.mean > 6,
		animates: animDiff > 0.5,
		animDiff: animDiff.toFixed(2),
		frozen: reducedDiff >= 0 && reducedDiff < 0.05,
		reducedDiff: reducedDiff.toFixed(3),
		accentOk: acc.mean > 6,
		togglesOffOk: off.mean > 6,
		mobileOk: mob.mean > 6,
		pageErrors: errors,
	});
	console.log(JSON.stringify(results[results.length - 1]));
}

await browser.close();

const failed = results.filter(
	(r) =>
		!r.renders ||
		!r.animates ||
		!r.frozen ||
		!r.accentOk ||
		!r.togglesOffOk ||
		!r.mobileOk ||
		r.pageErrors.length,
);
console.log(
	failed.length === 0 ? "MATRIX PASS" : `MATRIX FAIL (${failed.length})`,
);
if (failed.length > 0) process.exitCode = 1;
