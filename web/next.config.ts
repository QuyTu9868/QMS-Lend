import type { NextConfig } from "next";

// RainbowKit -> @wagmi/connectors -> @base-org/account -> Coinbase CDP SDK -> các gói @x402 không được cài kèm,
// làm build lỗi. App không dùng ví Base Account nên trỏ gói đó về một file giả.
// STATIC_EXPORT=1 builds plain files into out/ for hosts whose domain wallets do not flag (vercel.app is flagged as a drainer).
// Static hosts cannot send the anti-frame header below.
const exportStatic = process.env.STATIC_EXPORT === "1";

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next", // ban build cho test nam rieng
  output: exportStatic ? "export" : undefined,
  trailingSlash: exportStatic, // dashboard/index.html works on any static host
  // no other site may put these pages in a frame and trick a click
  headers: exportStatic ? undefined : async () => [
    { source: "/:path*", headers: [{ key: "X-Frame-Options", value: "DENY" }, { key: "Content-Security-Policy", value: "frame-ancestors 'none'" }] },
  ],
  turbopack: { resolveAlias: { "@base-org/account": "./lib/base-account-stub.js" } },
};

export default nextConfig;
