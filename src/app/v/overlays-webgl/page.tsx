import type { Metadata } from "next";
import VariantScene from "~/components/variant-scene";

export const metadata: Metadata = {
	title: "Overlays · WebGL",
	robots: { index: false },
};

export default function Page() {
	return <VariantScene variant="overlays-webgl" />;
}
