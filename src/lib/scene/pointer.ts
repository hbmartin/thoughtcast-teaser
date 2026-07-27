import type { PointerState } from "./types";

export interface PointerTracker {
	state: PointerState;
	/** lerp current toward target; call once per frame */
	update(): void;
	attach(): void;
	detach(): void;
}

export function createPointerTracker(): PointerTracker {
	const state: PointerState = { x: 0, y: 0, cssX: 0, cssY: 0, active: false };
	let targetX = 0;
	let targetY = 0;
	let targetCssX = 0;
	let targetCssY = 0;

	const onMove = (e: PointerEvent) => {
		targetX = (e.clientX / window.innerWidth) * 2 - 1;
		targetY = 1 - (e.clientY / window.innerHeight) * 2;
		targetCssX = e.clientX;
		targetCssY = e.clientY;
		state.active = true;
	};

	const onOut = (e: PointerEvent) => {
		// pointerout fires on every element boundary; a null relatedTarget
		// means the pointer left the window entirely
		if (e.relatedTarget === null) state.active = false;
	};
	const onInactive = () => {
		state.active = false;
	};

	return {
		state,
		update() {
			state.x += (targetX - state.x) * 0.06;
			state.y += (targetY - state.y) * 0.06;
			state.cssX += (targetCssX - state.cssX) * 0.1;
			state.cssY += (targetCssY - state.cssY) * 0.1;
		},
		attach() {
			window.addEventListener("pointermove", onMove);
			window.addEventListener("pointerout", onOut);
			window.addEventListener("pointercancel", onInactive);
			window.addEventListener("blur", onInactive);
		},
		detach() {
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerout", onOut);
			window.removeEventListener("pointercancel", onInactive);
			window.removeEventListener("blur", onInactive);
		},
	};
}

export function isCoarsePointer(): boolean {
	return (
		window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 768
	);
}
