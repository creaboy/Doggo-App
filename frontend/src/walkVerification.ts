export const WALK_REVIEW_THRESHOLD = 5;

export function isWalkVerified(walk: { rating_count?: number }) {
  return (walk.rating_count ?? 0) > WALK_REVIEW_THRESHOLD;
}
