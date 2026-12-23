import type { NextConfig } from "next";
import { version } from "./package.json";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // unzipper (via exceljs) requires the optional @aws-sdk/client-s3, which the bundler would try to resolve.
  serverExternalPackages: ["exceljs"],
  env: {
    NEXT_PUBLIC_VERSAO: version,
  },
  deploymentId: version.replaceAll(".", "-"),
  experimental: {
    serverActions: {
      // 15 MiB receipts plus multipart overhead; storage and server validation enforce the exact cap.
      bodySizeLimit: "16mb",
    },
    // src/proxy.ts covers the upload pages; its default 10 MB buffer truncates larger bodies.
    proxyClientMaxBodySize: "16mb",
  },
  async headers() {
    const isProduction = process.env.NODE_ENV === "production";

    const securityHeaders = [
      {
        key: "X-Content-Type-Options",
        value: "nosniff",
      },
      {
        key: "Referrer-Policy",
        value: "strict-origin-when-cross-origin",
      },
      {
        key: "X-Frame-Options",
        value: "DENY",
      },
      {
        key: "Cross-Origin-Opener-Policy",
        value: "same-origin",
      },
      {
        key: "Permissions-Policy",
        value: "camera=(self), microphone=(self), geolocation=()",
      },
    ];

    if (isProduction) {
      securityHeaders.push({
        key: "Strict-Transport-Security",
        value: "max-age=31536000; includeSubDomains",
      });
    }

    const staticCacheHeaders = [
      {
        key: "Cache-Control",
        value: "public, max-age=86400, stale-while-revalidate=604800",
      },
    ];

    return [
      {
        source: "/icons/:path*",
        headers: staticCacheHeaders,
      },
      {
        source: "/manifest.webmanifest",
        headers: staticCacheHeaders,
      },
      {
        source: "/favicon.ico",
        headers: staticCacheHeaders,
      },
      {
        source: "/og-image.png",
        headers: staticCacheHeaders,
      },
      {
        source: "/offline.html",
        headers: staticCacheHeaders,
      },
      {
        source: "/robots.txt",
        headers: staticCacheHeaders,
      },
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
