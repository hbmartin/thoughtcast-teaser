import {
	Bloom,
	EffectComposer,
	Noise,
	Vignette,
} from "@react-three/postprocessing";
import { BlendFunction } from "postprocessing";

// NOTE: never pass refs (or any non-serializable prop) to the effect
// components — @react-three/postprocessing JSON.stringify's effect props
// internally and React 19 forwards ref as a regular prop, which crashes on
// circular scene-graph references. The scene's heartbeat still reaches bloom
// because every emissive shader modulates its HDR output with uPulse, and
// bloom scales with luminance.
export default function Effects() {
	return (
		<EffectComposer multisampling={0}>
			<Bloom
				mipmapBlur
				luminanceThreshold={0.7}
				luminanceSmoothing={0.3}
				intensity={0.9}
				radius={0.7}
			/>
			<Vignette offset={0.2} darkness={0.75} />
			<Noise opacity={0.04} blendFunction={BlendFunction.SOFT_LIGHT} />
		</EffectComposer>
	);
}
