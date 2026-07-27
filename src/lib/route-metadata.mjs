import { VARIANT_DATA } from "./scene/variants-data.mjs";

export const HOME_DESCRIPTION =
	"Thoughts, transmitted. ThoughtCast is coming October 2026.";

const SITE_ORIGIN = "https://thoughtcast.fm";
const VARIANTS_DESCRIPTION =
	"Explore the rendering approaches behind the ThoughtCast teaser.";
const NOT_FOUND_DESCRIPTION =
	"The requested ThoughtCast signal could not be found.";

/**
 * @typedef {object} RouteMetadata
 * @property {string} title
 * @property {string} description
 * @property {"index, follow" | "noindex, nofollow"} robots
 * @property {string} canonicalUrl
 * @property {200 | 404} status
 */

export function normalizePathname(pathname) {
	if (pathname === "/") return pathname;
	return pathname.replace(/\/+$/, "");
}

/** @returns {RouteMetadata} */
export function routeMetadata(rawPathname) {
	const pathname = normalizePathname(rawPathname);
	if (pathname === "/") {
		return {
			title: "ThoughtCast",
			description: HOME_DESCRIPTION,
			robots: "index, follow",
			canonicalUrl: `${SITE_ORIGIN}/`,
			status: 200,
		};
	}
	if (pathname === "/v") {
		return {
			title: "Variants · ThoughtCast",
			description: VARIANTS_DESCRIPTION,
			robots: "noindex, nofollow",
			canonicalUrl: `${SITE_ORIGIN}/v`,
			status: 200,
		};
	}

	const variant = VARIANT_DATA.find((candidate) => candidate.path === pathname);
	if (variant) {
		return {
			title: `${variant.title} · ThoughtCast`,
			description: variant.blurb,
			robots: "noindex, nofollow",
			canonicalUrl: `${SITE_ORIGIN}${variant.path}`,
			status: 200,
		};
	}

	return {
		title: "Not Found · ThoughtCast",
		description: NOT_FOUND_DESCRIPTION,
		robots: "noindex, nofollow",
		canonicalUrl: `${SITE_ORIGIN}${pathname || "/"}`,
		status: 404,
	};
}
