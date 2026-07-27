import {
	assetDecodeMeasureName,
	assetTimingName,
	markSceneOnce,
	measureSceneOnce,
} from "./performance";

export function loadImage(
	url: string,
	signal?: AbortSignal,
	timeoutMs = 10_000,
): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const img = new Image();
		const onAbort = () => {
			clearTimeout(timer);
			img.src = "";
			reject(new DOMException("aborted", "AbortError"));
		};
		// a stalled request never fires load or error — cap the wait
		const timer = setTimeout(() => {
			signal?.removeEventListener("abort", onAbort);
			img.src = "";
			reject(new Error(`timed out loading ${url}`));
		}, timeoutMs);
		signal?.addEventListener("abort", onAbort, { once: true });
		img.onload = () => {
			clearTimeout(timer);
			signal?.removeEventListener("abort", onAbort);
			const responseMark = assetTimingName(url, "response");
			const decodedMark = assetTimingName(url, "decoded");
			markSceneOnce(responseMark, { url });
			img
				.decode()
				.catch(() => undefined)
				.then(() => {
					markSceneOnce(decodedMark, { url });
					measureSceneOnce(
						assetDecodeMeasureName(url),
						responseMark,
						decodedMark,
					);
					resolve(img);
				});
		};
		img.onerror = () => {
			clearTimeout(timer);
			signal?.removeEventListener("abort", onAbort);
			reject(new Error(`failed to load ${url}`));
		};
		img.src = url;
	});
}
