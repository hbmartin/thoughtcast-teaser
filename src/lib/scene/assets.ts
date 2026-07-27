import {
	assetDecodeMeasureName,
	assetTimingName,
	markSceneOnce,
	measureSceneOnce,
} from "./performance";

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
			signal?.removeEventListener("abort", onAbort);
			reject(new Error(`failed to load ${url}`));
		};
		img.src = url;
	});
}
