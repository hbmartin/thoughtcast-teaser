import assert from "node:assert/strict";
import test from "node:test";
import { collectSample } from "./benchmark.mjs";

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
