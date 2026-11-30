import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Changelog - LaunchDB",
  description:
    "Explore the complete LaunchDB product journey: every new feature, UI improvement, and fix translated from GitHub commits into a clear timeline.",
  alternates: {
    canonical: "/changelog",
  },
  openGraph: {
    title: "Changelog - LaunchDB",
    description:
      "Explore the complete LaunchDB product journey: every new feature, UI improvement, and fix translated from GitHub commits into a clear timeline.",
    url: "https://launchdb.vercel.app/changelog",
    siteName: "LaunchDB",
    locale: "en_US",
    type: "website",
    images: [
      {
        url: "/og-image.jpg",
        width: 1200,
        height: 630,
        alt: "LaunchDB Changelog Timeline",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Changelog - LaunchDB",
    description:
      "Explore the complete LaunchDB product journey: every new feature, UI improvement, and fix translated from GitHub commits into a clear timeline.",
    images: ["/og-image.jpg"],
    creator: "@theshubh77",
    site: "@theshubh77",
  },
};

export default function ChangelogLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
