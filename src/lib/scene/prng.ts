/** Deterministic randomness shared by all variants. hash/vnoise mirror the
 * GLSL implementations in the WebGL shaders (fract(sin(x*127.1)*43758.5453))
 * so every variant shows the same chart/ripple shapes. */

export function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const fract = (x: number) => x - Math.floor(x);

/** 1D hash, identical to GLSL `fract(sin(x*127.1)*43758.5453123)`. */
export function hash1(x: number): number {
	return fract(Math.sin(x * 127.1) * 43758.5453123);
}

/** 2D hash, identical to GLSL `fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123)`. */
export function hash2(x: number, y: number): number {
	return fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453123);
}

/** 1D value noise with smoothstep interpolation, matches the GLSL twin. */
export function vnoise1(x: number): number {
	const i = Math.floor(x);
	const f = x - i;
	const u = f * f * (3 - 2 * f);
	return hash1(i) * (1 - u) + hash1(i + 1) * u;
}

/** 2D value noise with smoothstep interpolation, matches the GLSL twin. */
export function vnoise2(x: number, y: number): number {
	const ix = Math.floor(x);
	const iy = Math.floor(y);
	const fx = x - ix;
	const fy = y - iy;
	const ux = fx * fx * (3 - 2 * fx);
	const uy = fy * fy * (3 - 2 * fy);
	const a = hash2(ix, iy);
	const b = hash2(ix + 1, iy);
	const c = hash2(ix, iy + 1);
	const d = hash2(ix + 1, iy + 1);
	return (
		a * (1 - ux) * (1 - uy) +
		b * ux * (1 - uy) +
		c * (1 - ux) * uy +
		d * ux * uy
	);
}

/** GLSL source for the matching hash/noise, to embed in shaders. */
export const GLSL_NOISE = /* glsl */ `
float hash1(float x) { return fract(sin(x * 127.1) * 43758.5453123); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float vnoise1(float x) {
	float i = floor(x); float f = fract(x);
	float u = f * f * (3.0 - 2.0 * f);
	return mix(hash1(i), hash1(i + 1.0), u);
}
float vnoise2(vec2 p) {
	vec2 i = floor(p); vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),
		mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
		u.y);
}
`;
