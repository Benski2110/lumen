import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Ask Lumen",
  appleWebApp: { capable: true, title: "Ask Lumen", statusBarStyle: "default" },
};

// Colours the phone's status bar and lets the page reach under the notch (the page pads itself).
export const viewport: Viewport = { themeColor: "#1a4524", viewportFit: "cover" };

export default function AskLayout({ children }: { children: React.ReactNode }) {
  return children;
}
