import { FONT_FAMILY } from "./constants";

/** Await the scene fonts with a timeout so a slow font never blocks first
 * paint. If they land late, the caller can regenerate text via onFontsLate. */
export async function ensureSceneFonts(): Promise<{ loaded: boolean }> {
	if (typeof document === "undefined" || !("fonts" in document)) {
		return { loaded: false };
	}
	const load = Promise.all([
		document.fonts.load(`500 32px "${FONT_FAMILY}"`),
		document.fonts.load(`italic 400 32px "${FONT_FAMILY}"`),
	]).then(
		(sets) => sets.every((s) => s.length > 0),
		() => false,
	);
	const timeout = new Promise<boolean>((resolve) =>
		setTimeout(() => resolve(false), 2500),
	);
	const loaded = await Promise.race([load, timeout]);
	return { loaded };
}

/** Fires cb once if/when fonts finish after a failed ensureSceneFonts. */
export function onFontsLate(cb: () => void): () => void {
	let cancelled = false;
	if (typeof document !== "undefined" && "fonts" in document) {
		document.fonts.ready.then(() => {
			if (!cancelled) cb();
		});
	}
	return () => {
		cancelled = true;
	};
}
