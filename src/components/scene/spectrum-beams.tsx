import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import {
	AdditiveBlending,
	Color,
	DoubleSide,
	PlaneGeometry,
	ShaderMaterial,
} from "three";

import { COLORS, FROZEN_T, pulse } from "./palette";

const LENGTH = 8.5;
const HEIGHT = 0.55;

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
	vUv = uv;
	gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
uniform float uPulse;
uniform float uOffset;
varying vec2 vUv;

void main() {
	float x = vUv.x;
	// Traveling EKG wavelet deforming an otherwise flat neon line, with a
	// smaller trailing echo and a faint constant micro-oscillation
	float p = fract(uTime * 0.22 + uOffset);
	float wave = sin((x - p) * 60.0) * exp(-pow((x - p) * 10.0, 2.0)) * 0.13;
	wave += sin((x - p) * 95.0) * exp(-pow((x - p + 0.09) * 14.0, 2.0)) * 0.05;
	wave += sin(x * 160.0 - uTime * 5.0) * 0.006;
	float d = abs(vUv.y - 0.5 - wave);
	float core = smoothstep(0.04, 0.0, d) * 1.7;
	float halo = exp(-d * d * 90.0) * 0.5;
	// White-hot packet head riding the wavelet
	float head = exp(-pow((x - p) * 30.0, 2.0)) * exp(-pow(d * 18.0, 2.0)) * 1.6;
	float fade = smoothstep(0.0, 0.06, x) * (1.0 - smoothstep(0.72, 1.0, x));
	vec3 col = (uColor * (core * (1.0 + uPulse * 0.8) + halo)
		+ mix(uColor, vec3(1.0), 0.6) * head) * fade * 1.6;
	gl_FragColor = vec4(col, 1.0);
}
`;

export default function SpectrumBeams({ frozen }: { frozen: boolean }) {
	const beams = useMemo(() => {
		const geometry = new PlaneGeometry(LENGTH, HEIGHT, 1, 1);
		return {
			geometry,
			items: COLORS.spectrum.map((hex, i) => {
				const material = new ShaderMaterial({
					vertexShader: VERTEX,
					fragmentShader: FRAGMENT,
					uniforms: {
						uColor: { value: new Color(hex) },
						uTime: { value: 0 },
						uPulse: { value: 0 },
						uOffset: { value: i / COLORS.spectrum.length },
					},
					transparent: true,
					blending: AdditiveBlending,
					depthWrite: false,
					side: DoubleSide,
				});
				// Fan out from the prism's right face: top beams tilt up
				const rank = 3 - i;
				return {
					material,
					y: 1.63 + rank * 0.09,
					angle: rank * 0.05,
					z: -0.15 + i * 0.05,
				};
			}),
		};
	}, []);

	useEffect(() => {
		return () => {
			beams.geometry.dispose();
			for (const b of beams.items) b.material.dispose();
		};
	}, [beams]);

	useFrame((state) => {
		const t = frozen ? FROZEN_T : state.clock.elapsedTime;
		const p = pulse(t);
		for (const b of beams.items) {
			b.material.uniforms.uTime.value = t;
			b.material.uniforms.uPulse.value = p;
		}
	});

	return (
		<>
			{beams.items.map((b, i) => (
				<group key={i} position={[0.55, b.y, b.z]} rotation={[0, 0, b.angle]}>
					<mesh
						geometry={beams.geometry}
						material={b.material}
						position={[LENGTH / 2, 0, 0]}
						frustumCulled={false}
					/>
				</group>
			))}
		</>
	);
}
