export const SCENE_PERFORMANCE_PREFIX = "thoughtcast:";

export const SCENE_MARKS = {
	rendererModuleStart: `${SCENE_PERFORMANCE_PREFIX}renderer-module:start`,
	rendererModuleEnd: `${SCENE_PERFORMANCE_PREFIX}renderer-module:end`,
	rendererModuleFailed: `${SCENE_PERFORMANCE_PREFIX}renderer-module:failed`,
	sceneInitStart: `${SCENE_PERFORMANCE_PREFIX}scene-init:start`,
	fontLoadStart: `${SCENE_PERFORMANCE_PREFIX}fonts:start`,
	fontGateEnd: `${SCENE_PERFORMANCE_PREFIX}fonts:gate-end`,
	fontTimeout: `${SCENE_PERFORMANCE_PREFIX}fonts:timeout`,
	fontLateReady: `${SCENE_PERFORMANCE_PREFIX}fonts:late-ready`,
	rendererInitStart: `${SCENE_PERFORMANCE_PREFIX}renderer-init:start`,
	rendererInitEnd: `${SCENE_PERFORMANCE_PREFIX}renderer-init:end`,
	rendererResizeEnd: `${SCENE_PERFORMANCE_PREFIX}renderer-resize:end`,
	firstFrame: `${SCENE_PERFORMANCE_PREFIX}scene:first-frame`,
	fadeStart: `${SCENE_PERFORMANCE_PREFIX}scene:fade-start`,
	fullyVisible: `${SCENE_PERFORMANCE_PREFIX}scene:fully-visible`,
	sceneFailed: `${SCENE_PERFORMANCE_PREFIX}scene:failed`,
} as const;

export const SCENE_MEASURES = {
	rendererModule: `${SCENE_PERFORMANCE_PREFIX}measure:renderer-module`,
	fontGate: `${SCENE_PERFORMANCE_PREFIX}measure:font-gate`,
	rendererInit: `${SCENE_PERFORMANCE_PREFIX}measure:renderer-init`,
	sceneInit: `${SCENE_PERFORMANCE_PREFIX}measure:scene-init`,
	timeToFirstFrame: `${SCENE_PERFORMANCE_PREFIX}measure:time-to-first-frame`,
	timeToFullyVisible: `${SCENE_PERFORMANCE_PREFIX}measure:time-to-fully-visible`,
} as const;

function canMeasure(): boolean {
	return typeof performance !== "undefined";
}

export function markSceneOnce(name: string, detail?: unknown): void {
	if (!canMeasure() || performance.getEntriesByName(name, "mark").length > 0) {
		return;
	}
	performance.mark(name, detail === undefined ? undefined : { detail });
}

export function measureSceneOnce(
	name: string,
	startMark: string,
	endMark: string,
): void {
	if (
		!canMeasure() ||
		performance.getEntriesByName(name, "measure").length > 0 ||
		performance.getEntriesByName(startMark, "mark").length === 0 ||
		performance.getEntriesByName(endMark, "mark").length === 0
	) {
		return;
	}
	performance.measure(name, startMark, endMark);
}

export function measureSceneFromNavigationOnce(
	name: string,
	endMark: string,
): void {
	if (
		!canMeasure() ||
		performance.getEntriesByName(name, "measure").length > 0 ||
		performance.getEntriesByName(endMark, "mark").length === 0
	) {
		return;
	}
	performance.measure(name, { start: 0, end: endMark });
}

export function assetTimingName(url: string, phase: "response" | "decoded") {
	return `${SCENE_PERFORMANCE_PREFIX}asset:${phase}:${url}`;
}

export function assetDecodeMeasureName(url: string) {
	return `${SCENE_PERFORMANCE_PREFIX}measure:asset-decode:${url}`;
}
