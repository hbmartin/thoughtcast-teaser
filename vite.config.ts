import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [react()],
	preview: {
		host: process.env.HOST ?? "127.0.0.1",
		port: Number(process.env.PORT) || 4173,
		strictPort: true,
	},
	resolve: {
		alias: {
			"~": fileURLToPath(new URL("./src", import.meta.url)),
		},
	},
});
