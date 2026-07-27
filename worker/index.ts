import { routeMetadata } from "../src/lib/route-metadata.mjs";

interface AssetBinding {
	fetch(request: Request): Promise<Response>;
}

interface Env {
	ASSETS: AssetBinding;
}

interface HtmlElement {
	setAttribute(name: string, value: string): void;
	setInnerContent(content: string): void;
}

interface ElementHandler {
	element(element: HtmlElement): void;
}

interface Rewriter {
	on(selector: string, handler: ElementHandler): Rewriter;
	transform(response: Response): Response;
}

declare const HTMLRewriter: {
	new (): Rewriter;
};

function contentHandler(content: string): ElementHandler {
	return {
		element(element) {
			element.setAttribute("content", content);
		},
	};
}

function rewriteMetadata(request: Request, response: Response): Response {
	const metadata = routeMetadata(new URL(request.url).pathname);
	const rewritten = new HTMLRewriter()
		.on("title", {
			element(element) {
				element.setInnerContent(metadata.title);
			},
		})
		.on('meta[name="description"]', contentHandler(metadata.description))
		.on('meta[name="robots"]', contentHandler(metadata.robots))
		.on('link[rel="canonical"]', {
			element(element) {
				element.setAttribute("href", metadata.canonicalUrl);
			},
		})
		.on('meta[property="og:title"]', contentHandler(metadata.title))
		.on('meta[property="og:description"]', contentHandler(metadata.description))
		.on('meta[property="og:url"]', contentHandler(metadata.canonicalUrl))
		.on('meta[name="twitter:title"]', contentHandler(metadata.title))
		.on(
			'meta[name="twitter:description"]',
			contentHandler(metadata.description),
		)
		.transform(response);

	const headers = new Headers(rewritten.headers);
	headers.set("X-Robots-Tag", metadata.robots);
	headers.delete("Content-Length");
	// the asset's validators no longer describe the rewritten body; keeping
	// them would let browsers revalidate to a 304 against stale metadata
	headers.delete("ETag");
	headers.delete("Last-Modified");
	return new Response(rewritten.body, {
		headers,
		status: metadata.status,
		statusText: metadata.status === 404 ? "Not Found" : rewritten.statusText,
	});
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const response = await env.ASSETS.fetch(request);
		const contentType = response.headers.get("Content-Type") ?? "";
		// only rewrite full responses: transforming a bodyless 304/206 would
		// re-wrap it as a blank 200/404
		return response.status === 200 && contentType.includes("text/html")
			? rewriteMetadata(request, response)
			: response;
	},
};
