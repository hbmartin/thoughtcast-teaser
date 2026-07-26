import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
	metadataBase: new URL(
		process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
	),
	title: "ThoughtCast",
	description: "Thoughts, transmitted. ThoughtCast is coming.",
	openGraph: {
		title: "ThoughtCast",
		description: "Thoughts, transmitted. ThoughtCast is coming.",
		siteName: "ThoughtCast",
	},
};

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		// suppressHydrationWarning: browser extensions inject attributes on <html>
		<html lang="en" className="h-full" suppressHydrationWarning>
			<body className="h-full antialiased">{children}</body>
		</html>
	);
}
