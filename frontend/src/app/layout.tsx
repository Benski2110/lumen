import type { Metadata } from "next";
import { Instrument_Sans, Syne } from "next/font/google";
import SmoothScroll from "@/components/motion/SmoothScroll";
import TopoBackground from "@/components/motion/TopoBackground";
import { THEME_SCRIPT } from "@/components/shell/ThemeToggle";
import TopNav from "@/components/shell/TopNav";
import Providers from "./providers";
import "lenis/dist/lenis.css";
import "./globals.css";

const instrument = Instrument_Sans({
  variable: "--font-instrument",
  subsets: ["latin"],
});

const syne = Syne({
  variable: "--font-syne",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

export const metadata: Metadata = {
  title: "Lumen",
  description: "Degree planner for AUI peer mentors",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${instrument.variable} ${syne.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col">
        {/* Apply a saved theme before first paint (no flash of the wrong theme). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <Providers>
          <SmoothScroll>
            <TopoBackground />
            <TopNav />
            {children}
          </SmoothScroll>
        </Providers>
      </body>
    </html>
  );
}
