import type { VariantId } from "./types";
import { VARIANT_DATA } from "./variants-data.mjs";

export interface VariantMeta {
	id: VariantId;
	title: string;
	tech: "WebGL" | "Canvas 2D";
	approach: string;
	blurb: string;
	path: string;
	hasMovingParts: boolean;
	isWebgl: boolean;
}

export const VARIANTS: VariantMeta[] = VARIANT_DATA;

export function variantById(id: VariantId): VariantMeta {
	const v = VARIANTS.find((v) => v.id === id);
	if (!v) throw new Error(`unknown variant ${id}`);
	return v;
}
