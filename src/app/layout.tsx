import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const grotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-grotesk", display: "swap" });

export const metadata: Metadata = {
  title: { default: "FRENZY METHOD — Your Quality. Preserved.", template: "%s · FRENZY METHOD" },
  description:
    "Free forever, unlimited TikTok video quality optimizer. Analyze, optimize and download MP4/MOV videos with real FFmpeg processing. No credits. No subscriptions. No paywalls.",
  applicationName: "FRENZY METHOD",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${grotesk.variable}`}>
      <body className="min-h-dvh bg-ink">{children}</body>
    </html>
  );
}
