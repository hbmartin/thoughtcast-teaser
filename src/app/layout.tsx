import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
	metadataBase: new URL("https://thoughtcast.fm"),
	title: {
		default: "ThoughtCast",
		template: "%s · ThoughtCast",
	},
	description: "Thoughts, transmitted. ThoughtCast is coming October 2026.",
	openGraph: {
		title: "ThoughtCast",
		description: "Thoughts, transmitted. ThoughtCast is coming October 2026.",
		siteName: "ThoughtCast",
		images: [
			{
				url: "/og.png",
				width: 1200,
				height: 630,
				alt: "ThoughtCast — an impossible machine narrowing into a fountain-pen nib, rippling dark water below.",
			},
		],
	},
	twitter: {
		card: "summary_large_image",
		images: ["/og.png"],
	},
};

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html lang="en" className="h-full">
			<head>
				<link
					rel="preload"
					href="/fonts/cormorant-garamond-latin-500-normal.woff2"
					as="font"
					type="font/woff2"
					crossOrigin="anonymous"
				/>
			</head>
			<body className="h-full antialiased">{children}</body>
		</html>
	);
}
