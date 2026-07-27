import { GLSL_NOISE } from "~/lib/scene/prng";

export const VERTEX_SRC = `#version 300 es
in vec2 aPos;
void main() {
	gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// The light-overlays approach: the FULL engraving (plate-full.webp) drawn as
// one static texture inside the column, animated only by light — crest rings
// brightening the baked ripples, a playhead sweeping the baked chart, a
// breathing pool glow, the falling drop read as light. Nothing procedural
// replaces the artwork; the dark field outside the plate is extended
// procedurally and dither-blended so the crop edge never reads as a rectangle.
// All coords in CSS px, origin top-left, y down (matches SceneLayout).
export const FRAGMENT_SRC = `#version 300 es
precision highp float;

uniform vec2 uRes;          // css px
uniform float uDpr;
uniform float uTime;
uniform vec2 uPointer;      // normalized -1..1 (y up), zero when inactive
uniform vec3 uAccent;
uniform float uAccentAmt;

uniform sampler2D uPlateTex;
uniform sampler2D uTextTex;
uniform sampler2D uDataTex;

uniform vec4 uPlateRect;    // css x, y, w, h — the plate artwork inside the column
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
const vec3 LUMA = vec3(0.299, 0.587, 0.114);

float ellipseR(vec2 d) {
	return length(vec2(d.x, d.y / uSquash));
}

// Engraved background strokes: anisotropic value noise thresholded to sparse
// horizontal-ish cream ticks, in source-px frequency so density matches the
// plate at any viewport size (same field as the flagship).
float fieldStrokes(vec2 q) {
	float n = vnoise2(vec2(q.x * 0.055 + q.y * 0.012, q.y * 0.42));
	float n2 = uToggles.w > 0.5 ? 0.5 : vnoise2(vec2(q.x * 0.021, q.y * 0.13) + 7.3);
	return smoothstep(0.82, 0.90, n) * (0.35 + 0.65 * n2);
}

void main() {
	vec2 p = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
	float t = uTime;
	float lowQ = uToggles.w;

	// layered depth: plate moves +-4px with the pointer, the background
	// strokes counter-drift +-1.5px; float bobs the whole plate +-2px.
	vec2 par = uPointer * uToggles.z;
	float bob = uToggles.x * 2.0 * uScale * sin(t * 0.45);
	vec2 off = par * 4.0 + vec2(0.0, bob);
	vec2 rc = uRippleCenter + off;   // baked features track the plate
	vec2 nibp = uNib + off;

	// procedural dark field beyond the plate
	vec2 q = (p - uRippleCenter + par * 1.5) / uScale;
	vec3 col = FIELD;
	col += vec3(0.012) * vnoise2(q * 0.008 + t * 0.02);
	col += CREAM * fieldStrokes(q) * 0.16;

	// the engraving itself — one static texture, escher shimmer pinned at
	// the nib tip so the tip never wanders
	vec2 pp = p - uPlateRect.xy - off;
	vec2 uv = pp / uPlateRect.zw;
	if (uToggles.y > 0.5) {
		vec2 nibUv = (uNib - uPlateRect.xy) / uPlateRect.zw;
		vec2 rel = uv - nibUv;
		float pin = clamp(length(rel * vec2(1.0, 2.5)) * 2.2, 0.0, 1.0);
		float wob = sin(6.2832 * t / 8.7) * 0.005;
		float wob2 = sin(6.2832 * t / 12.9 + 1.7) * 0.005;
		uv.x += rel.y * wob * pin;
		uv.y += rel.x * rel.x * wob2 * pin;
	}
	if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
		vec3 plate = texture(uPlateTex, uv).rgb;
		// stochastic dither into the procedural field near the crop edges —
		// per-pixel pick, so no gradient seam survives the grain
		float edge = min(min(pp.x, uPlateRect.z - pp.x),
		                 min(pp.y, uPlateRect.w - pp.y))
		           / (70.0 * max(uScale, 0.6));
		float keep = step(hash2(floor(p * uDpr)), clamp(edge, 0.0, 1.0));
		col = mix(col, plate, keep);
	}

	// --- living light over the baked artwork, nothing drawn on top ---

	// ellipse-normalized radius over the baked ripple field
	float r = ellipseR(p - rc) / uMaxRadius;
	// feathered ripple-zone mask: inside the outer ring, fading in from the
	// zone top so the machine above never brightens
	float yn = (p.y - (rc.y - uMaxRadius * uSquash)) / max(uMaxRadius * uSquash, 1.0);
	float zone = smoothstep(1.25, 1.0, r) * smoothstep(0.0, 0.45, yn);
	// narrow corridor over the pen shaft above the tip — kept out of tinted light
	float penCorr = smoothstep(80.0, 55.0, abs(p.x - nibp.x) / uScale)
	              * smoothstep(6.0, -14.0, (p.y - nibp.y) / uScale);

	// crest rings: brightness gain traveling outward over the baked ripples
	float gain = uCrests.y * exp(-pow((r - uCrests.x) * 14.0, 2.0))
	           + uCrests.w * exp(-pow((r - uCrests.z) * 14.0, 2.0));
	vec3 accentN = uAccent / max(dot(uAccent, LUMA), 1e-3); // luma-preserving tint
	vec3 gainCol = mix(vec3(1.0), accentN, uAccentAmt);
	col *= vec3(1.0) + gainCol * (0.55 * gain * zone * (1.0 - 0.8 * penCorr));

	// breathing glow on the bright strokes + pulsing pool at the impact point
	float luma = dot(col, LUMA);
	col *= 1.0 + 0.03 * sin(t * 0.31) * smoothstep(0.12, 0.55, luma);
	col += CREAM * exp(-r * 3.0) * 0.02 * (1.0 + 0.4 * sin(t * 0.45));

	// chart shimmer: traveling playhead brightening baked bright pixels
	float chTop = uChartRect.x + off.y;
	float chBottom = uChartRect.y + off.y;
	float inChart = smoothstep(chTop - 6.0, chTop + 10.0, p.y)
	              * smoothstep(chBottom + 6.0, chBottom - 10.0, p.y);
	if (inChart > 0.001) {
		float key = smoothstep(0.22, 0.65, dot(col, LUMA));
		float headX = fract(t * 0.045) * uRes.x;
		float head = exp(-pow((p.x - headX) / 40.0, 2.0));
		col += mix(CREAM, uAccent, uAccentAmt) * key * 0.35 * head * inChart;
		if (lowQ < 0.5) {
			// baked waveform flicker keyed to the live signal — very subtle
			vec4 data = texture(uDataTex, vec2(p.x / uRes.x, 0.5));
			col *= 1.0 + 0.12 * (data.r - 0.7) * key * inChart;
		}
	}

	// impact flash at the ripple center (dimmer than the flagship)
	float flashR = length(p - rc);
	col += mix(CREAM, uAccent, uAccentAmt * 0.85) * (uDropMisc.y * 0.8)
	     * exp(-flashR / (16.0 * uScale + 6.0)) * 0.5;

	// ink drop at the nib tip — reads as caught light
	if (uDropMisc.x > 0.001) {
		float dropA = uDropMisc.x * 0.8;
		vec2 dp = p - (nibp + vec2(0.0, uDrop.x * uScale));
		vec2 ds = dp / (vec2(uDrop.z, uDrop.w) * max(uDrop.y * uScale, 0.3));
		float dd = length(ds);
		// teardrop: circle + upward cusp
		float cusp = smoothstep(0.5, 0.0, abs(ds.x)) * smoothstep(0.0, -1.6, ds.y);
		float body = smoothstep(1.0, 0.82, dd);
		float drop = clamp(body + cusp * 0.6, 0.0, 1.0) * dropA;
		vec3 dropColor = mix(vec3(0.06), uAccent * 0.85, uAccentAmt * 0.85);
		col = mix(col, dropColor, drop);
		float rim = smoothstep(0.25, 0.0, abs(dd - 0.7)) * dropA;
		col += mix(CREAM, uAccent, uAccentAmt) * rim * 0.35;
		col += uAccent * uAccentAmt * exp(-dd * 2.2) * 0.18 * dropA;
	}

	// regional luminance-key accent: ripple ellipse plus chart band only;
	// machine, pen and text stay mono
	if (uAccentAmt > 0.001) {
		float lum = dot(col, LUMA);
		float mask = max(zone * (1.0 - penCorr), inChart);
		col = mix(col, lum * accentN, uAccentAmt * mask * smoothstep(0.06, 0.5, lum));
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
	float l = dot(col, LUMA);
	float gAmp = 0.05 * (0.3 + smoothstep(0.0, 0.25, l) * smoothstep(1.0, 0.6, l));
	float g = hash2(floor(gl_FragCoord.xy) + vec2(floor(t * 24.0) * 17.0, 3.0));
	col += (g - 0.5) * gAmp;

	outColor = vec4(col, 1.0);
}
`;
