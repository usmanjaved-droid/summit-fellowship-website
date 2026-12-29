import type { MetadataRoute } from 'next';

type Env = Record<string, string | undefined>;

export function isProductionDeploy(env: Env = process.env): boolean {
  return env.VERCEL_ENV === 'production';
}

/** The live site's address. The older addresses redirect here (next.config.ts). */
export const PRODUCTION_HOST = 'fellowship.friendsofpakistan.org';
export const OLD_PRODUCTION_HOSTS = ['summit-fellowship-website.vercel.app', 'friendsofpakistan-fellowship.vercel.app'];

/** The site's own address, so shared links can point at absolute preview-image URLs. */
export function siteUrl(env: Env = process.env): string {
  if (isProductionDeploy(env)) return `https://${PRODUCTION_HOST}`;
  if (env.VERCEL_URL) return `https://${env.VERCEL_URL}`;
  return 'http://localhost:3000';
}

/** Production is crawlable except the reviewers' portal; every other deployment is hidden entirely. */
export function buildRobots(env: Env = process.env): MetadataRoute.Robots {
  return isProductionDeploy(env)
    ? { rules: { userAgent: '*', allow: '/', disallow: '/review' } }
    : { rules: { userAgent: '*', disallow: '/' } };
}
