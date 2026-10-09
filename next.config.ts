import type { NextConfig } from "next";

function getSupabaseOrigin(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return "";
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
}

function buildContentSecurityPolicy(): string {
  const supabaseOrigin = getSupabaseOrigin();
  const connectSrc = ["'self'", supabaseOrigin].filter(Boolean).join(" ");
  const imgSrc = ["'self'", "data:", "blob:", supabaseOrigin].filter(Boolean).join(" ");

  return [
    "default-src 'self'",
    "frame-ancestors 'none'",
    `connect-src ${connectSrc}`,
    `img-src ${imgSrc}`,
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

const nextConfig: NextConfig = {
  output: "standalone",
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
    const cspPolicy = buildContentSecurityPolicy();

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
        key: "Permissions-Policy",
        value: "camera=(self), microphone=(self), geolocation=()",
      },
      {
        key: isProduction ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only",
        value: cspPolicy,
      },
    ];

    if (isProduction) {
      securityHeaders.push({
        key: "Strict-Transport-Security",
        value: "max-age=31536000; includeSubDomains",
      });
    }

    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
