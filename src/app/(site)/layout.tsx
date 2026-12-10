import type { Metadata, Viewport } from "next";
import { Google_Sans, Google_Sans_Code } from "next/font/google";
import Script from "next/script";

const display = Google_Sans({ subsets: ["latin"], variable: "--font-google-sans" });
const mono = Google_Sans_Code({ subsets: ["latin"], variable: "--font-google-sans-code" });

const PALETTE = `:root {
  --p-bg: #0a0d14; --p-surface: #131824; --p-ink: #e9edf3; --p-muted: #8891a1;
  --p-accent: #5ab9fc; --p-accent-ink: #0a0d14; --p-action: #5ab9fc; --p-action-ink: #0a0d14;
  --p-inv-bg: #e9edf3; --p-inv-surface: #d7dbe1; --p-inv-ink: #0a0d14; --p-inv-muted: #54575f;
  --p-inv-accent: #0a0d14; --p-inv-accent-ink: #e9edf3; --p-inv-action: #0a0d14; --p-inv-action-ink: #e9edf3;
  --font-display: var(--font-google-sans), system-ui, sans-serif; --font-text: var(--font-google-sans), system-ui, sans-serif;
  --font-mono: var(--font-google-sans-code), ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  --display-weight: 400; --display-tracking: -0.035em; --display-tracking-xl: -0.042em; --ly-scale: 0.98;
}`;

const ENTER = "document.documentElement.classList.add('m-enter');setTimeout(()=>document.documentElement.classList.add('m-enter-done'),700)";
const MOMENTS = "document.documentElement.classList.add('mo-js');setTimeout(()=>document.documentElement.classList.add('mo-safe'),2500)";

const KIT_CSS = [
  "/assets/system.css",
  "/assets/ui/cards.css",
  "/assets/motion/motion.css",
  "/assets/backgrounds/backgrounds.css",
  "/assets/layout/layout.css",
  "/assets/icons/icon.css",
];

const UI_CSS = [
  "/assets/ui/base.css",
  "/assets/ui/window/fragment.css",
  "/assets/ui/checklist/fragment.css",
  "/assets/ui/pipeline-board/fragment.css",
  "/assets/ui/code/fragment.css",
  "/assets/ui/notify/fragment.css",
  "/assets/ui/chat/fragment.css",
  "/assets/diagrams/diagram.css",
  "/site.css",
];

const KIT_JS = ["/assets/system.js", "/assets/motion/motion.js", "/assets/layout/layout.js", "/assets/diagrams/mount.js"];

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:4317"),
  title: {
    default: "Clearance: the release desk for Jira teams",
    template: "%s · Clearance",
  },
  description:
    "Clearance reads the work, decisions, incidents and sign-offs on a Jira fix version, stamps it Clear, Hold or No-go, and fails the deploy step until it is clear.",
  openGraph: { type: "website", siteName: "Clearance" },
  twitter: { card: "summary_large_image" },
  other: { "site-kind": "software", "page-type": "software" },
};

export const viewport: Viewport = { themeColor: "#0a0d14" };

export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${mono.variable}`}
      data-type="software"
      data-radius="sharp"
      data-ground="sand"
      data-buttons="arrow"
      data-motion=""
      suppressHydrationWarning
    >
      <head>
        {KIT_CSS.map((href) => (
          <link key={href} rel="stylesheet" href={href} />
        ))}
        <style dangerouslySetInnerHTML={{ __html: PALETTE }} />
        {UI_CSS.map((href) => (
          <link key={href} rel="stylesheet" href={href} />
        ))}
        <script dangerouslySetInnerHTML={{ __html: ENTER }} />
        {/* eslint-disable-next-line @next/next/no-sync-scripts -- it must run before first paint, or a dark page flashes the light grain */}
        <script src="/assets/backgrounds/backgrounds.js" />
        <script dangerouslySetInnerHTML={{ __html: MOMENTS }} />
        <link rel="modulepreload" href="/assets/moments/moments.js" />
        <link rel="modulepreload" href="/assets/moments/lib.js" />
      </head>
      <body suppressHydrationWarning>
        {children}
        {KIT_JS.map((src) => (
          <Script key={src} src={src} type="module" />
        ))}
      </body>
    </html>
  );
}
