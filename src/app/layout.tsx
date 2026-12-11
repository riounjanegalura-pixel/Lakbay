import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Figtree, IBM_Plex_Mono } from "next/font/google";
import { QrWatcher } from "@/components/bookings/qr-watcher";
import { DemoControls } from "@/components/demo";
import { DemoClock } from "@/components/demo/demo-clock";
import { SHELL_BOOT_SCRIPT } from "@/components/shell/shell-boot";
import { SyncNotices } from "@/components/shell/sync-notices";
import "./globals.css";

const display = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
});

const sans = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
});

const mono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://lakbay-tau.vercel.app"),
  title: { default: "Lakbay", template: "%s · Lakbay" },
  description:
    "Find, compare, book and track group trips in the Philippines. Pay through Lakbay and keep the receipt trail in one place.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#f9f5ed",
  colorScheme: "light",
};

const CONTRACT = `<!--
THESIS: Lakbay reads like the printed itinerary an organizer hands to joiners: each trip is a ticket stub, each booking a ledger. It refuses the photo-grid travel marketplace.
OWN-WORLD: warm paper, harbor-blue ink, jeepney orange only for the next step; perforated ticket stubs, mono figures for money and dates, Bricolage destinations.
STORY: a joiner finds a trip, sees the price per seat and the slots left, requests, and always knows the next step and who it waits on.
FIRST VIEWPORT: phone: destination search above upcoming ticket stubs, bottom tabs; booking detail leads with two status chips and one next-action card.
FORM: brief-pinned "printed itinerary" world; seed 6c7245d5 rolled, brief wins.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
-->`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the boot script sets data-auth / data-rail on <html> before React hydrates.
    <html lang="en-PH" className={`${display.variable} ${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <body>
        {/* Before first paint: signed-out top bar vs signed-in rail, and the rail's width (shell-boot.ts). */}
        <script dangerouslySetInnerHTML={{ __html: SHELL_BOOT_SCRIPT }} />
        <div hidden dangerouslySetInnerHTML={{ __html: CONTRACT }} />
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <DemoControls />
        <DemoClock />
        <SyncNotices />
        <QrWatcher />
        {children}
      </body>
    </html>
  );
}
