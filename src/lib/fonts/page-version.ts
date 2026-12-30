import { createHash } from "node:crypto";

/**
 * Fingerprint of what a font's detail pages show. The two ranks move for almost
 * every family every day but no detail page displays them, so counting them
 * would throw away every cached page daily.
 */
export function detailPageVersion(fontJson: string): string {
  const {
    popularityRank: _popularity,
    trendingRank: _trending,
    ...shown
  } = JSON.parse(fontJson);
  return createHash("sha256")
    .update(JSON.stringify(shown))
    .digest("hex")
    .slice(0, 16);
}
