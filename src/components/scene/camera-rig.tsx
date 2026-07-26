import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import { Vector3 } from "three";

const BASE = new Vector3(0, 1.6, 8);

export default function CameraRig({ frozen }: { frozen: boolean }) {
	const target = useMemo(() => new Vector3(0, 1.1, 0), []);

	useFrame((state) => {
		const camera = state.camera;
		if (frozen) {
			camera.position.copy(BASE);
			camera.lookAt(target);
			return;
		}
		const t = state.clock.elapsedTime;
		// Idle drift + damped pointer parallax
		const tx = BASE.x + Math.sin(t * 0.11) * 0.05 + state.pointer.x * 0.45;
		const ty = BASE.y + Math.cos(t * 0.09) * 0.05 + state.pointer.y * 0.3;
		camera.position.x += (tx - camera.position.x) * 0.06;
		camera.position.y += (ty - camera.position.y) * 0.06;
		camera.lookAt(target);
	});

	return null;
}
