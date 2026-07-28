import { GLSL_NOISE } from "~/lib/scene/prng";

export const VERTEX_SRC = `#version 300 es
in vec2 aPos;
void main() {
	gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// The whole scene in one pass, composed bottom-up:
// dark engraved field -> ripple plate + crests -> chart -> machine texture
// (masked, over the rings) -> ink drop -> engraved text -> grain/vignette.
// All coords in CSS px, origin top-left, y down (matches SceneLayout).
// GLSL ES leaves smoothstep undefined for edge0 >= edge1 — keep edges
// ascending and write falling ramps as 1.0 - smoothstep(lo, hi, x).
export const FRAGMENT_SRC = `#version 300 es
precision highp float;

uniform vec2 uRes;          // css px
uniform float uDpr;
uniform float uTime;
uniform vec2 uPointer;      // normalized -1..1 (y up), zero when inactive
uniform vec3 uAccent;
uniform float uAccentAmt;

uniform sampler2D uMachineTex;
uniform sampler2D uTextTex;
uniform sampler2D uDataTex;

uniform vec4 uMachineRect;  // x, y, w, h (css)
uniform vec2 uNib;          // css
uniform vec2 uRippleCenter; // css
uniform float uScale;       // css px per source px
uniform vec4 uChartRect;    // top, bottom, baseline, gridPitch (css)
uniform vec4 uTitleRect;
uniform vec4 uCaptionRect;
uniform float uTextSplit;   // title height fraction of the text atlas
uniform vec4 uCrests;       // r0, s0, r1, s1 (r normalized to maxRadius)
uniform vec4 uDrop;         // yOffset(src px), radius(src px), scaleX, scaleY
uniform vec2 uDropMisc;     // alpha, flash
uniform vec4 uToggles;      // float, shimmer, parallax, low-quality
uniform float uSquash;      // ripple ellipse squash
uniform float uMaxRadius;   // ripple max radius, css px

out vec4 outColor;

${GLSL_NOISE}

const vec3 CREAM = vec3(0.827, 0.800, 0.741);   // rgb(211,204,189)
const vec3 FIELD = vec3(0.039, 0.039, 0.039);   // #0a0a0a

float ellipseR(vec2 d) {
	return length(vec2(d.x, d.y / uSquash));
}

// Engraved background strokes: anisotropic value noise thresholded to sparse
// horizontal-ish cream ticks, in source-px frequency so density matches the
// plate at any viewport size.
float fieldStrokes(vec2 q) {
	float n = vnoise2(vec2(q.x * 0.055 + q.y * 0.012, q.y * 0.42));
	float n2 = uToggles.w > 0.5 ? 0.5 : vnoise2(vec2(q.x * 0.021, q.y * 0.13) + 7.3);
	float strokes = smoothstep(0.82, 0.90, n) * (0.35 + 0.65 * n2);
	return strokes;
}

// Ring field: static engraved plate + traveling crest brightening.
// Returns line intensity 0..1 and crest weight for tinting.
vec2 ringField(vec2 p) {
	vec2 d = p - uRippleCenter;
	float rc = ellipseR(d);
	float r = rc / uMaxRadius;
	// no early return before fwidth: a 2x2 quad straddling the cutoff would
	// see undefined derivatives — mask the contribution at the end instead
	float theta = atan(d.y / uSquash, d.x);

	float N = 58.0;
	// cap ring density: >= 6 device px per ring period at the rim
	float rimSpacing = uMaxRadius * uDpr / N;
	N *= clamp(rimSpacing / 6.0, 0.35, 1.0);

	float u0 = N * pow(max(r, 1e-4), 0.85);
	float ring = floor(u0);
	// per-ring polar wobble — the engraved cue (never perfect ellipses)
	float u = u0 + 0.30 * (vnoise2(vec2(theta * 3.0, ring * 0.7)) - 0.5)
	            + 0.05 * sin(uTime * 0.2 + ring * 1.7);
	ring = floor(u);

	float aa = max(fwidth(u), 1e-4);
	float hw = 0.13 + 0.17 * exp(-r * 3.0);          // heavier near center
	hw *= 0.6 + 0.8 * hash1(ring);                    // per-ring weight
	hw *= 0.75 + 0.5 * vnoise2(vec2(theta * 8.0, ring)); // pressure along ring
	float line = 1.0 - smoothstep(hw - aa, hw + aa, abs(fract(u) - 0.5));
	// band-limit: collapse to average tone when a period is under ~2 px
	line = mix(line, hw * 2.0, smoothstep(0.25, 0.5, aa));

	// crests brighten existing lines as they travel
	float crest = uCrests.y * exp(-pow((r - uCrests.x) * 14.0, 2.0))
	            + uCrests.w * exp(-pow((r - uCrests.z) * 14.0, 2.0));
	float fade = exp(-1.25 * r) * (1.0 - smoothstep(1.0, 1.7, r));
	fade *= 1.0 - step(1.6, r);
	return vec2(line * fade * (1.0 + 0.9 * crest), crest * line * fade);
}

vec3 chartLayer(vec2 p, vec3 col) {
	float top = uChartRect.x;
	float bottom = uChartRect.y;
	float baseline = uChartRect.z;
	float pitch = uChartRect.w;
	if (p.y < top - 8.0 || p.y > bottom + 8.0) return col;
	float band = smoothstep(top - 6.0, top + 14.0, p.y)
	           * (1.0 - smoothstep(bottom - 14.0, bottom + 6.0, p.y));

	// faint square grid, centered on the ripple axis
	float gx = abs(fract((p.x - uRippleCenter.x) / pitch + 0.5) - 0.5) * pitch;
	float gy = abs(fract((p.y - baseline) / pitch + 0.5) - 0.5) * pitch;
	float grid = ((1.0 - smoothstep(0.2, 0.7, gx))
	            + (1.0 - smoothstep(0.2, 0.7, gy))) * 0.10;
	col += CREAM * grid * band;

	float u = p.x / uRes.x;
	vec4 data = texture(uDataTex, vec2(u, 0.5));

	// waveform bars: symmetric about the baseline, denser cap on top
	float barPitch = max(9.0, pitch * 0.14);
	float bi = floor(p.x / barPitch);
	float bc = (bi + 0.5) * barPitch;
	vec4 bdata = texture(uDataTex, vec2(bc / uRes.x, 0.5));
	float amp = (baseline - top) * 0.52;
	float h = bdata.r * amp;
	float inBarX = 1.0 - smoothstep(barPitch * 0.30, barPitch * 0.36, abs(p.x - bc));
	float upper = 1.0 - smoothstep(-1.0, 1.0, baseline - h - p.y);
	float lower = 1.0 - smoothstep(-1.0, 1.0, p.y - (baseline + h * 0.72));
	float bar = inBarX * upper * lower * band;
	// engraved texture inside bars: horizontal hatch
	float hatch = 0.75 + 0.25 * smoothstep(0.3, 0.7, fract(p.y * 0.5));
	float barTint = clamp(bdata.b * 1.4 + bdata.r * 0.7, 0.0, 1.0);
	vec3 barColor = mix(CREAM, uAccent, uAccentAmt * barTint);
	col += barColor * bar * hatch * 0.42;

	// graph line: heightfield with slope-corrected thickness.
	// Line meanders ~55% up the band; G channel encodes -1..1.
	float lineMid = baseline - (baseline - top) * 0.55;
	float lineAmp = (baseline - top) * 0.17;
	float ly = lineMid - (data.g * 2.0 - 1.0) * lineAmp;
	float gR = texture(uDataTex, vec2(u + 2.0 / uRes.x, 0.5)).g;
	float lyR = lineMid - (gR * 2.0 - 1.0) * lineAmp;
	float slope = (lyR - ly) / 2.0;
	float w = 0.8 * sqrt(1.0 + slope * slope);
	float dLine = abs(p.y - ly) / max(w, 0.75);
	float lineM = (1.0 - smoothstep(0.4, 1.8, dLine)) * band;
	// traveling highlight on the line
	float head = exp(-pow((u - fract(uTime * 0.045)) * 30.0, 2.0));
	vec3 lineColor = mix(CREAM, uAccent, uAccentAmt * head);
	col += lineColor * lineM * (0.5 + 0.55 * head);

	// dot markers every ~3 bar pitches
	float mPitch = barPitch * 3.0;
	float mi = floor(p.x / mPitch);
	float mcx = (mi + 0.5) * mPitch;
	vec4 mdata = texture(uDataTex, vec2(mcx / uRes.x, 0.5));
	float my = lineMid - (mdata.g * 2.0 - 1.0) * lineAmp;
	float dDot = length(vec2(p.x - mcx, p.y - my));
	float dotM = (1.0 - smoothstep(1.2, 2.4, dDot)) * band;
	col += mix(CREAM, uAccent, uAccentAmt * head) * dotM * 0.7;
	return col;
}

void main() {
	vec2 p = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
	float t = uTime;
	float lowQ = uToggles.w;

	// parallax: layered depth — machine moves most, rings least
	vec2 par = uPointer * uToggles.z;

	// source-space coords for field strokes (scale-invariant density)
	vec2 q = (p - uRippleCenter + par * 2.5) / uScale;

	vec3 col = FIELD;
	// breathing blotch in the dark field
	col += vec3(0.012) * vnoise2(q * 0.008 + t * 0.02);
	col += CREAM * fieldStrokes(q) * 0.16;

	// heat-shimmer refraction near the water line (skip on low quality)
	vec2 refr = vec2(0.0);
	if (lowQ < 0.5) {
		float waterDist = abs(p.y - uRippleCenter.y);
		float heat = exp(-waterDist / (140.0 * uScale + 40.0));
		refr = (vec2(
			vnoise2(p * 0.035 + vec2(0.0, t * 0.7)),
			vnoise2(p * 0.035 + vec2(9.7, t * 0.55))
		) - 0.5) * 2.2 * heat;
	}

	// bright pool sheen near the impact point, like the reference's center
	float poolR = ellipseR(p - uRippleCenter) / uMaxRadius;
	col += CREAM * exp(-poolR * 3.2) * 0.055;

	// ripple plate + crests
	vec2 rings = ringField(p + refr + par * 1.5);
	vec3 ringColor = mix(CREAM, uAccent, uAccentAmt * clamp(rings.y * 3.2, 0.0, 1.0));
	col += ringColor * rings.x * 0.52;

	// impact flash at the ripple center
	float flashR = length(p - uRippleCenter);
	col += mix(CREAM, uAccent, uAccentAmt * 0.85) * uDropMisc.y
	     * exp(-flashR / (16.0 * uScale + 6.0)) * 0.5;

	// chart band (over rings, under machine)
	col = chartLayer(p + par * 0.8, col);

	// machine + pen texture (masked), with float bob + escher shimmer
	float bob = uToggles.x * 3.0 * uScale * sin(t * 0.45);
	vec2 mp = p - vec2(uMachineRect.x, uMachineRect.y + bob) - par * 6.0;
	vec2 muv = mp / vec2(uMachineRect.z, uMachineRect.w);
	if (uToggles.y > 0.5) {
		// slow perspective wobble, pinned at the nib tip
		vec2 rel = muv - vec2(0.5, 1.0);
		float pin = clamp(length((muv - vec2(0.5, 0.985)) * vec2(1.0, 3.0)) * 2.2, 0.0, 1.0);
		float wob = sin(6.2832 * t / 8.7) * 0.006;
		float wob2 = sin(6.2832 * t / 12.9 + 1.7) * 0.004;
		muv.x += rel.y * wob * pin;
		muv.y += rel.x * rel.x * wob2 * pin;
	}
	if (muv.x > 0.0 && muv.x < 1.0 && muv.y > 0.0 && muv.y < 1.0) {
		vec2 tuv = muv;
		// heat refraction on the lower pen region
		tuv += refr * 0.4 / vec2(uMachineRect.z, uMachineRect.w);
		vec4 m = texture(uMachineTex, tuv); // premultiplied
		// stochastic dither into the procedural field at the crop edges.
		// bottom edge deliberately excluded: the nib silhouette is already
		// alpha-masked (masked-machine.ts), matching the canvas featherMachine
		float edge = min(min(mp.x, uMachineRect.z - mp.x), mp.y)
		           / (70.0 * max(uScale, 0.6));
		float blend = clamp(edge, 0.0, 1.0);
		float keep = step(hash2(floor(p * uDpr)), blend);
		m *= keep;
		col = col * (1.0 - m.a) + m.rgb;
	}

	// ink drop at the (bobbed) nib tip
	if (uDropMisc.x > 0.001) {
		vec2 dp = p - (uNib + vec2(0.0, bob) - par * 6.0 + vec2(0.0, uDrop.x * uScale));
		vec2 dscaled = dp / (vec2(uDrop.z, uDrop.w) * max(uDrop.y * uScale, 0.3));
		float dd = length(dscaled);
		// teardrop: circle + upward cusp
		float cusp = (1.0 - smoothstep(0.0, 0.5, abs(dscaled.x)))
		           * (1.0 - smoothstep(-1.6, 0.0, dscaled.y));
		float body = 1.0 - smoothstep(0.82, 1.0, dd);
		float drop = clamp(body + cusp * 0.6, 0.0, 1.0) * uDropMisc.x;
		vec3 dropColor = mix(vec3(0.06), uAccent * 0.85, uAccentAmt * 0.85);
		// dark bead with a bright specular rim
		col = mix(col, dropColor, drop);
		float rim = (1.0 - smoothstep(0.0, 0.25, abs(dd - 0.7))) * uDropMisc.x;
		col += mix(CREAM, uAccent, uAccentAmt) * rim * 0.35;
		// glow halo when accented
		col += uAccent * uAccentAmt * exp(-dd * 2.2) * 0.18 * uDropMisc.x;
	}

	// engraved text from the atlas (premultiplied)
	if (p.x > uTitleRect.x && p.x < uTitleRect.x + uTitleRect.z &&
	    p.y > uTitleRect.y && p.y < uTitleRect.y + uTitleRect.w) {
		vec2 tuv = (p - uTitleRect.xy) / uTitleRect.zw;
		vec4 tx = texture(uTextTex, vec2(tuv.x, tuv.y * uTextSplit));
		col = col * (1.0 - tx.a) + tx.rgb;
	}
	if (p.x > uCaptionRect.x && p.x < uCaptionRect.x + uCaptionRect.z &&
	    p.y > uCaptionRect.y && p.y < uCaptionRect.y + uCaptionRect.w) {
		vec2 cuv = (p - uCaptionRect.xy) / uCaptionRect.zw;
		vec4 tx = texture(uTextTex, vec2(cuv.x, uTextSplit + cuv.y * (1.0 - uTextSplit)));
		col = col * (1.0 - tx.a) + tx.rgb;
	}

	// paper breathing
	col *= 1.0 + 0.015 * sin(t * 0.31);

	// vignette
	vec2 vc = p / uRes - 0.5;
	col *= 1.0 - dot(vc, vc) * 0.42;

	// film grain at 24 fps cadence, luminance-weighted toward midtones
	float l = dot(col, vec3(0.299, 0.587, 0.114));
	float gAmp = 0.05 * (0.3 + smoothstep(0.0, 0.25, l) * (1.0 - smoothstep(0.6, 1.0, l)));
	float g = hash2(floor(gl_FragCoord.xy) + vec2(floor(t * 24.0) * 17.0, 3.0));
	col += (g - 0.5) * gAmp;

	outColor = vec4(col, 1.0);
}
`;
