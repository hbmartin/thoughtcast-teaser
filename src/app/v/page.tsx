import type { Metadata } from "next";
import Link from "next/link";
import { VARIANTS } from "~/lib/scene/variants";

export const metadata: Metadata = {
	title: "Variants",
	robots: { index: false },
};

export default function VariantIndex() {
	return (
		<main
			className="min-h-dvh bg-[#0a0a0a] px-6 py-16 text-[#d6d0c2]"
			style={{ fontFamily: '"Cormorant Garamond", Georgia, serif' }}
		>
			<div className="mx-auto max-w-xl">
				<h1 className="text-center text-3xl tracking-[0.2em] uppercase">
					ThoughtCast
				</h1>
				<p className="mt-1 mb-10 text-center text-sm tracking-[0.3em] uppercase text-[#d6d0c2]/60">
					Rendering variants
				</p>
				<ul className="space-y-6">
					{VARIANTS.map((v) => (
						<li key={v.id}>
							<Link
								href={v.path}
								className="block border border-[#d6d0c2]/20 px-5 py-4 transition-colors hover:border-[#d6d0c2]/50"
							>
								<span className="flex items-baseline justify-between">
									<span className="text-xl">{v.title}</span>
									<span className="text-xs tracking-[0.25em] uppercase text-[#d6d0c2]/50">
										{v.approach}
									</span>
								</span>
								<span className="mt-1 block text-sm leading-snug text-[#d6d0c2]/70">
									{v.blurb}
								</span>
							</Link>
						</li>
					))}
				</ul>
			</div>
		</main>
	);
}
