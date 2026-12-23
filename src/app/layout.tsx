import type { Metadata } from "next";
import { Cinzel, Hanken_Grotesk, Inter, JetBrains_Mono, Mrs_Saint_Delafield, Plus_Jakarta_Sans, Source_Serif_4 } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { Toaster } from "sonner";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans",
  display: "swap",
});

// The serif the CLIENT-FACING surfaces are set in — the calculator shown on a
// Zoom, the offer page, and the three deliverables. Every one of them already
// named 'Source Serif 4' in its font stack and NONE of them loaded it, so all of
// them have been rendering in the Georgia fallback. Weight 300 is here because
// the deliverable covers set their display line in it; without it the browser
// synthesises a light face and the cover reads thin and uneven.
const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  weight: ["300", "400", "600"],
  variable: "--font-serif",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

// The software's face, on every page: the one the calculator and the demo are
// set in, so what the operator works in and what a client is shown read as one
// product (owner ruling, 2026-12-23). Declared here because dialogs and toasts
// portal to <body>. The dashboard reads it through .lg-app; the offer page a
// client opens reads it too, which is why it is preloaded.
const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-app",
  display: "swap",
});

// The pipeline sheet alone keeps the face it was drawn in (same ruling: every
// page, "not the pipeline itself"). Only PipelineSheet reads it, and preload is
// off, so no other page downloads it.
const hanken = Hanken_Grotesk({
  subsets: ["latin"],
  variable: "--font-sheet",
  display: "swap",
  preload: false,
});

// The handwriting the offer's signature is written in. Only the offer reads it,
// and preload is off, so no other page downloads it.
const signature = Mrs_Saint_Delafield({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-signature",
  display: "swap",
  preload: false,
});

// The carved capitals the offer's welcome, its figures and its headings are set
// in (the look the owner picked, 2026-12-23). Only the offer and its answers
// sheet read it. It is preloaded because it is the first thing a client reads
// on that page, and a late swap from the fallback would show.
const crest = Cinzel({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-crest",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ReclaimedHQ — Build AI Systems Local Businesses Will Pay Monthly For",
  description:
    "Find real local businesses, generate AI-powered Lead & Content systems, send professional proposals, and close monthly recurring clients.",
  keywords: ["AI systems", "local business", "lead generation", "content system", "proposals", "recurring revenue"],
  openGraph: {
    title: "ReclaimedHQ",
    description: "Find businesses. Generate AI systems. Send proposals. Get paid monthly.",
    type: "website",
  },
};

// THE ROOT LAYOUT IS SHARED WITH TWO CLIENT-FACING ROUTES.
//
//   /a/[publicId]   the cold-audit teaser a prospect opens from the pre-call email
//   /p/[publicId]   the client offer, assembled from the saved calculator
//
// Both are cream/serif brand documents. So the dashboard theme is NOT applied
// here — <html> carries no theme marker at all. It is applied by
// components/dashboard/ThemeShell.tsx via `lg-app`, which only the (dashboard)
// and (auth) layouts render. Do not add a theme class, a background, or a font
// to <html> or <body>: put it on `.lg-app`.
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${inter.variable} ${jetbrainsMono.variable} ${sourceSerif.variable} ${jakarta.variable} ${hanken.variable} ${signature.variable} ${crest.variable} font-sans antialiased`}>
        <Providers>
          {children}
          <Toaster position="bottom-right" />
        </Providers>
      </body>
    </html>
  );
}
