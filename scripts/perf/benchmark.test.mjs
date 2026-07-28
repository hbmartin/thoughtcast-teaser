import assert from "node:assert/strict";
import test from "node:test";
import { chromeLaunchArgs, collectSample } from "./benchmark.mjs";

test("Chrome keeps its sandbox outside explicitly configured CI", () => {
	const args = chromeLaunchArgs({ disableSandbox: false });
	assert.equal(args.includes("--no-sandbox"), false);
	assert.equal(args.includes("--disable-setuid-sandbox"), false);
});

test("Chrome disables its sandbox when the isolated runner requires it", () => {
	const args = chromeLaunchArgs({ disableSandbox: true });
	assert.ok(args.includes("--no-sandbox"));
	assert.ok(args.includes("--disable-setuid-sandbox"));
});

test("collectSample closes its browser context when newPage fails", async () => {
	let closed = false;
	const browser = {
		async createBrowserContext() {
			return {
				async newPage() {
					throw new Error("page creation failed");
				},
				async close() {
					closed = true;
				},
			};
		},
	};
	const sample = await collectSample({
		browser,
		url: "http://127.0.0.1/",
		profile: {},
		sampleNumber: 1,
	});
	assert.equal(closed, true);
	assert.equal(sample.valid, false);
	assert.match(sample.errors.join("\n"), /page creation failed/);
});
