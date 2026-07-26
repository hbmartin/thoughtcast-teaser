import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
	AdditiveBlending,
	CatmullRomCurve3,
	Color,
	type Group,
	type Mesh,
	ShaderMaterial,
	TubeGeometry,
	Vector3,
} from "three";

import { COLORS, FROZEN_T, pulse } from "./palette";

const RIBBON_COUNT = 16;

const VERTEX = /* glsl */ `
uniform float uTime;
uniform float uSeed;
varying vec2 vUv;

void main() {
	vUv = uv;
	vec3 p = position;
	// Writhe: big excursions far from the prism, settling as the signal
	// converges; a second higher frequency adds fine nervous detail
	float amp = 0.15 * (1.0 - uv.x) * smoothstep(0.0, 0.12, uv.x);
	p.y += (sin(uv.x * 21.0 + uTime * 1.7 + uSeed * 11.0)
		+ 0.5 * sin(uv.x * 47.0 - uTime * 2.3 + uSeed * 5.0)) * amp;
	p.z += (cos(uv.x * 17.0 + uTime * 1.3 + uSeed * 7.0)
		+ 0.5 * cos(uv.x * 39.0 + uTime * 2.1 + uSeed * 3.0)) * amp;
	gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
uniform float uPulse;
uniform float uSeed;
uniform float uGain;
varying vec2 vUv;

void main() {
	float x = vUv.x;
	float glow = 0.3;
	// Energy pulses racing toward the prism
	float p1 = fract(uTime * 0.13 + uSeed);
	float p2 = fract(uTime * 0.21 + uSeed * 2.7 + 0.5);
	glow += 1.5 * exp(-pow((x - p1) * 12.0, 2.0));
	glow += 1.1 * exp(-pow((x - p2) * 16.0, 2.0));
	glow *= smoothstep(0.0, 0.06, x);
	glow *= 0.85 + 0.5 * x;
	vec3 col = uColor * glow * uGain * (1.15 + uPulse * 0.75);
	gl_FragColor = vec4(col, 1.0);
}
`;

function mulberry32(seed: number) {
	let a = seed;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export default function InputRibbons({ frozen }: { frozen: boolean }) {
	const groupRef = useRef<Group>(null);

	const ribbons = useMemo(() => {
		const rand = mulberry32(1337);
		return Array.from({ length: RIBBON_COUNT }, (_, i) => {
			const seed = rand();
			// Control points: scattered wide at x=-9.5, converging onto the
			// prism's left face — chaos -> order encoded in the geometry itself.
			const points: Vector3[] = [];
			const steps = 8;
			const yEnd = 1.4 + rand() * 0.35;
			const zEnd = (rand() - 0.5) * 0.3;
			for (let s = 0; s < steps; s++) {
				const f = s / (steps - 1);
				const x = -9.5 + f * 8.9;
				const spread = 1.9 * (1 - f) ** 1.4;
				points.push(
					new Vector3(
						x,
						1.55 + (rand() - 0.5) * 2 * spread * 0.9 + (yEnd - 1.55) * f,
						(rand() - 0.5) * 2 * spread * 0.8 + zEnd * f,
					),
				);
			}
			const curve = new CatmullRomCurve3(points);
			const makeMaterial = (gain: number) =>
				new ShaderMaterial({
					vertexShader: VERTEX,
					fragmentShader: FRAGMENT,
					uniforms: {
						uColor: {
							value: new Color(COLORS.ribbons[i % COLORS.ribbons.length]),
						},
						uTime: { value: 0 },
						uPulse: { value: 0 },
						uSeed: { value: seed },
						uGain: { value: gain },
					},
					transparent: true,
					blending: AdditiveBlending,
					depthWrite: false,
				});
			// Bright core plus a wide faint halo tube around the same curve
			return {
				core: new TubeGeometry(curve, 160, 0.018, 5, false),
				halo: new TubeGeometry(curve, 120, 0.06, 5, false),
				coreMaterial: makeMaterial(1),
				haloMaterial: makeMaterial(0.14),
			};
		});
	}, []);

	useEffect(() => {
		return () => {
			for (const r of ribbons) {
				r.core.dispose();
				r.halo.dispose();
				r.coreMaterial.dispose();
				r.haloMaterial.dispose();
			}
		};
	}, [ribbons]);

	useFrame((state) => {
		const t = frozen ? FROZEN_T : state.clock.elapsedTime;
		const p = pulse(t);
		for (const r of ribbons) {
			for (const m of [r.coreMaterial, r.haloMaterial]) {
				m.uniforms.uTime.value = t;
				m.uniforms.uPulse.value = p;
			}
		}
	});

	return (
		<group ref={groupRef}>
			{ribbons.map((r, i) => (
				<group key={i}>
					<mesh
						geometry={r.core}
						material={r.coreMaterial}
						frustumCulled={false}
					/>
					<mesh
						geometry={r.halo}
						material={r.haloMaterial}
						frustumCulled={false}
					/>
				</group>
			))}
		</group>
	);
}
