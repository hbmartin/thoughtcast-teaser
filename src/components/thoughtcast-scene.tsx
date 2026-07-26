"use client";

import { useEffect, useRef, useState } from "react";

const SCENE_LABEL =
	"A fountain pen fused with a wireframe loop antenna hovers over an impossible stone labyrinth of arches and staircases, casting a glowing teal waveform across the dark floor.";

const VERTEX_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
	vUv = aPos * 0.5 + 0.5;
	gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Fully procedural scene: raymarched SDFs, no textures.
const FRAGMENT_SRC = `
precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;

varying vec2 vUv;

// ---------------- noise ----------------
float hash21(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a = hash21(i);
	float b = hash21(i + vec2(1.0, 0.0));
	float c = hash21(i + vec2(0.0, 1.0));
	float d = hash21(i + vec2(1.0, 1.0));
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
	float s = 0.0;
	float a = 0.5;
	for (int i = 0; i < 3; i++) {
		s += a * vnoise(p);
		p = p * 2.03 + vec2(11.3, 7.7);
		a *= 0.5;
	}
	return s;
}
float n1(float x) {
	return vnoise(vec2(x, 3.71));
}

// ---------------- SDF primitives ----------------
float sdBox(vec3 p, vec3 b) {
	vec3 q = abs(p) - b;
	return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
}
float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
	vec3 pa = p - a;
	vec3 ba = b - a;
	float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
	return length(pa - ba * h) - r;
}
float sdRoundCone(vec3 p, vec3 a, vec3 b, float r1, float r2) {
	vec3 ba = b - a;
	float l2 = dot(ba, ba);
	float rr = r1 - r2;
	float a2 = l2 - rr * rr;
	float il2 = 1.0 / l2;
	vec3 pa = p - a;
	float y = dot(pa, ba);
	float z = y - l2;
	vec3 xp = pa * l2 - ba * y;
	float x2 = dot(xp, xp) * il2 * il2;
	float y2 = y * y * l2 * il2 * il2;
	float z2 = z * z * l2 * il2 * il2;
	float k = sign(rr) * rr * rr * x2;
	if (sign(z) * a2 * z2 > k) return sqrt(x2 + z2) - r2;
	if (sign(y) * a2 * y2 < k) return sqrt(x2 + y2) - r1;
	return (sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}
// capped cylinder along X
float sdCylX(vec3 p, float r, float h) {
	vec2 d = vec2(length(p.yz) - r, abs(p.x) - h);
	return min(max(d.x, d.y), 0.0) + length(max(d, 0.0));
}
vec2 opU(vec2 a, vec2 b) {
	return (a.x < b.x) ? a : b;
}

// ---------------- pen + antenna ----------------
// Local frame: +x along the pen toward the antenna, nib at negative x.
const vec3 PEN_POS = vec3(0.15, 2.1, 0.3);
const float PEN_SCALE = 1.18;
const vec3 PEN_X = vec3(0.82, 0.51, -0.26);
const vec3 PEN_Y = vec3(-0.4862, 0.8603, 0.1542);
const vec3 PEN_Z = vec3(0.3023, 0.0, 0.9533);

// materials: 1 stone, 2 dark metal, 3 brass, 4 iron, 5 floor
vec2 sdPen(vec3 pw) {
	vec3 q = pw - PEN_POS;
	float bound = length(q - PEN_X * 0.7) - 3.7 * PEN_SCALE;
	if (bound > 0.8) return vec2(bound, 2.0);
	vec3 p = vec3(dot(q, PEN_X), dot(q, PEN_Y), dot(q, PEN_Z)) / PEN_SCALE;

	// nib: flattened taper to a point
	vec3 pn = vec3(p.x, p.y, p.z * 1.9);
	float dNib = sdRoundCone(pn, vec3(-2.35, 0.0, 0.0), vec3(-1.47, 0.0, 0.0), 0.008, 0.165) / 1.9;

	// barrel with ridged grip
	float dBarrel = sdRoundCone(p, vec3(-1.44, 0.0, 0.0), vec3(-0.42, 0.0, 0.0), 0.132, 0.175);
	dBarrel -= 0.006 * sin(p.x * 85.0)
		* smoothstep(-1.12, -1.04, p.x) * (1.0 - smoothstep(-0.72, -0.64, p.x));

	// brass fittings
	float dCollar = sdCylX(p - vec3(-1.46, 0.0, 0.0), 0.150, 0.06);
	float dBand = sdCylX(p - vec3(-0.40, 0.0, 0.0), 0.185, 0.045);
	float dCoupler = sdCylX(p - vec3(1.82, 0.09, 0.0), 0.075, 0.14);

	// rods flaring from the barrel into the cage
	float lr = length(p.yz);
	float ang = atan(p.z, p.y);
	float sec = mod(ang + 0.3927, 0.7854) - 0.3927;
	vec2 qr = vec2(lr * cos(sec), lr * sin(sec));
	float rx = mix(0.05, 0.50, clamp((p.x + 0.40) / 1.15, 0.0, 1.0));
	float dRods = length(vec2(qr.x - rx, qr.y)) - 0.013;
	dRods = max(dRods, abs(p.x - 0.18) - 0.58);

	// elongated wire cage (stadium loop, 5 wires), tilted toward camera
	vec3 pc = p - vec3(0.85, 0.12, 0.0);
	pc.yz = vec2(0.8253 * pc.y - 0.5646 * pc.z, 0.5646 * pc.y + 0.8253 * pc.z);
	vec2 st = vec2(pc.x - clamp(pc.x, -0.85, 0.85), pc.y);
	float dRing = length(st) - 0.62;
	float zn = pc.z - 0.10 * clamp(floor(pc.z / 0.10 + 0.5), -1.0, 1.0);
	float w1 = length(vec2(dRing, zn)) - 0.017;
	float w2 = length(vec2(abs(dRing) - 0.09, pc.z)) - 0.017;
	float dCage = min(w1, w2);

	// yagi boom with dipole elements
	float dBoom = sdCapsule(p, vec3(1.95, 0.08, 0.0), vec3(3.5, 0.20, 0.0), 0.035);
	float k = clamp(floor((p.x - 1.81) / 0.28), 0.0, 5.0);
	float xe = 1.95 + 0.28 * k;
	float ye = 0.08 + (xe - 1.95) * 0.077;
	float dEl = sdCapsule(p, vec3(xe, ye - 0.34, 0.0), vec3(xe, ye + 0.34, 0.0), 0.017);

	vec2 res = vec2(dNib, 2.0);
	res = opU(res, vec2(dBarrel, 2.0));
	res = opU(res, vec2(dCollar, 3.0));
	res = opU(res, vec2(dBand, 3.0));
	res = opU(res, vec2(dCoupler, 3.0));
	res = opU(res, vec2(dRods, 4.0));
	res = opU(res, vec2(dCage, 4.0));
	res = opU(res, vec2(dBoom, 4.0));
	res = opU(res, vec2(dEl, 4.0));
	res.x *= PEN_SCALE;
	return res;
}

// ---------------- architecture ----------------
// arch-shaped opening (rect + semicircle) used for boolean subtraction
float archOpen(vec3 p, float w, float h, float t) {
	float dbox = sdBox(vec3(p.x, p.y - h * 0.5, p.z), vec3(w, h * 0.5, t));
	float dcyl = max(length(vec2(p.x, p.y - h)) - w, abs(p.z) - t);
	return min(dbox, dcyl);
}

vec2 sdArch(vec3 p) {
	float d = 1e9;

	// right terrace over arched substructure, arcaded wall on top
	{
		float ter = sdBox(p - vec3(7.2, 1.5, -1.0), vec3(2.8, 1.5, 9.5));
		vec3 o = vec3(mod(p.z + 1.15, 2.3) - 1.15, p.y, p.x - 4.4);
		ter = max(ter, -archOpen(o, 0.62, 1.6, 1.0));
		d = min(d, ter);
		float w2 = sdBox(p - vec3(8.6, 4.2, -1.0), vec3(1.0, 1.4, 9.5));
		vec3 o2 = vec3(mod(p.z + 1.15, 2.3) - 1.15, p.y - 3.3, p.x - 8.6);
		w2 = max(w2, -archOpen(o2, 0.55, 1.3, 1.3));
		d = min(d, w2);
	}
	// left terrace, taller, with big arches
	{
		float ter = sdBox(p - vec3(-7.4, 2.0, -0.5), vec3(2.6, 2.0, 10.0));
		vec3 o = vec3(mod(p.z + 1.3, 2.6) - 1.3, p.y, p.x + 4.9);
		ter = max(ter, -archOpen(o, 0.7, 2.2, 1.0));
		d = min(d, ter);
	}
	// back wall, double arcade
	{
		float wall = sdBox(p - vec3(0.0, 2.9, -7.0), vec3(12.0, 2.9, 0.8));
		vec3 o1 = vec3(mod(p.x + 1.25, 2.5) - 1.25, p.y, p.z + 7.0);
		wall = max(wall, -archOpen(o1, 0.72, 1.9, 1.1));
		vec3 o2 = vec3(mod(p.x, 2.5) - 1.25, p.y - 3.2, p.z + 7.0);
		wall = max(wall, -archOpen(o2, 0.58, 1.5, 1.1));
		d = min(d, wall);
	}
	// distant tall block with grand arches
	{
		float wall = sdBox(p - vec3(0.0, 4.5, -11.5), vec3(14.0, 4.5, 1.2));
		vec3 o = vec3(mod(p.x + 2.0, 4.0) - 2.0, p.y, p.z + 11.5);
		wall = max(wall, -archOpen(o, 1.1, 3.2, 1.5));
		d = min(d, wall);
	}
	// stepped parapet walls (Escher staircase silhouettes), exact per-step boxes
	{
		vec3 q = p - vec3(-5.4, 0.0, -4.8);
		float cell = clamp(floor((q.x + 2.2) / 0.44), 0.0, 10.0);
		float xl = q.x + 2.2 - (cell + 0.5) * 0.44;
		float topY = clamp(2.2 + 0.42 * cell, 2.2, 4.6);
		d = min(d, sdBox(vec3(xl, q.y - topY * 0.5, q.z), vec3(0.23, topY * 0.5, 0.7)));
	}
	{
		vec3 q = p - vec3(5.8, 0.0, -5.2);
		float cell = clamp(floor((-q.x + 2.0) / 0.42), 0.0, 10.0);
		float xl = -q.x + 2.0 - (cell + 0.5) * 0.42;
		float topY = clamp(2.0 + 0.4 * cell, 2.0, 4.2);
		d = min(d, sdBox(vec3(xl, q.y - topY * 0.5, q.z), vec3(0.22, topY * 0.5, 0.7)));
	}
	// grand staircase, right foreground, descending into the courtyard
	{
		vec3 q = p - vec3(4.8, 0.0, 3.2);
		float cell = clamp(floor((q.z + 2.6) / 0.5), 0.0, 10.0);
		float zl = q.z + 2.6 - (cell + 0.5) * 0.5;
		float topY = clamp(1.7 - 0.38 * cell, 0.05, 1.7);
		d = min(d, sdBox(vec3(q.x, q.y - topY * 0.5, zl), vec3(1.4, topY * 0.5, 0.26)));
	}
	// staircase, left, down from the terrace
	{
		vec3 q = p - vec3(-4.9, 0.0, 3.6);
		float cell = clamp(floor((q.z + 2.4) / 0.5), 0.0, 9.0);
		float zl = q.z + 2.4 - (cell + 0.5) * 0.5;
		float topY = clamp(1.7 - 0.4 * cell, 0.05, 1.7);
		d = min(d, sdBox(vec3(q.x, q.y - topY * 0.5, zl), vec3(1.2, topY * 0.5, 0.26)));
	}
	// high bridge with small arches
	{
		float b = sdBox(p - vec3(0.5, 5.5, -5.6), vec3(7.0, 0.6, 0.9));
		vec3 o = vec3(mod(p.x + 1.1, 2.2) - 1.1, p.y - 4.6, p.z + 5.6);
		b = max(b, -archOpen(o, 0.5, 0.55, 1.2));
		d = min(d, b);
	}
	return vec2(d, 1.0);
}

vec2 map(vec3 p) {
	vec2 res = vec2(p.y, 5.0);
	res = opU(res, sdArch(p));
	res = opU(res, sdPen(p));
	return res;
}

// ---------------- raymarching ----------------
vec2 march(vec3 ro, vec3 rd) {
	float t = 0.0;
	float m = -1.0;
	for (int i = 0; i < 128; i++) {
		vec3 pos = ro + rd * t;
		vec2 h = map(pos);
		if (h.x < 0.0008 + 0.0007 * t) {
			m = h.y;
			break;
		}
		t += h.x * 0.85;
		if (t > 60.0) {
			m = -1.0;
			break;
		}
	}
	// refine: settles grazing hits so the material doesn't dither
	if (m > 0.0) {
		for (int j = 0; j < 2; j++) {
			vec2 h = map(ro + rd * t);
			t += h.x;
			m = h.y;
		}
	}
	return vec2(t, m);
}

vec3 calcNormal(vec3 p) {
	vec2 e = vec2(0.0015, -0.0015);
	return normalize(
		e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x +
		e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x);
}

float calcAO(vec3 p, vec3 n) {
	float occ = 0.0;
	float sca = 1.0;
	for (int i = 0; i < 5; i++) {
		float h = 0.02 + 0.11 * float(i);
		occ += (h - map(p + n * h).x) * sca;
		sca *= 0.7;
	}
	return clamp(1.0 - 1.5 * occ, 0.0, 1.0);
}

float softShadow(vec3 ro, vec3 rd) {
	float res = 1.0;
	float t = 0.04;
	for (int i = 0; i < 26; i++) {
		float h = map(ro + rd * t).x;
		res = min(res, 9.0 * h / t);
		t += clamp(h, 0.02, 0.5);
		if (res < 0.005 || t > 16.0) break;
	}
	return clamp(res, 0.0, 1.0);
}

// ---------------- floor signal glow ----------------
const vec2 SIGNAL_C = vec2(1.2, 0.7); // (x, z) on the floor
const vec3 TEAL = vec3(0.42, 0.95, 0.92);

vec3 floorGlow(vec2 xz, float t) {
	float u = xz.x - SIGNAL_C.x;
	float v = xz.y - SIGNAL_C.y;

	// bright central streak
	float streak = exp(-v * v * 42.0) * exp(-u * u * 0.03) * 1.05;

	// waveform: thin vertical lines under a noisy spiky envelope
	float idx = floor(u * 10.0 + 0.5);
	float lineD = abs(fract(u * 10.0) - 0.5) / 10.0;
	float lines = smoothstep(0.016, 0.004, lineD);
	float env = pow(n1(u * 2.2), 2.0) * 0.8 + pow(n1(u * 5.1 + 17.0), 3.0) * 0.55;
	env *= (0.45 + 0.9 * hash21(vec2(idx, 2.0))) * exp(-abs(u) * 0.30) * 1.7;
	float wav = lines * smoothstep(env, env * 0.5, abs(v));

	// expanding ripple rings
	float r = length(vec2(u, v * 1.25));
	float ringD = abs(fract(r * 2.4 - t * 0.14) - 0.5) / 2.4;
	float rings = smoothstep(0.04, 0.007, ringD) * exp(-r * 0.62) * 0.5;

	// faint measurement grid
	vec2 g = abs(fract(xz * 1.2) - 0.5);
	float grid = smoothstep(0.03, 0.012, min(g.x, g.y)) * exp(-r * 0.5) * 0.05;

	// small spectrum chart in front
	float chart = 0.0;
	vec2 cuv = (xz - vec2(2.8, 2.6)) / vec2(2.0, 0.9);
	if (abs(cuv.x) < 0.5 && abs(cuv.y) < 0.5) {
		float bx = fract(cuv.x * 24.0);
		float bh = pow(n1(floor(cuv.x * 24.0) * 0.37 + 5.0), 2.2);
		float bar = step(cuv.y + 0.5, bh) * step(0.25, bx) * step(bx, 0.85);
		float axis = smoothstep(0.02, 0.0, abs(cuv.y + 0.5))
			+ smoothstep(0.012, 0.0, abs(cuv.x + 0.5));
		chart = bar * 0.45 + axis * 0.5;
	}

	// breathing pulse + playhead sweep
	float pulse = 0.78 + 0.22 * sin(t * 1.3);
	float sweep = exp(-pow((u - (fract(t * 0.05) * 9.0 - 4.5)) * 1.4, 2.0));
	float amt = (streak + wav * 0.9 + rings + chart) * pulse
		+ (wav * 0.8 + streak * 0.4) * sweep * 0.6;

	return TEAL * amt + vec3(1.0) * streak * 0.2 + TEAL * grid;
}

// ---------------- shading ----------------
const vec3 KEY_L = vec3(0.3017, 0.8548, -0.4224); // top-back key: shadows fall toward camera
const vec3 FILL_L = vec3(-0.4419, 0.2455, 0.8628); // soft front-left fill

vec3 shade(vec3 pos, vec3 rd, float m, float t) {
	vec3 n = calcNormal(pos);
	float ao = calcAO(pos, n);
	float sha = softShadow(pos + n * 0.02, KEY_L);
	float dif = clamp(dot(n, KEY_L), 0.0, 1.0) * sha;
	float fil = clamp(dot(n, FILL_L), 0.0, 1.0);
	vec3 amb = vec3(0.24, 0.25, 0.265) * (0.55 + 0.45 * n.y);

	vec3 albedo;
	float specPow = 16.0;
	float specK = 0.08;
	if (m < 1.5) { // stone
		float tex = fbm(pos.xy * 1.1 + pos.zx * 0.6);
		albedo = mix(vec3(0.48, 0.46, 0.42), vec3(0.64, 0.61, 0.56), tex);
		// masonry courses
		float course = smoothstep(0.46, 0.495, abs(fract(pos.y * 1.4) - 0.5));
		albedo *= 1.0 - 0.22 * course;
		albedo *= 0.72 + 0.28 * smoothstep(0.0, 1.8, pos.y); // grime near ground
		specPow = 8.0;
		specK = 0.03;
	} else if (m < 2.5) { // dark pen metal
		albedo = vec3(0.17, 0.165, 0.16);
		specPow = 48.0;
		specK = 1.2;
	} else if (m < 3.5) { // brass
		albedo = vec3(0.36, 0.27, 0.12);
		specPow = 28.0;
		specK = 0.65;
	} else { // iron wires
		albedo = vec3(0.14, 0.132, 0.125);
		specPow = 24.0;
		specK = 0.55;
	}

	vec3 col = albedo * (amb * ao
		+ dif * vec3(1.25, 1.18, 1.05)
		+ fil * vec3(0.30, 0.32, 0.34));

	// specular + fresnel rim for metals
	vec3 h = normalize(KEY_L - rd);
	col += vec3(1.0, 0.98, 0.9) * pow(clamp(dot(n, h), 0.0, 1.0), specPow) * specK * (0.25 + 0.75 * dif);
	if (m > 1.5) {
		float fre = pow(1.0 - clamp(dot(n, -rd), 0.0, 1.0), 3.0);
		col += vec3(0.30, 0.32, 0.33) * fre * ao;
		// front sheen so dark metal reads against the dark floor
		vec3 h2 = normalize(FILL_L - rd);
		col += vec3(0.9, 0.93, 0.95) * pow(clamp(dot(n, h2), 0.0, 1.0), 24.0) * 0.22 * ao;
	}

	// teal bounce light from the floor signal (mostly on the metal object)
	vec3 sig = vec3(SIGNAL_C.x, 0.0, SIGNAL_C.y);
	vec3 toSig = normalize(sig - pos);
	float bounce = clamp(dot(n, toSig), 0.0, 1.0) * (0.3 + 0.7 * clamp(-n.y, 0.0, 1.0));
	float bounceK = (m < 1.5) ? 0.18 : 0.9;
	col += TEAL * bounce * exp(-length(sig - pos) * 0.30) * bounceK;

	return col * (0.4 + 0.6 * ao);
}

void main() {
	float t = uTime;

	// camera: gentle orbit from mouse + idle drift
	float yaw = uMouse.x * 0.07 + sin(t * 0.07) * 0.012;
	float pitch = uMouse.y * 0.045 + cos(t * 0.09) * 0.009;
	vec3 ta = vec3(0.4, 1.85, -0.2);
	vec3 off = vec3(0.0, 1.9, 5.6);
	float cy = cos(yaw); float sy = sin(yaw);
	off.xz = vec2(cy * off.x + sy * off.z, -sy * off.x + cy * off.z);
	float cp = cos(pitch); float sp = sin(pitch);
	off.yz = vec2(cp * off.y + sp * off.z, -sp * off.y + cp * off.z);
	vec3 ro = ta + off;

	vec3 fw = normalize(ta - ro);
	vec3 ri = normalize(cross(fw, vec3(0.0, 1.0, 0.0)));
	vec3 up = cross(ri, fw);
	vec2 sc = vUv * 2.0 - 1.0;
	sc.x *= uRes.x / uRes.y;
	vec3 rd = normalize(sc.x * ri + sc.y * up + 2.1 * fw);

	vec2 hit = march(ro, rd);
	vec3 col;
	if (hit.y < 0.0) {
		// haze above the courtyard
		col = mix(vec3(0.10, 0.11, 0.12), vec3(0.20, 0.21, 0.22),
			smoothstep(-0.1, 0.5, rd.y));
	} else {
		vec3 pos = ro + rd * hit.x;
		if (hit.y > 4.5) {
			// floor: dark slab + emissive signal
			vec3 n = vec3(0.0, 1.0, 0.0);
			float sha = softShadow(pos + n * 0.02, KEY_L);
			float tex = fbm(pos.xz * 0.9);
			vec3 base = vec3(0.048, 0.054, 0.062) * (0.7 + 0.6 * tex);
			base *= 0.30 + 0.70 * sha;
			vec3 h = normalize(KEY_L - rd);
			base += vec3(0.5, 0.55, 0.6) * pow(clamp(dot(n, h), 0.0, 1.0), 64.0) * 0.15 * sha;
			// emissive: never shadowed
			col = base + floorGlow(pos.xz, t);
		} else {
			col = shade(pos, rd, hit.y, hit.x);
		}
		// depth fog
		float fog = 1.0 - exp(-hit.x * hit.x * 0.0009);
		col = mix(col, vec3(0.15, 0.16, 0.17), fog);
	}

	// grade: ACES-ish tonemap, slight desaturation, cool tint
	col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
	float lum = dot(col, vec3(0.299, 0.587, 0.114));
	col = mix(vec3(lum), col, 0.93) * vec3(0.985, 1.0, 1.02);

	// vignette + grain
	vec2 vc = vUv - 0.5;
	col *= 1.0 - dot(vc, vc) * 0.6;
	col += (hash21(gl_FragCoord.xy + fract(t) * 100.0) - 0.5) * 0.02;

	gl_FragColor = vec4(col, 1.0);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string) {
	const shader = gl.createShader(type);
	if (!shader) return null;
	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
		console.error("Shader compile error:", gl.getShaderInfoLog(shader));
		gl.deleteShader(shader);
		return null;
	}
	return shader;
}

export default function ThoughtcastScene() {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [failed, setFailed] = useState(false);
	const [ready, setReady] = useState(false);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;

		const gl = canvas.getContext("webgl", {
			antialias: false,
			alpha: false,
			powerPreference: "high-performance",
		});
		if (!gl) {
			setFailed(true);
			return;
		}

		const vertexShader = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SRC);
		const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SRC);
		const program = gl.createProgram();
		if (!vertexShader || !fragmentShader || !program) {
			setFailed(true);
			return;
		}
		gl.attachShader(program, vertexShader);
		gl.attachShader(program, fragmentShader);
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			console.error("Program link error:", gl.getProgramInfoLog(program));
			setFailed(true);
			return;
		}
		gl.useProgram(program);

		// One clipped triangle covers the whole viewport
		const buffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(
			gl.ARRAY_BUFFER,
			new Float32Array([-1, -1, 3, -1, -1, 3]),
			gl.STATIC_DRAW,
		);
		const aPos = gl.getAttribLocation(program, "aPos");
		gl.enableVertexAttribArray(aPos);
		gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

		const uRes = gl.getUniformLocation(program, "uRes");
		const uTime = gl.getUniformLocation(program, "uTime");
		const uMouse = gl.getUniformLocation(program, "uMouse");

		const reduceMotion = window.matchMedia(
			"(prefers-reduced-motion: reduce)",
		).matches;

		let disposed = false;
		let announced = false;
		let raf = 0;
		const mouse = { x: 0, y: 0, targetX: 0, targetY: 0 };
		const start = performance.now();

		const draw = () => {
			const t = reduceMotion ? 12.0 : (performance.now() - start) / 1000;
			mouse.x += (mouse.targetX - mouse.x) * 0.06;
			mouse.y += (mouse.targetY - mouse.y) * 0.06;
			gl.uniform1f(uTime, t);
			gl.uniform2f(uMouse, mouse.x, mouse.y);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};

		const loop = () => {
			if (disposed) return;
			draw();
			if (!announced) {
				announced = true;
				setReady(true);
			}
			raf = requestAnimationFrame(loop);
		};

		const resize = () => {
			// raymarching is fill-rate bound: cap the internal resolution
			const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
			canvas.width = Math.round(canvas.clientWidth * dpr);
			canvas.height = Math.round(canvas.clientHeight * dpr);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.uniform2f(uRes, canvas.width, canvas.height);
			if (reduceMotion) draw();
		};
		resize();
		window.addEventListener("resize", resize);

		const onPointerMove = (e: PointerEvent) => {
			mouse.targetX = (e.clientX / window.innerWidth) * 2 - 1;
			mouse.targetY = 1 - (e.clientY / window.innerHeight) * 2;
		};
		if (!reduceMotion) window.addEventListener("pointermove", onPointerMove);

		if (reduceMotion) {
			draw();
			setReady(true);
		} else {
			raf = requestAnimationFrame(loop);
		}

		return () => {
			disposed = true;
			cancelAnimationFrame(raf);
			window.removeEventListener("resize", resize);
			window.removeEventListener("pointermove", onPointerMove);
			gl.deleteBuffer(buffer);
			gl.deleteProgram(program);
			gl.deleteShader(vertexShader);
			gl.deleteShader(fragmentShader);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	if (failed) {
		return (
			<main className="fixed inset-0 flex items-center justify-center">
				<h1 className="text-2xl font-semibold tracking-widest uppercase">
					ThoughtCast
				</h1>
			</main>
		);
	}

	return (
		<main className="fixed inset-0">
			<canvas
				ref={canvasRef}
				role="img"
				aria-label={SCENE_LABEL}
				className={`h-full w-full transition-opacity duration-1000 ${
					ready ? "opacity-100" : "opacity-0"
				}`}
			/>
		</main>
	);
}
