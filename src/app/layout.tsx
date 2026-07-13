import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
	title: "ThoughtCast",
	description: "Thoughts, transmitted. ThoughtCast is coming.",
	openGraph: {
		title: "ThoughtCast",
		description: "Thoughts, transmitted. ThoughtCast is coming.",
		siteName: "ThoughtCast",
		images: [
			{
				url: "/thoughtcast-scene.jpg",
				width: 2048,
				height: 1117,
				alt: "ThoughtCast",
			},
		],
	},
	twitter: {
		card: "summary_large_image",
		images: ["/thoughtcast-scene.jpg"],
	},
};

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html lang="en" className="h-full">
			<body className="h-full antialiased">{children}</body>
		</html>
	);
}
