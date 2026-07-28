import VariantScene from "~/components/variant-scene";
import { normalizePathname, routeMetadata } from "~/lib/route-metadata.mjs";
import type { VariantId } from "~/lib/scene/types";
import { VARIANTS } from "~/lib/scene/variants";

const HOME_VARIANT: VariantId = "hybrid-canvas";

function routeVariant(pathname: string): VariantId | null {
	return VARIANTS.find((variant) => variant.path === pathname)?.id ?? null;
}

function setMetaContent(selector: string, content: string): void {
	const element = document.querySelector<HTMLMetaElement>(selector);
	if (element) element.content = content;
}

function setLinkHref(selector: string, href: string): void {
	const element = document.querySelector<HTMLLinkElement>(selector);
	if (element) element.href = href;
}

export function setRouteMetadata(rawPathname: string): void {
	const metadata = routeMetadata(rawPathname);
	document.title = metadata.title;
	setMetaContent('meta[name="description"]', metadata.description);
	setMetaContent('meta[name="robots"]', metadata.robots);
	setLinkHref('link[rel="canonical"]', metadata.canonicalUrl);
	setMetaContent('meta[property="og:title"]', metadata.title);
	setMetaContent('meta[property="og:description"]', metadata.description);
	setMetaContent('meta[property="og:url"]', metadata.canonicalUrl);
	setMetaContent('meta[name="twitter:title"]', metadata.title);
	setMetaContent('meta[name="twitter:description"]', metadata.description);
}

function VariantIndex() {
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
					{VARIANTS.map((variant) => (
						<li key={variant.id}>
							<a
								href={variant.path}
								className="block border border-[#d6d0c2]/20 px-5 py-4 transition-colors hover:border-[#d6d0c2]/50"
							>
								<span className="flex items-baseline justify-between">
									<span className="text-xl">{variant.title}</span>
									<span className="text-xs tracking-[0.25em] uppercase text-[#d6d0c2]/50">
										{variant.approach}
									</span>
								</span>
								<span className="mt-1 block text-sm leading-snug text-[#d6d0c2]/70">
									{variant.blurb}
								</span>
							</a>
						</li>
					))}
				</ul>
			</div>
		</main>
	);
}

function NotFound() {
	return (
		<main className="grid min-h-dvh place-items-center bg-[#0a0a0a] px-6 text-center text-[#d6d0c2]">
			<div>
				<p className="text-xs tracking-[0.3em] uppercase text-[#d6d0c2]/50">
					404
				</p>
				<h1 className="mt-2 text-3xl">Signal not found</h1>
				<a
					href="/"
					className="mt-8 inline-block border border-[#d6d0c2]/30 px-5 py-2 text-sm tracking-[0.2em] uppercase hover:border-[#d6d0c2]/60"
				>
					Return home
				</a>
			</div>
		</main>
	);
}

export function App() {
	const pathname = normalizePathname(window.location.pathname);
	if (pathname === "/") return <VariantScene variant={HOME_VARIANT} />;
	if (pathname === "/v") return <VariantIndex />;
	const variant = routeVariant(pathname);
	return variant ? <VariantScene variant={variant} /> : <NotFound />;
}
