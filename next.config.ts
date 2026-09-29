import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  experimental: {
    serverActions: {
      // 15 MiB receipts plus multipart overhead; storage and server validation enforce the exact cap.
      bodySizeLimit: "16mb",
    },
  },
};

export default nextConfig;
