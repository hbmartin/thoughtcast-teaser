import { FONT_FAMILY } from "./constants";

/** Await the scene fonts with a timeout so a slow font never blocks first
 * paint. If they land late, the caller can regenerate text via onFontsLate. */
export async function ensureSceneFonts(): Promise<{
	loaded: boolean;
	timedOut: boolean;
}> {
	if (typeof document === "undefined" || !("fonts" in document)) {
		return { loaded: false, timedOut: false };
	}
	const load: Promise<{ loaded: boolean; timedOut: boolean }> = Promise.all([
		document.fonts.load(`500 32px "${FONT_FAMILY}"`),
		document.fonts.load(`italic 400 32px "${FONT_FAMILY}"`),
	])
		.then((sets) => ({
			loaded: sets.every((s) => s.length > 0),
			timedOut: false,
		}))
		.catch(() => ({ loaded: false, timedOut: false }));
	const timeout = new Promise<{ loaded: boolean; timedOut: boolean }>(
		(resolve) =>
			setTimeout(() => resolve({ loaded: false, timedOut: true }), 2500),
	);
	return Promise.race([load, timeout]);
}

/** Fires cb once if/when fonts finish after a failed ensureSceneFonts. */
export function onFontsLate(cb: () => void): () => void {
	let cancelled = false;
	if (typeof document !== "undefined" && "fonts" in document) {
		document.fonts.ready.then(() => {
			const loaded =
				document.fonts.check(`500 32px "${FONT_FAMILY}"`) &&
				document.fonts.check(`italic 400 32px "${FONT_FAMILY}"`);
			if (!cancelled && loaded) cb();
		});
	}
	return () => {
		cancelled = true;
	};
}
