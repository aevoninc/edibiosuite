import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // API routes require server rendering — do NOT export statically.
  // For Capacitor APK builds, run: NEXT_PUBLIC_APK_BUILD=true npm run build
  output: process.env.NEXT_PUBLIC_APK_BUILD === 'true' ? 'export' : 'standalone',

  images: { unoptimized: true },
  trailingSlash: true,
  turbopack: {
    // Explicitly set root to this directory to prevent Next.js from
    // incorrectly inferring the workspace root from D:\edibio\package-lock.json
    root: path.resolve(__dirname),
  },
};

export default nextConfig;
