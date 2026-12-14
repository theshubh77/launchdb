import type { Metadata } from "next";
import { sharedOpenGraphImages, sharedTwitterImages } from "../utils/og";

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
    images: sharedOpenGraphImages,
  },
  twitter: {
    card: "summary_large_image",
    title: "Changelog - LaunchDB",
    description:
      "Explore the complete LaunchDB product journey: every new feature, UI improvement, and fix translated from GitHub commits into a clear timeline.",
    images: sharedTwitterImages,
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
