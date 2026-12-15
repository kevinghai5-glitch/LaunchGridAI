import type { Metadata } from "next";
import { Hanken_Grotesk, Inter, JetBrains_Mono, Source_Serif_4 } from "next/font/google";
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

// The operator dashboard's face. Declared here because dialogs and toasts portal
// to <body>, but only rules fenced behind .lg-app ever read it, and preload is
// off, so a prospect's page never downloads it.
const hanken = Hanken_Grotesk({
  subsets: ["latin"],
  variable: "--font-app",
  display: "swap",
  preload: false,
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
      <body className={`${inter.variable} ${jetbrainsMono.variable} ${sourceSerif.variable} ${hanken.variable} font-sans antialiased`}>
        <Providers>
          {children}
          <Toaster position="bottom-right" />
        </Providers>
      </body>
    </html>
  );
}
