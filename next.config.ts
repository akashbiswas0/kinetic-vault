import path from "node:path";

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin",
          },
          {
            key: "Cross-Origin-Embedder-Policy",
            value: "require-corp",
          },
        ],
      },
    ];
  },
  webpack: (config) => {
    config.resolve = config.resolve ?? {};
    config.resolve.alias = {
      ...(config.resolve.alias ?? {}),
      "sodium-universal": path.resolve(
        process.cwd(),
        "lib/shims/sodium-universal.ts",
      ),
    };

    config.optimization = config.optimization ?? {};
    config.optimization.splitChunks = {
      ...(config.optimization.splitChunks ?? {}),
      chunks: "all",
    };

    return config;
  },
};

export default nextConfig;
