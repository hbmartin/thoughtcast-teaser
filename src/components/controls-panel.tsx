"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
	getSettings,
	setSettings,
	subscribeSettings,
} from "~/lib/scene/settings";
import type { Settings, VariantId } from "~/lib/scene/types";
import { VARIANTS, variantById } from "~/lib/scene/variants";

const ACCENT_LABELS = ["Mono", "Gold", "Teal"] as const;

function ToggleRow({
	label,
	value,
	onToggle,
}: {
	label: string;
	value: boolean;
	onToggle: () => void;
}) {
	return (
		<button
			type="button"
			onClick={onToggle}
			className="flex w-full items-center justify-between gap-6 py-1 text-left tracking-[0.18em] uppercase text-[11px] text-[#d6d0c2]/80 hover:text-[#d6d0c2]"
		>
			<span>{label}</span>
			<span aria-hidden className="text-[13px]">
				{value ? "◉" : "○"}
			</span>
		</button>
	);
}

export default function ControlsPanel({ variant }: { variant: VariantId }) {
	const [open, setOpen] = useState(false);
	const [settings, setLocal] = useState<Settings | null>(null);
	const [hidden, setHidden] = useState(false);

	// Settings touch localStorage — read only after mount so SSR markup
	// (the bare glyph) never mismatches. ?ui=0 hides the panel (OG captures).
	useEffect(() => {
		if (new URLSearchParams(window.location.search).get("ui") === "0") {
			setHidden(true);
		}
		setLocal(getSettings());
		return subscribeSettings(setLocal);
	}, []);

	if (hidden) return null;

	const meta = variantById(variant);
	const idx = VARIANTS.findIndex((v) => v.id === variant);
	const prev = VARIANTS[(idx + VARIANTS.length - 1) % VARIANTS.length];
	const next = VARIANTS[(idx + 1) % VARIANTS.length];

	return (
		<div
			className="fixed right-4 bottom-4 z-10 select-none"
			style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
		>
			{open && settings && (
				<div className="mb-2 w-56 border border-[#d6d0c2]/25 bg-[#0a0a0a]/90 px-4 py-3 shadow-[0_0_30px_rgba(0,0,0,0.6)] backdrop-blur-sm">
					<p className="mb-1 border-b border-[#d6d0c2]/20 pb-1 text-center text-[12px] tracking-[0.25em] uppercase text-[#d6d0c2]">
						{meta.title}
					</p>
					<ToggleRow
						label="Float"
						value={settings.float}
						onToggle={() => setSettings({ float: !settings.float })}
					/>
					<ToggleRow
						label="Shimmer"
						value={settings.shimmer}
						onToggle={() => setSettings({ shimmer: !settings.shimmer })}
					/>
					{meta.hasMovingParts && (
						<ToggleRow
							label="Moving parts"
							value={settings.parts}
							onToggle={() => setSettings({ parts: !settings.parts })}
						/>
					)}
					<ToggleRow
						label="Parallax"
						value={settings.parallax}
						onToggle={() => setSettings({ parallax: !settings.parallax })}
					/>
					<button
						type="button"
						onClick={() =>
							setSettings({
								accent: ((settings.accent + 1) % 3) as Settings["accent"],
							})
						}
						className="flex w-full items-center justify-between gap-6 py-1 text-left tracking-[0.18em] uppercase text-[11px] text-[#d6d0c2]/80 hover:text-[#d6d0c2]"
					>
						<span>Accent</span>
						<span className="text-[11px]">
							{ACCENT_LABELS[settings.accent]} ▸
						</span>
					</button>
					<div className="mt-2 flex items-center justify-between border-t border-[#d6d0c2]/20 pt-2 text-[11px] tracking-[0.18em] uppercase">
						<Link
							href={prev.path}
							className="text-[#d6d0c2]/70 hover:text-[#d6d0c2]"
							title={prev.title}
						>
							◂
						</Link>
						<Link href="/v" className="text-[#d6d0c2]/70 hover:text-[#d6d0c2]">
							Index
						</Link>
						<Link
							href={next.path}
							className="text-[#d6d0c2]/70 hover:text-[#d6d0c2]"
							title={next.title}
						>
							▸
						</Link>
					</div>
				</div>
			)}
			<button
				type="button"
				aria-label="Scene controls"
				aria-expanded={open}
				onClick={() => setOpen((o) => !o)}
				className="ml-auto flex h-9 w-9 items-center justify-center rounded-full border border-[#d6d0c2]/25 bg-[#0a0a0a]/80 text-[15px] text-[#d6d0c2]/80 backdrop-blur-sm hover:text-[#d6d0c2]"
			>
				✒
			</button>
		</div>
	);
}
