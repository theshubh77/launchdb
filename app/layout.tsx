import type { Metadata } from "next";
import { Outfit, Inter } from "next/font/google";
import "./globals.css";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Analytics } from "@vercel/analytics/next";
import Script from "next/script";
import {
  formattedDirectoryCount as formattedCount,
  sharedOpenGraphImages,
  sharedTwitterImages,
} from "./utils/og";
import PostHogProvider from "../components/PostHogProvider";

const outfit = Outfit({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-outfit",
});

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://launchdb.vercel.app"),
  alternates: {
    canonical: "/",
  },
  title: `LaunchDB - ${formattedCount} SaaS Directories & Product Launchpads`,
  description: `Submit your SaaS to the best ${formattedCount} directories, find early adopters, and build high-quality SEO backlinks. Real-time community-driven database of product launchpads.`,
  keywords: ["SaaS directories", "SaaS launch", "product launchpads", "indie hackers", "startup submit", "SEO backlinks", "get early users", "submit startup", "LaunchDB", "Shubham Bhamare", "theshubh77"],
  authors: [
    { name: "Shubham Bhamare", url: "https://linktr.ee/theshubh77" },
    { name: "LaunchDB Community" }
  ],
  creator: "Shubham Bhamare",
  publisher: "Shubham Bhamare",
  verification: {
    google: "HfkcazAHaDFansnXxLY1LSDeiDfJaSeXJZb-8W7hesc",
  },
  openGraph: {
    title: `LaunchDB - ${formattedCount} SaaS Directories & Product Launchpads`,
    description: `Submit your SaaS to the best ${formattedCount} directories, find early adopters, and build high-quality SEO backlinks. Real-time community-driven database of product launchpads.`,
    url: "https://launchdb.vercel.app/",
    siteName: "LaunchDB",
    locale: "en_US",
    type: "website",
    images: sharedOpenGraphImages,
  },
  twitter: {
    card: "summary_large_image",
    title: `LaunchDB - ${formattedCount} SaaS Directories & Product Launchpads`,
    description: `Submit your SaaS to the best ${formattedCount} directories, find early adopters, and build high-quality SEO backlinks. Real-time community-driven database of product launchpads.`,
    images: sharedTwitterImages,
    creator: "@theshubh77",
    site: "@theshubh77",
  },
  icons: {
    icon: [
      { url: "/favicon-64x64.png", sizes: "64x64", type: "image/png" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${outfit.variable} ${inter.variable}`} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var theme = localStorage.getItem('theme');
                  if (theme === 'light') {
                    document.documentElement.setAttribute('data-theme', 'light');
                  } else if (theme === 'dark') {
                    document.documentElement.setAttribute('data-theme', 'dark');
                  } else {
                    var systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
                    document.documentElement.setAttribute('data-theme', systemTheme);
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body>
        <PostHogProvider>
          {children}
          <SpeedInsights />
          <Analytics />
        </PostHogProvider>
        <Script
          src="https://www.googletagmanager.com/gtag/js?id=G-1ZQ1FX3D8Q"
          strategy="afterInteractive"
        />
        <Script id="google-analytics" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());

            gtag('config', 'G-1ZQ1FX3D8Q');
          `}
        </Script>
      </body>
    </html>
  );
}
