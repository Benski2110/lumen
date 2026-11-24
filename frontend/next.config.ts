import type { NextConfig } from "next";

// The three services, as seen from this server. A build with NEXT_PUBLIC_*_URL set to /svc/<name>
// (`make web-share`) lets the browser reach them through this site's own address, so one tunnel to
// port 3000 is enough for a phone; the services themselves stay bound to this machine.
const SERVICES = {
  audit: process.env.AUDIT_PROXY_URL ?? "http://localhost:8001",
  users: process.env.USERS_PROXY_URL ?? "http://localhost:8002",
  recommendations: process.env.RECOMMENDATIONS_PROXY_URL ?? "http://localhost:8003",
};

const nextConfig: NextConfig = {
  // Ask Lumen can take a while to answer: do not cut a proxied request at the default 30 s.
  experimental: { proxyTimeout: 120_000 },
  async rewrites() {
    return Object.entries(SERVICES).map(([name, url]) => ({
      source: `/svc/${name}/:path*`,
      destination: `${url}/:path*`,
    }));
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
