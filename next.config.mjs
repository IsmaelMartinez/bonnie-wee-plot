import { spawnSync } from "node:child_process";
import withBundleAnalyzer from "@next/bundle-analyzer";
import withSerwistInit from "@serwist/next";
import { withSentryConfig } from "@sentry/nextjs/config";

const withAnalyzer = withBundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

// Get git revision for cache busting, fallback to random UUID
const getRevision = () => {
  try {
    const result = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf-8" });
    return result.stdout?.trim() || crypto.randomUUID();
  } catch {
    return crypto.randomUUID();
  }
};

const withSerwist = withSerwistInit({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  additionalPrecacheEntries: [{ url: "/~offline", revision: getRevision() }],
  // Disable in development to avoid cache issues
  disable: process.env.NODE_ENV === "development",
});

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,

  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },

  // Enable Turbopack (Next.js 16+ default) - empty config silences webpack warning
  turbopack: {},

  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
};

// Sentry configuration for source maps and error tracking
const sentryConfig = {
  // For all available options, see the SentryBuildOptions type exported from "@sentry/nextjs/config"

  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,

  // Only upload source maps in production builds with Sentry configured
  silent: !process.env.SENTRY_DSN,

  // Upload source maps to Sentry for production debugging
  widenClientFileUpload: true,

  // Tree-shake Sentry SDK debug logger statements to reduce bundle size
  // (replaces the `disableLogger` option removed in @sentry/nextjs v11; works for Turbopack and webpack)
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
  },

  // Do not create Sentry cron monitors for Vercel Cron Jobs
  // (moved under `webpack` in @sentry/nextjs v11; false is the default)
  webpack: {
    automaticVercelMonitors: false,
  },
};

// Apply Serwist first, then Sentry
const configWithSerwist = withSerwist(nextConfig);

// Only apply Sentry wrapper if DSN is configured
const finalConfig = process.env.SENTRY_DSN
  ? withSentryConfig(configWithSerwist, sentryConfig)
  : configWithSerwist;

export default withAnalyzer(finalConfig);
