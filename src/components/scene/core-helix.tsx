import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
	AdditiveBlending,
	CatmullRomCurve3,
	Color,
	type Group,
	type PointLight,
	ShaderMaterial,
	TubeGeometry,
	Vector3,
} from "three";

import { COLORS, FROZEN_T, pulse } from "./palette";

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
uniform float uSeed;
varying vec2 vUv;

void main() {
	float x = vUv.x;
	float glow = 0.5;
	// Energy climbing the helix toward the apex
	float p = fract(uTime * 0.25 + uSeed);
	glow += 1.6 * exp(-pow((x - p) * 10.0, 2.0));
	glow *= smoothstep(0.0, 0.05, x) * (1.0 - smoothstep(0.9, 1.0, x));
	vec3 col = uColor * glow * (1.1 + uPulse * 0.9);
	gl_FragColor = vec4(col, 1.0);
}
`;

function helixGeometry(phaseOffset: number) {
	const points: Vector3[] = [];
	const n = 60;
	for (let i = 0; i <= n; i++) {
		const f = i / n;
		const angle = f * Math.PI * 4 + phaseOffset;
		// Taper the spiral to follow the pyramid walls toward the apex
		const radius = 0.42 * (1 - f * 0.6);
		points.push(
			new Vector3(
				Math.cos(angle) * radius,
				0.15 + f * 1.9,
				Math.sin(angle) * radius,
			),
		);
	}
	return new TubeGeometry(new CatmullRomCurve3(points), 120, 0.025, 6, false);
}

export default function CoreHelix({ frozen }: { frozen: boolean }) {
	const groupRef = useRef<Group>(null);
	const lightRef = useRef<PointLight>(null);

	const strands = useMemo(
		() =>
			[COLORS.helixGold, COLORS.helixCyan].map((hex, i) => ({
				geometry: helixGeometry(i * Math.PI),
				material: new ShaderMaterial({
					vertexShader: VERTEX,
					fragmentShader: FRAGMENT,
					uniforms: {
						uColor: { value: new Color(hex) },
						uTime: { value: 0 },
						uPulse: { value: 0 },
						uSeed: { value: i * 0.5 },
					},
					transparent: true,
					blending: AdditiveBlending,
					depthWrite: false,
				}),
			})),
		[],
	);

	useEffect(() => {
		return () => {
			for (const s of strands) {
				s.geometry.dispose();
				s.material.dispose();
			}
		};
	}, [strands]);

	useFrame((state) => {
		const t = frozen ? FROZEN_T : state.clock.elapsedTime;
		const p = pulse(t);
		if (groupRef.current) groupRef.current.rotation.y = t * 0.3;
		if (lightRef.current) lightRef.current.intensity = 0.6 + p * 1.6;
		for (const s of strands) {
			s.material.uniforms.uTime.value = t;
			s.material.uniforms.uPulse.value = p;
		}
	});

	return (
		<group position={[0, 0.3, 0]}>
			<group ref={groupRef}>
				{strands.map((s, i) => (
					<mesh key={i} geometry={s.geometry} material={s.material} />
				))}
			</group>
			{/* The core is the scene's living light source — floor and text feel it */}
			<pointLight
				ref={lightRef}
				position={[0, 1.4, 0]}
				color={COLORS.helixGold}
				distance={7}
				decay={2}
				intensity={1}
			/>
		</group>
	);
}
