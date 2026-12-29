import type { NextConfig } from "next";
import { OLD_PRODUCTION_HOSTS, PRODUCTION_HOST } from "./lib/env";

const nextConfig: NextConfig = {
  // Keeps pages the review portal has already loaded or preloaded ready in the browser for a short
  // while, so moving back and forth is instant. Saving a review clears this cache (revalidatePath).
  experimental: {
    staleTimes: { dynamic: 30, static: 60 },
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "static.wixstatic.com",
      },
      {
        protocol: "https",
        hostname: "falling-walls.com",
      },
    ],
  },
  // The old production addresses forward every page to the current one.
  async redirects() {
    return OLD_PRODUCTION_HOSTS.map((host) => ({
      source: '/:path*',
      has: [{ type: 'host' as const, value: host }],
      destination: `https://${PRODUCTION_HOST}/:path*`,
      permanent: true,
    }));
  },
  // Non-production deployments are never indexed; in production only the review portal is hidden.
  async headers() {
    const noindex = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }];
    if (process.env.VERCEL_ENV === 'production') {
      // ':path*' matches zero or more segments, so this covers /review itself too.
      return [{ source: '/review/:path*', headers: noindex }];
    }
    return [{ source: '/:path*', headers: noindex }];
  },
};

export default nextConfig;
