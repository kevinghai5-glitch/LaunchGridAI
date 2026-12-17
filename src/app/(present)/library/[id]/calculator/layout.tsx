// The calculator's typeface, loaded here so no other page carries it. The
// downloadable file has the same three weights inside it; see
// scripts/build-calculator-file.ts.
import { Plus_Jakarta_Sans } from "next/font/google";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-jakarta",
  display: "swap",
});

export default function CalculatorLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={jakarta.variable}>
      {/* Toasts sit on <body>, outside this page, and are read here too. */}
      <style dangerouslySetInnerHTML={{ __html: `body:has(.calc){font-family:${jakarta.style.fontFamily},system-ui,sans-serif}` }} />
      {children}
    </div>
  );
}
