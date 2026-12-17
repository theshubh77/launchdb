import type { Metadata } from "next";
import { sharedOpenGraphImages, sharedTwitterImages } from "../utils/og";

export const metadata: Metadata = {
  title: "Privacy Policy - LaunchDB",
  description:
    "How LaunchDB handles analytics (PostHog, Google Analytics, Vercel Analytics & Speed Insights), Cloudflare Turnstile, public directory submissions, and browser storage.",
  alternates: {
    canonical: "/privacy",
  },
  openGraph: {
    title: "Privacy Policy - LaunchDB",
    description:
      "How LaunchDB handles analytics (PostHog, Google Analytics, Vercel Analytics & Speed Insights), Cloudflare Turnstile, public directory submissions, and browser storage.",
    url: "https://launchdb.vercel.app/privacy",
    siteName: "LaunchDB",
    locale: "en_US",
    type: "website",
    images: sharedOpenGraphImages,
  },
  twitter: {
    card: "summary_large_image",
    title: "Privacy Policy - LaunchDB",
    description:
      "How LaunchDB handles analytics (PostHog, Google Analytics, Vercel Analytics & Speed Insights), Cloudflare Turnstile, public directory submissions, and browser storage.",
    images: sharedTwitterImages,
    creator: "@theshubh77",
    site: "@theshubh77",
  },
};

export default function PrivacyLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
