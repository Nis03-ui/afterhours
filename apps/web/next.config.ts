import type { NextConfig } from "next";

const configuredApiOrigin = process.env.RENDER_API_ORIGIN?.trim();
let apiOrigin: string | undefined;

if (configuredApiOrigin) {
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(configuredApiOrigin);
  } catch {
    throw new Error("RENDER_API_ORIGIN must be a valid HTTPS origin.");
  }

  if (
    parsedOrigin.protocol !== "https:" ||
    parsedOrigin.pathname !== "/" ||
    parsedOrigin.search ||
    parsedOrigin.hash ||
    parsedOrigin.username ||
    parsedOrigin.password
  ) {
    throw new Error("RENDER_API_ORIGIN must be an HTTPS origin without a path.");
  }
  apiOrigin = parsedOrigin.origin;
}

if (process.env.VERCEL === "1") {
  if (!apiOrigin) {
    throw new Error("RENDER_API_ORIGIN must be configured for Vercel builds.");
  }
  if (process.env.NEXT_PUBLIC_API_BASE_URL?.trim() !== "/api") {
    throw new Error("NEXT_PUBLIC_API_BASE_URL must be /api for Vercel deployments.");
  }
}

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  async rewrites() {
    if (!apiOrigin) {
      return [];
    }
    return [
      {
        source: "/api/:path*",
        destination: `${apiOrigin}/:path*`,
      },
    ];
  },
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
