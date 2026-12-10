import type { Metadata, Viewport } from "next";
import { Google_Sans, Google_Sans_Code } from "next/font/google";
import "../globals.css";

const display = Google_Sans({ subsets: ["latin"], variable: "--font-google-sans" });
const mono = Google_Sans_Code({ subsets: ["latin"], variable: "--font-google-sans-code" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:4317"),
  title: {
    default: "Clearance: the release desk for Jira teams",
    template: "%s · Clearance",
  },
  description:
    "Clearance reads the work, decisions, incidents and sign-offs on a Jira fix version, stamps it Clear, Hold or No-go, and fails the deploy step until it is clear.",
  openGraph: { type: "website", siteName: "Clearance" },
};

export const viewport: Viewport = { themeColor: "#0a0d14" };

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-mode="dark" className={`${display.variable} ${mono.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
