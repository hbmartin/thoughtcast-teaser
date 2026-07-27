import type { Settings } from "./types";

const KEY = "thoughtcast:settings:v1";

export const DEFAULT_SETTINGS: Settings = {
	version: 1,
	float: true,
	shimmer: true,
	parts: true,
	parallax: true,
	accent: 0,
};

type Listener = (s: Settings) => void;

let current: Settings | null = null;
const listeners = new Set<Listener>();

function load(): Settings {
	if (typeof window === "undefined") return DEFAULT_SETTINGS;
	let stored: Partial<Settings> = {};
	try {
		const raw = window.localStorage.getItem(KEY);
		if (raw) {
			const parsed = JSON.parse(raw);
			if (parsed && parsed.version === 1) stored = parsed;
		}
	} catch {
		// private mode / quota — fall through to defaults
	}
	const s = { ...DEFAULT_SETTINGS, ...stored };

	// Query-param overrides (?accent=1&float=0...), applied but not persisted
	// until the user touches a control.
	const params = new URLSearchParams(window.location.search);
	const bool = (name: keyof Settings) => {
		const v = params.get(name);
		if (v === "0" || v === "false") (s[name] as boolean) = false;
		else if (v === "1" || v === "true") (s[name] as boolean) = true;
	};
	bool("float");
	bool("shimmer");
	bool("parts");
	bool("parallax");
	const accent = params.get("accent");
	if (accent === "0" || accent === "1" || accent === "2") {
		s.accent = Number(accent) as Settings["accent"];
	}
	return s;
}

export function getSettings(): Settings {
	if (current === null) current = load();
	return current;
}

export function setSettings(patch: Partial<Settings>): void {
	current = { ...getSettings(), ...patch, version: 1 };
	try {
		window.localStorage.setItem(KEY, JSON.stringify(current));
	} catch {
		// non-fatal
	}
	for (const l of listeners) l(current);
}

export function subscribeSettings(fn: Listener): () => void {
	listeners.add(fn);
	return () => listeners.delete(fn);
}
