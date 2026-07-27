import type { NextConfig } from "next";

const nextConfig: NextConfig = {
	experimental: {
		useTypeScriptCli: true,
	},
	typescript: {
		ignoreBuildErrors: true,
	},
};

export default nextConfig;

import("@opennextjs/cloudflare").then((m) => m.initOpenNextCloudflareForDev());
