import { MeshTransmissionMaterial, RoundedBox, Sparkles } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
	AdditiveBlending,
	Color,
	CylinderGeometry,
	DataTexture,
	EdgesGeometry,
	type Group,
	RepeatWrapping,
	ShaderMaterial,
} from "three";

import { COLORS, FROZEN_T, pulse } from "./palette";

// Pedestal: the crystal sits on a brushed-metal slab, base of the scene
export const PEDESTAL_TOP = 0.26;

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

function facetedPyramid(rTop: number, rBottom: number, height: number) {
	const cylinder = new CylinderGeometry(rTop, rBottom, height, 4, 1);
	const faceted = cylinder.toNonIndexed();
	faceted.computeVertexNormals();
	cylinder.dispose();
	return faceted;
}

const CAUSTIC_VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
	vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
	gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Light focused through the crystal onto the pedestal — interference
// pattern with per-channel offsets for dispersion fringing.
const CAUSTIC_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uPulse;
uniform vec3 uGold;
varying vec3 vWorld;

float caustic(vec2 p, float t) {
	float a1 = sin(p.x * 3.0 + t * 0.9) + sin(p.y * 3.4 - t * 0.7);
	float a2 = sin((p.x + p.y) * 2.3 + t * 1.15) + sin((p.x - p.y) * 2.7 - t * 0.85);
	return pow(max(0.0, 1.0 - abs(a1 + a2) * 0.32), 3.0);
}

void main() {
	vec2 p = vWorld.xz * 2.4;
	float r = caustic(p + vec2(0.04, 0.0), uTime);
	float g = caustic(p, uTime);
	float b = caustic(p - vec2(0.04, 0.0), uTime);
	float mask = smoothstep(1.55, 0.45, length(vWorld.xz));
	vec3 col = vec3(r, g, b) * mix(uGold, vec3(1.0), 0.35);
	col *= mask * (0.55 + 0.5 * uPulse);
	gl_FragColor = vec4(col, 1.0);
}
`;

export default function Prism({
	frozen,
	lowQuality,
}: {
	frozen: boolean;
	lowQuality: boolean;
}) {
	const crystalRef = useRef<Group>(null);

	const geometry = useMemo(() => facetedPyramid(0.06, 1.55, 2.6), []);
	const innerGeometry = useMemo(() => facetedPyramid(0.03, 0.78, 1.5), []);
	const edges = useMemo(() => new EdgesGeometry(geometry, 15), [geometry]);

	// Micro-variation in surface roughness so the glass doesn't read as
	// mathematically perfect — real polished crystal never is.
	const roughnessMap = useMemo(() => {
		const size = 128;
		const rand = mulberry32(77);
		const data = new Uint8Array(size * size * 4);
		for (let i = 0; i < size * size; i++) {
			const v = 165 + Math.floor(rand() * 70);
			data[i * 4] = v;
			data[i * 4 + 1] = v;
			data[i * 4 + 2] = v;
			data[i * 4 + 3] = 255;
		}
		const tex = new DataTexture(data, size, size);
		tex.wrapS = RepeatWrapping;
		tex.wrapT = RepeatWrapping;
		tex.needsUpdate = true;
		return tex;
	}, []);

	const causticMaterial = useMemo(
		() =>
			new ShaderMaterial({
				vertexShader: CAUSTIC_VERTEX,
				fragmentShader: CAUSTIC_FRAGMENT,
				uniforms: {
					uTime: { value: 0 },
					uPulse: { value: 0 },
					uGold: { value: new Color(COLORS.rippleGold) },
				},
				transparent: true,
				blending: AdditiveBlending,
				depthWrite: false,
			}),
		[],
	);

	useEffect(() => {
		return () => {
			geometry.dispose();
			innerGeometry.dispose();
			edges.dispose();
			roughnessMap.dispose();
			causticMaterial.dispose();
		};
	}, [geometry, innerGeometry, edges, roughnessMap, causticMaterial]);

	useFrame((state) => {
		const t = frozen ? FROZEN_T : state.clock.elapsedTime;
		if (crystalRef.current) {
			// Slow sway keeps the facets shifting the refraction
			crystalRef.current.rotation.y = Math.PI / 4 + Math.sin(t * 0.12) * 0.09;
		}
		causticMaterial.uniforms.uTime.value = t;
		causticMaterial.uniforms.uPulse.value = pulse(t);
	});

	return (
		<group>
			{/* Crystal (outer shell + nested inner pyramid, one solid piece) */}
			<group ref={crystalRef} position={[0, PEDESTAL_TOP + 1.301, 0]}>
				{/* backside would render the transmission buffer over itself and
				    black out the crystal — single-sided looks right and is cheaper */}
				<mesh geometry={geometry}>
					<MeshTransmissionMaterial
						transmission={1}
						ior={1.52}
						thickness={1.6}
						roughness={0.08}
						roughnessMap={roughnessMap}
						chromaticAberration={0.24}
						anisotropicBlur={0.06}
						distortion={0.1}
						distortionScale={0.5}
						temporalDistortion={frozen ? 0 : 0.1}
						backside={false}
						attenuationColor="#dcecff"
						attenuationDistance={3}
						clearcoat={1}
						clearcoatRoughness={0.08}
						iridescence={0.12}
						iridescenceIOR={1.3}
						envMapIntensity={1.5}
						resolution={lowQuality ? 512 : 1024}
						samples={lowQuality ? 2 : 8}
					/>
				</mesh>
				{/* Inner cut — only ever seen refracted through the outer shell */}
				<mesh
					geometry={innerGeometry}
					position={[0, -0.5, 0]}
					rotation={[0, 0.35, 0]}
				>
					<meshPhysicalMaterial
						color="#cfe4ff"
						transparent
						opacity={0.3}
						roughness={0.03}
						metalness={0}
						clearcoat={1}
						clearcoatRoughness={0.06}
						envMapIntensity={2.5}
						depthWrite={false}
					/>
				</mesh>
				<lineSegments geometry={edges}>
					<lineBasicMaterial color="#cfe9ff" transparent opacity={0.22} />
				</lineSegments>
			</group>

			{/* Sparkling motes drifting inside the crystal volume */}
			<Sparkles
				count={lowQuality ? 16 : 32}
				position={[0, PEDESTAL_TOP + 1.2, 0]}
				scale={[1.2, 1.9, 1.2]}
				size={2}
				speed={frozen ? 0 : 0.25}
				opacity={0.5}
				color="#ffd9a0"
			/>
			<Sparkles
				count={lowQuality ? 10 : 20}
				position={[0, PEDESTAL_TOP + 1.4, 0]}
				scale={[1, 1.6, 1]}
				size={1.4}
				speed={frozen ? 0 : 0.35}
				opacity={0.45}
				color="#7ae0ff"
			/>

			{/* Pedestal: brushed-metal slab with a dark matte inset top */}
			<RoundedBox
				args={[3.7, PEDESTAL_TOP, 3.7]}
				radius={0.1}
				smoothness={4}
				position={[0, PEDESTAL_TOP / 2, 0]}
			>
				<meshStandardMaterial
					color="#343a41"
					metalness={0.9}
					roughness={0.28}
					envMapIntensity={1.3}
				/>
			</RoundedBox>
			<mesh rotation-x={-Math.PI / 2} position={[0, PEDESTAL_TOP + 0.002, 0]}>
				<planeGeometry args={[3.3, 3.3]} />
				<meshStandardMaterial
					color="#0a0c0f"
					metalness={0.15}
					roughness={0.85}
				/>
			</mesh>
			<mesh
				rotation-x={-Math.PI / 2}
				position={[0, PEDESTAL_TOP + 0.004, 0]}
				material={causticMaterial}
			>
				<circleGeometry args={[1.6, 48]} />
			</mesh>
		</group>
	);
}
