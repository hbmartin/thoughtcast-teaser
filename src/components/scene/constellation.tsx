import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import {
	AdditiveBlending,
	BufferAttribute,
	BufferGeometry,
	Color,
	ShaderMaterial,
	Vector3,
} from "three";

import { COLORS, FROZEN_T, pulse } from "./palette";

const POINT_VERTEX = /* glsl */ `
attribute float aPhase;
attribute float aSize;
uniform float uTime;
varying float vTwinkle;

void main() {
	vec3 p = position;
	p.y += sin(uTime * 0.2 + aPhase * 6.2831) * 0.15;
	vec4 mv = modelViewMatrix * vec4(p, 1.0);
	gl_PointSize = aSize * (110.0 / -mv.z);
	vTwinkle = 0.55 + 0.45 * sin(uTime * 0.9 + aPhase * 6.2831);
	gl_Position = projectionMatrix * mv;
}
`;

const POINT_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uPulse;
varying float vTwinkle;

void main() {
	float d = length(gl_PointCoord - 0.5);
	float a = smoothstep(0.5, 0.05, d);
	gl_FragColor = vec4(uColor * vTwinkle * (0.9 + uPulse * 0.5) * a, 1.0);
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

function makePointCloud(
	positions: Float32Array,
	sizes: Float32Array,
	phases: Float32Array,
	colorHex: string,
) {
	const geometry = new BufferGeometry();
	geometry.setAttribute("position", new BufferAttribute(positions, 3));
	geometry.setAttribute("aSize", new BufferAttribute(sizes, 1));
	geometry.setAttribute("aPhase", new BufferAttribute(phases, 1));
	const material = new ShaderMaterial({
		vertexShader: POINT_VERTEX,
		fragmentShader: POINT_FRAGMENT,
		uniforms: {
			uColor: { value: new Color(colorHex) },
			uTime: { value: 0 },
			uPulse: { value: 0 },
		},
		transparent: true,
		blending: AdditiveBlending,
		depthWrite: false,
	});
	return { geometry, material };
}

export default function Constellation({
	frozen,
	lowQuality,
}: {
	frozen: boolean;
	lowQuality: boolean;
}) {
	const { nodes, stars, lines, packets } = useMemo(() => {
		const rand = mulberry32(4242);
		const nodeCount = lowQuality ? 50 : 80;
		const starCount = lowQuality ? 400 : 800;

		// Constellation nodes on a mid-distance shell behind the prism
		const nodePos = new Float32Array(nodeCount * 3);
		const nodeSize = new Float32Array(nodeCount);
		const nodePhase = new Float32Array(nodeCount);
		const nodeVecs: Vector3[] = [];
		for (let i = 0; i < nodeCount; i++) {
			const v = new Vector3(
				(rand() - 0.5) * 28,
				0.2 + rand() * 9,
				-6 - rand() * 8,
			);
			nodeVecs.push(v);
			nodePos.set([v.x, v.y, v.z], i * 3);
			nodeSize[i] = 1 + rand() * 1.3;
			nodePhase[i] = rand();
		}

		// Connect near neighbours into a network
		const linePositions: number[] = [];
		let segments = 0;
		for (let i = 0; i < nodeCount && segments < 120; i++) {
			for (let j = i + 1; j < nodeCount && segments < 120; j++) {
				if (nodeVecs[i].distanceTo(nodeVecs[j]) < 3.4) {
					linePositions.push(
						nodeVecs[i].x,
						nodeVecs[i].y,
						nodeVecs[i].z,
						nodeVecs[j].x,
						nodeVecs[j].y,
						nodeVecs[j].z,
					);
					segments++;
				}
			}
		}
		const lineGeometry = new BufferGeometry();
		lineGeometry.setAttribute(
			"position",
			new BufferAttribute(new Float32Array(linePositions), 3),
		);

		// Distant starfield
		const starPos = new Float32Array(starCount * 3);
		const starSize = new Float32Array(starCount);
		const starPhase = new Float32Array(starCount);
		for (let i = 0; i < starCount; i++) {
			starPos.set(
				[(rand() - 0.5) * 70, -2 + rand() * 30, -16 - rand() * 14],
				i * 3,
			);
			starSize[i] = 0.4 + rand() * 0.6;
			starPhase[i] = rand();
		}

		// Data packets: bright motes that travel along the connection lines
		const packetCount = Math.min(lowQuality ? 14 : 26, segments);
		const packetSegs: number[][] = [];
		const packetSpeed: number[] = [];
		const packetOffset: number[] = [];
		for (let i = 0; i < packetCount; i++) {
			const s = Math.floor(rand() * segments);
			packetSegs.push(linePositions.slice(s * 6, s * 6 + 6));
			packetSpeed.push(0.05 + rand() * 0.12);
			packetOffset.push(rand());
		}
		const packetGeometry = new BufferGeometry();
		packetGeometry.setAttribute(
			"position",
			new BufferAttribute(new Float32Array(packetCount * 3), 3),
		);

		return {
			nodes: makePointCloud(nodePos, nodeSize, nodePhase, COLORS.node),
			stars: makePointCloud(starPos, starSize, starPhase, COLORS.star),
			lines: lineGeometry,
			packets: {
				geometry: packetGeometry,
				segs: packetSegs,
				speed: packetSpeed,
				offset: packetOffset,
			},
		};
	}, [lowQuality]);

	useEffect(() => {
		return () => {
			nodes.geometry.dispose();
			nodes.material.dispose();
			stars.geometry.dispose();
			stars.material.dispose();
			lines.dispose();
			packets.geometry.dispose();
		};
	}, [nodes, stars, lines, packets]);

	useFrame((state) => {
		const t = frozen ? FROZEN_T : state.clock.elapsedTime;
		const p = pulse(t);
		for (const cloud of [nodes, stars]) {
			cloud.material.uniforms.uTime.value = t;
			cloud.material.uniforms.uPulse.value = p;
		}
		const attr = packets.geometry.getAttribute("position") as BufferAttribute;
		for (let i = 0; i < packets.segs.length; i++) {
			const [ax, ay, az, bx, by, bz] = packets.segs[i];
			const f = (t * packets.speed[i] + packets.offset[i]) % 1;
			attr.setXYZ(i, ax + (bx - ax) * f, ay + (by - ay) * f, az + (bz - az) * f);
		}
		attr.needsUpdate = true;
	});

	return (
		<>
			<points geometry={nodes.geometry} material={nodes.material} />
			<points geometry={stars.geometry} material={stars.material} />
			<lineSegments geometry={lines}>
				<lineBasicMaterial
					color="#8fa8c0"
					transparent
					opacity={0.12}
					depthWrite={false}
				/>
			</lineSegments>
			<points geometry={packets.geometry}>
				<pointsMaterial
					color="#bfe4ff"
					size={0.07}
					sizeAttenuation
					transparent
					opacity={0.9}
					blending={AdditiveBlending}
					depthWrite={false}
				/>
			</points>
		</>
	);
}
