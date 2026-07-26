import { Center, Text3D } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useRef, useState } from "react";
import type { Group } from "three";

import { FROZEN_T } from "./palette";

// JetBrains Mono ExtraBold (SIL OFL), subset to the glyphs used on this page
const FONT = "/fonts/jetbrains-mono-extrabold.typeface.json";
const FOV_RAD = (42 * Math.PI) / 180;
const CAM_Y = 1.6;
const CAM_Z = 8;
const TARGET_Y = 1.1;

// Visible rect (width/height/center-y) of the plane at world z,
// as seen from the camera's base position.
function planeRect(z: number, aspect: number) {
	const dist = CAM_Z - z;
	const h = 2 * dist * Math.tan(FOV_RAD / 2);
	return {
		w: h * aspect,
		h,
		cy: CAM_Y - (CAM_Y - TARGET_Y) * (dist / CAM_Z),
	};
}

function clamp(v: number, min: number, max: number) {
	return Math.min(max, Math.max(min, v));
}

function TextMaterial() {
	// Ceramic-tech: near-white with a hard clearcoat so bevels catch sharp
	// glints while the faces stay clean and legible
	return (
		<meshPhysicalMaterial
			color="#eef2f7"
			metalness={0.4}
			roughness={0.32}
			clearcoat={1}
			clearcoatRoughness={0.18}
			envMapIntensity={1.9}
		/>
	);
}

// Text3D that measures itself via Center's onCentered and scales down
// so it never clips the viewport, whatever the font metrics are.
function FittedText({
	text,
	size,
	maxWidth,
	letterSpacing,
}: {
	text: string;
	size: number;
	maxWidth: number;
	letterSpacing: number;
}) {
	const [fit, setFit] = useState(1);

	return (
		<group scale={fit}>
			<Center
				key={`${text}-${size.toFixed(3)}`}
				onCentered={({ width }) => {
					setFit(width > 0 ? Math.min(1, maxWidth / width) : 1);
				}}
			>
				<Text3D
					font={FONT}
					size={size}
					height={size * 0.1}
					bevelEnabled
					bevelSize={size * 0.012}
					bevelThickness={size * 0.022}
					curveSegments={10}
					letterSpacing={size * letterSpacing}
				>
					{text}
					<TextMaterial />
				</Text3D>
			</Center>
		</group>
	);
}

export default function HeroText({ frozen }: { frozen: boolean }) {
	const titleRef = useRef<Group>(null);
	const dateRef = useRef<Group>(null);
	const size = useThree((s) => s.size);
	const aspect = size.width / size.height;

	// "ThoughtCast" floats near the prism plane at the top of the viewport
	const titleZ = 0.4;
	const title = planeRect(titleZ, aspect);
	const titleSize = clamp(title.w / 14, 0.2, 0.68);
	const titleY = title.cy + title.h / 2 - clamp(title.h * 0.16, 0.7, 1.15);

	// "September 2026" sits closer to the camera so it clears the floor plane
	const dateZ = 5.5;
	const date = planeRect(dateZ, aspect);
	const dateSize = clamp(date.w * 0.085, 0.07, 0.2);
	const dateY = date.cy - date.h / 2 + clamp(date.h * 0.17, 0.28, 0.42);

	useFrame((state) => {
		const t = frozen ? FROZEN_T : state.clock.elapsedTime;
		if (titleRef.current) {
			titleRef.current.position.y = titleY + Math.sin(t * 0.6) * 0.03;
		}
		if (dateRef.current) {
			dateRef.current.position.y = dateY + Math.sin(t * 0.6 + 1.7) * 0.012;
		}
	});

	return (
		<>
			<group ref={titleRef} position={[0, titleY, titleZ]}>
				<FittedText
					text="ThoughtCast"
					size={titleSize}
					maxWidth={title.w * 0.84}
					letterSpacing={0.1}
				/>
			</group>
			<group ref={dateRef} position={[0, dateY, dateZ]}>
				<FittedText
					text="September 2026"
					size={dateSize}
					maxWidth={date.w * 0.72}
					letterSpacing={0.16}
				/>
			</group>
		</>
	);
}
