import assert from "node:assert/strict";
import test from "node:test";
import { routeMetadata } from "../src/lib/route-metadata.mjs";

test("home metadata remains indexable", () => {
	assert.deepEqual(routeMetadata("/"), {
		title: "ThoughtCast",
		description: "Thoughts, transmitted. ThoughtCast is coming October 2026.",
		robots: "index, follow",
		canonicalUrl: "https://thoughtcast.fm/",
		status: 200,
	});
});

test("variant index metadata is path-aware and not indexable", () => {
	const metadata = routeMetadata("/v/");
	assert.equal(metadata.title, "Variants · ThoughtCast");
	assert.equal(metadata.robots, "noindex, nofollow");
	assert.equal(metadata.canonicalUrl, "https://thoughtcast.fm/v");
	assert.equal(metadata.status, 200);
});

test("variant metadata comes from the shared variant definitions", () => {
	const metadata = routeMetadata("/v/hybrid-webgl");
	assert.equal(metadata.title, "Hybrid · WebGL · ThoughtCast");
	assert.match(metadata.description, /fragment shader/);
	assert.equal(metadata.robots, "noindex, nofollow");
	assert.equal(metadata.status, 200);
});

test("unknown routes are noindex 404 responses", () => {
	const metadata = routeMetadata("/missing/");
	assert.equal(metadata.title, "Not Found · ThoughtCast");
	assert.equal(metadata.robots, "noindex, nofollow");
	assert.equal(metadata.canonicalUrl, "https://thoughtcast.fm/missing");
	assert.equal(metadata.status, 404);
});
