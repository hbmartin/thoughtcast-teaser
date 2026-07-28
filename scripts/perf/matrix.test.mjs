import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const matrixSource = await readFile(
	new URL("../matrix.mjs", import.meta.url),
	"utf8",
);

test("the visual matrix exits unsuccessfully when any result fails", () => {
	assert.match(
		matrixSource,
		/if \(failed\.length > 0\) process\.exitCode = 1;/,
	);
});
