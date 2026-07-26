import { MeshTransmissionMaterial } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { CylinderGeometry, EdgesGeometry, type Group } from "three";

import { FROZEN_T } from "./palette";

export default function Prism({
	frozen,
	lowQuality,
}: {
	frozen: boolean;
	lowQuality: boolean;
}) {
	const groupRef = useRef<Group>(null);

	// Truncated 4-sided pyramid; non-indexed so every facet gets a hard normal
	// and the crystal reads as cut glass instead of a smooth blob.
	const geometry = useMemo(() => {
		const cylinder = new CylinderGeometry(0.06, 1.55, 2.6, 4, 1);
		const faceted = cylinder.toNonIndexed();
		faceted.computeVertexNormals();
		cylinder.dispose();
		return faceted;
	}, []);

	const edges = useMemo(() => new EdgesGeometry(geometry, 15), [geometry]);

	useEffect(() => {
		return () => {
			geometry.dispose();
			edges.dispose();
		};
	}, [geometry, edges]);

	useFrame((state) => {
		const t = frozen ? FROZEN_T : state.clock.elapsedTime;
		if (groupRef.current) {
			// Slow sway rather than a spin — keeps the facets shifting the refraction
			groupRef.current.rotation.y = Math.PI / 4 + Math.sin(t * 0.15) * 0.12;
		}
	});

	return (
		<group ref={groupRef} position={[0, 1.31, 0]}>
			{/* backside would render the transmission buffer over itself and
			    black out the crystal — single-sided looks right and is cheaper */}
			<mesh geometry={geometry}>
				<MeshTransmissionMaterial
					transmission={1}
					ior={1.5}
					thickness={1.4}
					roughness={0.08}
					chromaticAberration={0.25}
					anisotropicBlur={0.08}
					distortion={0.08}
					distortionScale={0.4}
					temporalDistortion={frozen ? 0 : 0.05}
					backside={false}
					attenuationColor="#cfe9ff"
					attenuationDistance={2.5}
					clearcoat={1}
					clearcoatRoughness={0.1}
					envMapIntensity={1.1}
					resolution={lowQuality ? 512 : 1024}
					samples={lowQuality ? 2 : 6}
				/>
			</mesh>
			<lineSegments geometry={edges}>
				<lineBasicMaterial color="#cfe9ff" transparent opacity={0.28} />
			</lineSegments>
		</group>
	);
}
