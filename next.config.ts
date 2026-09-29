import type { NextConfig } from "next";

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
};

export default nextConfig;
