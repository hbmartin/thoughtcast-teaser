export function loadImage(
	url: string,
	signal?: AbortSignal,
): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const img = new Image();
		const onAbort = () => {
			img.src = "";
			reject(new DOMException("aborted", "AbortError"));
		};
		signal?.addEventListener("abort", onAbort, { once: true });
		img.onload = () => {
			signal?.removeEventListener("abort", onAbort);
			img
				.decode()
				.then(() => resolve(img))
				.catch(() => resolve(img));
		};
		img.onerror = () => {
			signal?.removeEventListener("abort", onAbort);
			reject(new Error(`failed to load ${url}`));
		};
		img.src = url;
	});
}
