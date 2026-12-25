import type { NextConfig } from "next";

// Partial prerendering embeds inline bootstrap scripts in the static shell.
const productionPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://avatars.githubusercontent.com",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action 'self' https://github.com",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    const headers = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ];
    // Keep local development compatible with hot reload and HTTP.
    if (process.env.NODE_ENV === "production") {
      headers.push(
        { key: "Content-Security-Policy", value: productionPolicy },
        { key: "Strict-Transport-Security", value: "max-age=86400" },
      );
    }
    return [{ source: "/:path*", headers }];
  },
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  logging: {
    incomingRequests: { ignore: [/\/api\/github\/(install|authorize)\/callback/] },
  },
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
