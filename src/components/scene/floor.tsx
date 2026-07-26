import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { AdditiveBlending, Color, ShaderMaterial } from "three";

import { COLORS, FROZEN_T, pulse } from "./palette";

const VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
	vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
	gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uPulse;
uniform vec3 uGold;
uniform vec3 uCyan;
varying vec3 vWorld;

void main() {
	float r = length(vWorld.xz);
	vec3 col = vec3(0.0);
	// Staggered rings emanating from beneath the pedestal, each with a
	// finer trailing echo like a sound wavefront
	for (int i = 0; i < 4; i++) {
		float phase = fract(uTime * 0.12 + float(i) * 0.25);
		float radius = phase * 7.0;
		float ring = exp(-pow((r - radius) * 6.0, 2.0)) * (1.0 - phase);
		float echo = exp(-pow((r - radius + 0.4) * 10.0, 2.0)) * (1.0 - phase) * 0.35;
		col += mix(uGold, uCyan, phase * 0.8) * (ring + echo) * 1.1;
	}
	col *= 0.55 + 0.45 * uPulse;
	// Warm glow pool under the prism — fakes reflected light from the core
	col += uGold * exp(-r * r * 0.55) * (0.45 + uPulse * 0.5);
	gl_FragColor = vec4(col * 0.9, 1.0);
}
`;

export default function Floor({ frozen }: { frozen: boolean }) {
	const material = useMemo(
		() =>
			new ShaderMaterial({
				vertexShader: VERTEX,
				fragmentShader: FRAGMENT,
				uniforms: {
					uTime: { value: 0 },
					uPulse: { value: 0 },
					uGold: { value: new Color(COLORS.rippleGold) },
					uCyan: { value: new Color(COLORS.rippleCyan) },
				},
				transparent: true,
				blending: AdditiveBlending,
				depthWrite: false,
			}),
		[],
	);

	useEffect(() => {
		return () => material.dispose();
	}, [material]);

	useFrame((state) => {
		const t = frozen ? FROZEN_T : state.clock.elapsedTime;
		material.uniforms.uTime.value = t;
		material.uniforms.uPulse.value = pulse(t);
	});

	return (
		<>
			{/* Dark metallic slab that catches the environment light */}
			<mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]}>
				<planeGeometry args={[60, 60]} />
				<meshStandardMaterial
					color="#0c0f13"
					roughness={0.5}
					metalness={0.3}
					envMapIntensity={0.25}
				/>
			</mesh>
			{/* Ripple rings, additively layered just above the slab */}
			<mesh rotation-x={-Math.PI / 2} position={[0, 0.02, 0]} material={material}>
				<circleGeometry args={[14, 64]} />
			</mesh>
		</>
	);
}
