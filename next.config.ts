import type { NextConfig } from "next";

const nextConfig: NextConfig = {
	typescript: {
		ignoreBuildErrors: true,
	},
	async redirects() {
		return [
			{
				// Flagship variant during evaluation; revisit once a winner is picked.
				source: "/",
				destination: "/v/hybrid-webgl",
				permanent: false,
			},
		];
	},
};

export default nextConfig;

import('@opennextjs/cloudflare').then(m => m.initOpenNextCloudflareForDev());
