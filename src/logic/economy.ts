/** Level results (PRD 4.6). Pure. */

/** 1 = won, 2 = kept ≥ 50% of the peak squad, 3 = kept ≥ 80%. */
export function levelStars(remaining: number, peak: number): 1 | 2 | 3 {
  const kept = peak > 0 ? remaining / peak : 0;
  return kept >= 0.8 ? 3 : kept >= 0.5 ? 2 : 1;
}

export function starBonus(stars: number, perStar: number): number {
  return perStar * stars;
}
