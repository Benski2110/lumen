import type { MetadataRoute } from "next";

// Lets a phone or a browser install "Ask Lumen" as its own app: it opens straight on /ask, without
// the planner or the dashboards. The scope is the whole site because the sign-in page must stay
// inside the installed app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ask Lumen",
    short_name: "Ask Lumen",
    description: "Ask about your degree plan, AUI's rules and deadlines.",
    start_url: "/ask",
    scope: "/",
    display: "standalone",
    background_color: "#f8faf8",
    theme_color: "#1a4524",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
